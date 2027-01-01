import unicodedata
from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.app.services import attachments, search
from backend.app.services.tickets import build_ticket
from database.demo_data import KB_ENTRIES, TICKETS
from database.models import Attachment, KBEntry, Ticket, utcnow
from retrieval.embedder import RetrievalUnavailable


def load_demo(db: Session) -> None:
    clear_demo(db)
    now = utcnow()
    for hours, status, channel, name, subject, message, resolution in reversed(TICKETS):
        created = now - timedelta(hours=hours)
        email = unicodedata.normalize("NFKD", name.lower()).replace(" ", ".").encode("ascii", "ignore").decode() + "@example.com"
        db.add(build_ticket(subject=subject, message=message, customer_name=name, customer_email=email,
                            channel=channel, status=status, resolution=resolution, is_demo=True,
                            created_at=created, updated_at=created))
        db.flush()
    entries = [KBEntry(kind=kind, title=title, content=content, is_demo=True) for kind, title, content in KB_ENTRIES]
    db.add_all(entries)
    db.commit()
    search.index_missing_tickets(db)
    try:
        search.index_entries(db, entries)
    except RetrievalUnavailable:
        db.rollback()


def clear_demo(db: Session) -> None:
    """Removes only rows flagged as demo; the user's own data is untouched."""
    files = list(db.scalars(select(Attachment.stored_name).join(Ticket).where(Ticket.is_demo)))
    db.execute(delete(Ticket).where(Ticket.is_demo))
    db.execute(delete(KBEntry).where(KBEntry.is_demo))
    db.commit()
    attachments.discard(files)
    search.rebuild_from_db(db)


def has_demo(db: Session) -> bool:
    return db.scalar(select(Ticket.id).where(Ticket.is_demo).limit(1)) is not None \
        or db.scalar(select(KBEntry.id).where(KBEntry.is_demo).limit(1)) is not None
