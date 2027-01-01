"""Out-of-domain check: score the shipped classifier on real customer queries.

    python -m ml.external_eval

Banking77 (PolyAI, CC-BY-4.0) contains customer questions from a different industry.
Only intents with an unambiguous counterpart in our label set are used; the mapping
was fixed before any score was computed and nothing is trained or tuned on this data.
"""
import json
import urllib.request

import pandas as pd
from sklearn.metrics import accuracy_score, f1_score

from ml.predictor import TicketClassifier
from ml.train import ARTIFACTS, ROOT

URL = "https://raw.githubusercontent.com/PolyAI-LDN/task-specific-datasets/master/banking_data/test.csv"
RAW = ROOT / "data" / "raw" / "banking77_test.csv"
MAPPING = {
    "Refund_not_showing_up": "REFUND", "request_refund": "REFUND",
    "passcode_forgotten": "ACCOUNT", "terminate_account": "ACCOUNT", "edit_personal_details": "ACCOUNT",
    "card_delivery_estimate": "DELIVERY",
    "transaction_charged_twice": "PAYMENT", "declined_card_payment": "PAYMENT",
}


def main() -> None:
    if not RAW.exists():
        urllib.request.urlretrieve(URL, RAW)
    df = pd.read_csv(RAW)
    df = df[df["category"].isin(MAPPING)]
    truth = df["category"].map(MAPPING)
    clf = TicketClassifier()
    preds = [clf.predict(t) for t in df["text"]]
    labels = pd.Series([p.category for p in preds], index=df.index)
    sure = pd.Series([not p.needs_review for p in preds], index=df.index)
    report = {
        "dataset": "Banking77 test split (PolyAI)", "license": "CC-BY-4.0", "rows": len(df),
        "accuracy": accuracy_score(truth, labels),
        "macro_f1": f1_score(truth, labels, labels=sorted(truth.unique()), average="macro", zero_division=0),
        "coverage_above_threshold": float(sure.mean()),
        "accuracy_when_confident": accuracy_score(truth[sure], labels[sure]) if sure.any() else None,
        "per_intent_accuracy": {k: float((labels[df["category"] == k] == v).mean()) for k, v in MAPPING.items()},
        "mapping": MAPPING,
    }
    path = ARTIFACTS / "metrics.json"
    metrics = json.loads(path.read_text(encoding="utf-8"))
    metrics["external_check"] = report
    path.write_text(json.dumps(metrics, indent=2, default=float), encoding="utf-8")
    print(json.dumps(report, indent=2, default=float))


if __name__ == "__main__":
    main()
