"""Train and evaluate the ticket classifiers.

    python -m ml.train

Data: Bitext customer-support dataset (CDLA-Sharing-1.0). It is template-generated,
so a random split puts near-copies of test rows in the training set. This script:
  1. drops rows whose normalised text is empty or repeated,
  2. makes a stratified 80/20 split,
  3. removes every training row that is a near-duplicate of any test row,
  4. selects the features by cross-validation on training data only,
  5. evaluates once on the untouched test split and saves that exact model.
The naive-split score is reported only to show how much leakage would inflate it.
"""
import hashlib
import json
import platform
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score,
                             precision_recall_fscore_support)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline

from ml.text import normalize

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "raw" / "bitext_customer_support.csv"
ARTIFACTS = ROOT / "artifacts"
DATA_URL = ("https://huggingface.co/datasets/bitext/Bitext-customer-support-llm-chatbot-training-dataset"
            "/resolve/main/Bitext_Sample_Customer_Support_Training_Dataset_27K_responses-v11.csv")
DATA_SHA256 = "6f81102b0100b97b8468eb04368033a23206bf1fde9d53500d5806ec1001a434"
SEED = 42
NEAR_DUPLICATE = 0.80
REVIEW_THRESHOLD = 0.60


def ensure_data() -> None:
    if not RAW.exists():
        print("Downloading dataset ...")
        RAW.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(DATA_URL, RAW)
    digest = hashlib.sha256(RAW.read_bytes()).hexdigest()
    if digest != DATA_SHA256:
        raise SystemExit(f"Dataset checksum mismatch: {digest}. Delete {RAW} and retry.")


def load_clean() -> tuple[pd.DataFrame, dict]:
    raw = pd.read_csv(RAW)
    df = raw.dropna(subset=["instruction", "category", "intent"]).copy()
    missing = len(raw) - len(df)
    df["text"] = df["instruction"].map(normalize)
    df = df[df["text"].str.len() > 0]
    empty = len(raw) - missing - len(df)
    conflicting = df.groupby("text")["intent"].transform("nunique") > 1
    n_conflicting = int(conflicting.sum())
    df = df[~conflicting]
    before = len(df)
    df = df.drop_duplicates("text").reset_index(drop=True)
    return df, {
        "raw_rows": len(raw), "missing_removed": missing, "empty_removed": empty,
        "conflicting_intent_removed": n_conflicting,
        "duplicates_removed": before - len(df), "clean_rows": len(df),
        "category_counts": df["category"].value_counts().to_dict(),
        "intent_counts": df["intent"].value_counts().to_dict(),
    }


def max_similarity(train: pd.Series, test: pd.Series) -> np.ndarray:
    """Highest character-trigram cosine similarity of each training row to any test row."""
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 3), dtype=np.float32)
    vec.fit(pd.concat([train, test]))
    a, b = vec.transform(train), vec.transform(test).T.tocsr()
    return np.concatenate([(a[i:i + 500] @ b).max(axis=1).toarray().ravel()
                           for i in range(0, a.shape[0], 500)])


def make_pipeline(kind: str) -> Pipeline:
    word = TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, dtype=np.float32)
    char = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 4), min_df=3, sublinear_tf=True,
                           max_features=20000, dtype=np.float32)
    features = word if kind == "word" else FeatureUnion([("word", word), ("char", char)])
    return Pipeline([("features", features),
                     ("clf", LogisticRegression(C=4.0, max_iter=1000, class_weight="balanced"))])


def evaluate(y_true, y_pred, labels) -> dict:
    p, r, f, s = precision_recall_fscore_support(y_true, y_pred, labels=labels, zero_division=0)
    mp, mr, mf, _ = precision_recall_fscore_support(y_true, y_pred, average="macro", zero_division=0)
    return {
        "accuracy": accuracy_score(y_true, y_pred), "macro_precision": mp, "macro_recall": mr,
        "macro_f1": mf, "weighted_f1": f1_score(y_true, y_pred, average="weighted"),
        "per_class": [{"label": l, "precision": p[i], "recall": r[i], "f1": f[i], "support": int(s[i])}
                      for i, l in enumerate(labels)],
        "labels": list(labels),
        "confusion_matrix": confusion_matrix(y_true, y_pred, labels=labels).tolist(),
    }


