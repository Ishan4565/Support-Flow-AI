from sqlalchemy.orm import Session

from backend.app.services import search
from backend.app.services.attachments import commit_or_discard
from database.models import Message, Prediction, Ticket, User
from ml.language import detect, english_hints
from ml.predictor import get_classifier
from ml.priority import estimate_priority


def analyse(text: str) -> dict:
    """Category + intent from the trained model; priority from the transparent rules."""
    text = english_hints(text)  # Both only know English. Other text is unchanged.
    p = get_classifier().predict(text)
    rules = estimate_priority(text, p.category)
    return {
        "category": p.category, "category_score": p.category_score,
        "intent": p.intent, "intent_score": p.intent_score,
        "alternatives": p.alternatives, "needs_review": p.needs_review, "model_version": p.model_version,
        "priority": rules["priority"], "priority_points": rules["points"], "priority_reasons": rules["reasons"],
    }


def customer_message(user: User, body: str) -> Message:
    writing = detect(body)
    return Message(sender_id=user.id, sender_role="customer", body=body,
                   language=writing and writing.language, script=writing and writing.script)


def build_ticket(**fields) -> Ticket:
    result = analyse(f"{fields['subject']}. {fields['message']}")
    return Ticket(category=result["category"], priority=result["priority"],
                  prediction=Prediction(**result), **fields)


def create_ticket(db: Session, **fields) -> Ticket:
    ticket = build_ticket(**fields)
    db.add(ticket)
    commit_or_discard(db, ticket.attachments)
    search.index_tickets(db, [ticket])
    return ticket
