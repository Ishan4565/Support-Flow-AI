import json

import pytest

from ml.predictor import INTENTS_BY_CATEGORY, get_classifier
from ml.priority import estimate_priority
from ml.text import normalize
from ml.train import ARTIFACTS, load_clean, RAW


def test_normalize_hides_label_leaking_placeholders():
    assert normalize("cancel order {{Order Number}}") == normalize("Cancel order #12588!")
    assert "invoice" not in normalize("see {{Invoice Number}}")
    assert normalize("mail me@x.com {{Person Name}}") == "mail"


@pytest.mark.parametrize("text,category", [
    ("I forgot my password and cannot sign in", "ACCOUNT"),
    ("How do I unsubscribe from the newsletter?", "SUBSCRIPTION"),
    ("I want my money back, please refund me", "REFUND"),
    ("Can you send me the invoice for my purchase?", "INVOICE"),
])
def test_classifier_on_clear_cases(text, category):
    p = get_classifier().predict(text)
    assert p.category == category
    assert p.intent in INTENTS_BY_CATEGORY[category]
    assert 0 < p.category_score <= 1


def test_gibberish_is_flagged_for_review():
    assert get_classifier().predict("zxqv blorp wug").needs_review


def test_metrics_match_shipped_model_and_split_is_consistent():
    m = json.loads((ARTIFACTS / "metrics.json").read_text(encoding="utf-8"))
    assert m["version"] == get_classifier().version
    matrix = m["category"]["confusion_matrix"]
    total = sum(map(sum, matrix))
    assert total == m["split"]["test_rows"]
    assert sum(matrix[i][i] for i in range(len(matrix))) / total == pytest.approx(m["category"]["accuracy"])


@pytest.mark.skipif(not RAW.exists(), reason="dataset not downloaded")
def test_cleaning_leaves_no_duplicates():
    df, report = load_clean()
    assert df["text"].is_unique and report["clean_rows"] == len(df)


@pytest.mark.parametrize("text,category,expected", [
    ("My account was hacked", "ACCOUNT", "urgent"),
    ("I was charged twice, fix this urgently", "PAYMENT", "urgent"),
    ("I was charged twice", "PAYMENT", "high"),
    ("I can\u2019t log in", "ACCOUNT", "medium"),
    ("Quick question about the newsletter", "SUBSCRIPTION", "low"),
])
def test_priority_rules(text, category, expected):
    result = estimate_priority(text, category)
    assert result["priority"] == expected
    assert result["method"] == "rules"
    assert result["points"] == sum(r["points"] for r in result["reasons"])