def main() -> None:
    ensure_data()
    df, data_report = load_clean()
    print({k: v for k, v in data_report.items() if not k.endswith("counts")})
    train_all, test = train_test_split(df, test_size=0.2, stratify=df["intent"], random_state=SEED)
    sim = max_similarity(train_all["text"], test["text"])
    train = train_all[sim < NEAR_DUPLICATE]
    print(f"train {len(train_all)} -> {len(train)} after near-duplicate purge; test {len(test)}")

    cv = StratifiedKFold(3, shuffle=True, random_state=SEED)
    selection = {}
    for kind in ("word", "word+char"):
        scores = cross_val_score(make_pipeline(kind), train["text"], train["category"],
                                 cv=cv, scoring="f1_macro", n_jobs=3)
        selection[kind] = {"macro_f1_mean": scores.mean(), "macro_f1_std": scores.std()}
        print(kind, selection[kind])
    best = max(selection, key=lambda k: selection[k]["macro_f1_mean"])

    category = make_pipeline(best).fit(train["text"], train["category"])
    proba = category.predict_proba(test["text"])
    pred = category.classes_[proba.argmax(1)]
    result = evaluate(test["category"], pred, sorted(df["category"].unique()))
    confident = proba.max(1) >= REVIEW_THRESHOLD
    result["review_threshold"] = {
        "threshold": REVIEW_THRESHOLD, "coverage": confident.mean(),
        "accuracy_when_confident": accuracy_score(test["category"][confident], pred[confident]),
    }

    intent = make_pipeline(best).fit(train["text"], train["intent"])
    intent_result = evaluate(test["intent"], intent.predict(test["text"]), sorted(df["intent"].unique()))

    dummy = DummyClassifier(strategy="most_frequent").fit(train["text"], train["category"])
    naive = make_pipeline(best).fit(train_all["text"], train_all["category"])
    # Hardest slice: test rows that do not closely resemble anything left in training.
    test_sim = max_similarity(test["text"], train["text"])
    novel = test_sim < 0.65
    comparisons = {
        "majority_class_macro_f1": f1_score(test["category"], dummy.predict(test["text"]), average="macro"),
        "naive_split_macro_f1": f1_score(test["category"], naive.predict(test["text"]), average="macro"),
        "novel_slice": {"max_similarity": 0.65, "rows": int(novel.sum()),
                        "accuracy": accuracy_score(test["category"][novel], pred[novel]),
                        "macro_f1": f1_score(test["category"][novel], pred[novel], average="macro")},
    }

    trained_at = datetime.now(timezone.utc)
    version = f"tfidf-logreg-{trained_at:%Y%m%d}"
    ARTIFACTS.mkdir(exist_ok=True)
    joblib.dump({"version": version, "category": category, "intent": intent,
                 "review_threshold": REVIEW_THRESHOLD}, ARTIFACTS / "classifier.joblib", compress=3)
    metrics = {
        "version": version, "trained_at": trained_at.isoformat(),
        "environment": {"python": platform.python_version(), "scikit_learn": sklearn.__version__},
        "dataset": {"name": "Bitext Customer Support LLM Chatbot Training Dataset",
                    "url": DATA_URL.split("/resolve")[0], "license": "CDLA-Sharing-1.0",
                    "sha256": DATA_SHA256, "note": "Hybrid synthetic (template-generated) public dataset",
                    **data_report},
        "split": {"seed": SEED, "train_before_purge": len(train_all), "train_rows": len(train),
                  "test_rows": len(test), "near_duplicate_threshold": NEAR_DUPLICATE},
        "features": best, "selection_cv": selection,
        "category": result, "intent": intent_result, "comparisons": comparisons,
    }
    (ARTIFACTS / "metrics.json").write_text(
        json.dumps(metrics, indent=2, default=float), encoding="utf-8")
    for name, r in (("category", result), ("intent", intent_result)):
        print(name, {k: round(v, 4) for k, v in r.items() if isinstance(v, float)})
    print(comparisons, result["review_threshold"])


if __name__ == "__main__":
    main()
