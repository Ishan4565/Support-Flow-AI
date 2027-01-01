"""Aggregations over stored rows only. Nothing here is estimated or filled in."""
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from database.models import Feedback, KBEntry, Prediction, SuggestedResponse, Ticket, utcnow

PRIORITIES = ["urgent", "high", "medium", "low"]


def _counts(db: Session, column, *where) -> dict:
    return dict(db.execute(select(column, func.count()).where(*where).group_by(column)).tuples().all())


def build(db: Session, days: int) -> dict:
    today = utcnow().date()
    start = today - timedelta(days=days - 1)
    in_range = func.date(Ticket.created_at) >= start.isoformat()

    by_day = _counts(db, func.date(Ticket.created_at), in_range)
    volume = [{"date": (d := (start + timedelta(days=i)).isoformat()), "tickets": by_day.get(d, 0)} for i in range(days)]
    categories = _counts(db, Ticket.category, in_range)
    priorities = _counts(db, Ticket.priority, in_range)
    issues = db.execute(
        select(Prediction.intent, Prediction.category, func.count().label("n"))
        .join(Ticket).where(in_range).group_by(Prediction.intent, Prediction.category)
        .order_by(func.count().desc(), Prediction.intent).limit(8)).all()

    total = db.scalar(select(func.count(Ticket.id))) or 0
    reviewed = db.scalar(select(func.count(func.distinct(SuggestedResponse.ticket_id)))
                         .where(SuggestedResponse.status != "draft")) or 0
    kinds = _counts(db, Feedback.kind)
    corrected = lambda kind: db.scalar(
        select(func.count(func.distinct(Feedback.ticket_id))).where(Feedback.kind == kind)) or 0
    corrections = db.execute(
        select(Feedback.kind, Feedback.old_value, Feedback.new_value, func.count().label("n"))
        .where(Feedback.kind.in_(["category_correction", "priority_correction"]))
        .group_by(Feedback.kind, Feedback.old_value, Feedback.new_value)
        .order_by(func.count().desc()).limit(8)).all()

    satisfaction = _counts(db, Feedback.helpful, Feedback.kind == "customer_rating")
    comments = db.execute(
        select(Feedback.ticket_id, Feedback.helpful, Feedback.comment)
        .where(Feedback.kind == "customer_rating", Feedback.comment.is_not(None))
        .order_by(Feedback.created_at.desc()).limit(5)).all()

    return {
        "days": days,
        "totals": {
            "tickets": total,
            "open": db.scalar(select(func.count(Ticket.id)).where(Ticket.status == "open")) or 0,
            "high_priority": db.scalar(select(func.count(Ticket.id)).where(
                Ticket.priority.in_(["urgent", "high"]), Ticket.status != "resolved")) or 0,
            "ai_reviewed": reviewed,
            "kb_entries": db.scalar(select(func.count(KBEntry.id))) or 0,
            "in_range": sum(by_day.values()),
        },
        "volume": volume,
        "categories": [{"category": c, "tickets": n} for c, n in sorted(categories.items(), key=lambda x: (-x[1], x[0]))],
        "priorities": [{"priority": p, "tickets": priorities.get(p, 0)} for p in PRIORITIES],
        "issues": [{"intent": i, "category": c, "tickets": n} for i, c, n in issues],
        "customer_feedback": {
            "satisfied": satisfaction.get(True, 0),
            "not_satisfied": satisfaction.get(False, 0),
            "comments": [{"ticket_id": t, "helpful": h, "comment": c} for t, h, c in comments],
        },
        "feedback": {
            "approved": kinds.get("approved", 0),
            "approved_with_edits": db.scalar(select(func.count(Feedback.id)).where(
                Feedback.kind == "approved", Feedback.edited)) or 0,
            "rejected": kinds.get("rejected", 0),
            "category_corrected_tickets": corrected("category_correction"),
            "priority_corrected_tickets": corrected("priority_correction"),
            "helpful": db.scalar(select(func.count(Feedback.id)).where(Feedback.kind == "rating", Feedback.helpful)) or 0,
            "not_helpful": db.scalar(select(func.count(Feedback.id)).where(
                Feedback.kind == "rating", Feedback.helpful.is_(False))) or 0,
            "corrections": [{"kind": k.split("_")[0], "from": o, "to": n, "count": c} for k, o, n, c in corrections],
        },
    }
