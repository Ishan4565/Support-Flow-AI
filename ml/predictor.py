"""Inference wrapper around the trained classifiers."""
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import joblib

from ml.text import normalize

ARTIFACT = Path(__file__).resolve().parent / "artifacts" / "classifier.joblib"


@dataclass(frozen=True)
class Prediction:
    category: str
    category_score: float
    intent: str
    intent_score: float
    alternatives: list[dict]
    needs_review: bool
    model_version: str


class TicketClassifier:
    def __init__(self, path: Path = ARTIFACT):
        if not path.exists():
            raise FileNotFoundError(f"{path} not found. Run: python -m ml.train")
        bundle = joblib.load(path)
        self.version: str = bundle["version"]
        self.review_threshold: float = bundle["review_threshold"]
        self._category = bundle["category"]
        self._intent = bundle["intent"]

    @property
    def categories(self) -> list[str]:
        return list(self._category.classes_)

    def predict(self, text: str) -> Prediction:
        clean = [normalize(text)]
        probs = self._category.predict_proba(clean)[0]
        order = probs.argsort()[::-1][:3]
        category = str(self._category.classes_[order[0]])
        # Pick the best intent among those belonging to the chosen category, so the
        # two labels shown to the agent can never contradict each other.
        intent_probs = self._intent.predict_proba(clean)[0]
        allowed = INTENTS_BY_CATEGORY[category]
        intent, intent_score = max(
            ((str(c), float(p)) for c, p in zip(self._intent.classes_, intent_probs) if c in allowed),
            key=lambda pair: pair[1])
        return Prediction(
            category=category, category_score=float(probs[order[0]]),
            intent=intent, intent_score=intent_score,
            alternatives=[{"category": str(self._category.classes_[i]), "score": float(probs[i])} for i in order],
            needs_review=bool(probs[order[0]] < self.review_threshold),
            model_version=self.version,
        )


INTENTS_BY_CATEGORY = {
    "ACCOUNT": {"create_account", "delete_account", "edit_account", "recover_password",
                "registration_problems", "switch_account"},
    "CANCEL": {"check_cancellation_fee"},
    "CONTACT": {"contact_customer_service", "contact_human_agent"},
    "DELIVERY": {"delivery_options", "delivery_period"},
    "FEEDBACK": {"complaint", "review"},
    "INVOICE": {"check_invoice", "get_invoice"},
    "ORDER": {"cancel_order", "change_order", "place_order", "track_order"},
    "PAYMENT": {"check_payment_methods", "payment_issue"},
    "REFUND": {"check_refund_policy", "get_refund", "track_refund"},
    "SHIPPING": {"change_shipping_address", "set_up_shipping_address"},
    "SUBSCRIPTION": {"newsletter_subscription"},
}


@lru_cache(maxsize=1)
def get_classifier() -> TicketClassifier:
    return TicketClassifier()
