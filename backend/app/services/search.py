"""Semantic search over tickets and the knowledge base (embeddings in SQLite, FAISS in memory)."""
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from database.models import KBChunk, KBEntry, Ticket, utcnow
from ml.language import english_hints
from retrieval.chunking import chunk_text
from retrieval.embedder import RetrievalUnavailable, embed
from retrieval.index import VectorIndex

log = logging.getLogger(__name__)
SIMILAR_TICKET_MIN = 0.40
KB_MIN = 0.25        # below this a passage is not shown at all
KB_EVIDENCE = 0.50   # at or above this a passage may be used to draft a reply

tickets_index = VectorIndex()
kb_index = VectorIndex()


def ticket_text(ticket: Ticket) -> str:
    """What gets embedded. The model only knows English, so Nepali words are swapped for English ones."""
    return f"{english_hints(ticket.subject)}. {english_hints(ticket.message)}"


def rebuild_from_db(db: Session) -> None:
    tickets_index.rebuild([tuple(r) for r in db.execute(
        select(Ticket.id, Ticket.embedding).where(Ticket.embedding.is_not(None)))])
    kb_index.rebuild([tuple(r) for r in db.execute(select(KBChunk.id, KBChunk.embedding))])


def index_tickets(db: Session, tickets: list[Ticket]) -> None:
    """Embed and commit. A missing embedding model must never block ticket intake."""
    if not tickets:
        return
    try:
        vectors = embed([ticket_text(t) for t in tickets])
    except RetrievalUnavailable as exc:
        log.warning("Tickets stored without embeddings: %s", exc)
        return
    for ticket, vector in zip(tickets, vectors):
        ticket.embedding = vector.tobytes()
    db.commit()
    tickets_index.upsert([t.id for t in tickets], vectors)


def index_missing_tickets(db: Session) -> None:
    index_tickets(db, list(db.scalars(select(Ticket).where(Ticket.embedding.is_(None)))))


def index_entries(db: Session, entries: list[KBEntry]) -> None:
    """(Re)build passages and vectors for the given entries, then commit."""
    passages = [(entry, position, chunk) for entry in entries
                for position, chunk in enumerate(chunk_text(entry.content))]
    if not passages:
        return
    # The title carries much of the meaning of an FAQ, so it is embedded with each passage.
    vectors = embed([f"{entry.title}. {chunk}" for entry, _, chunk in passages])
    stale = [chunk.id for entry in entries for chunk in entry.chunks]
    for entry in entries:
        entry.chunks.clear()
        entry.indexed_at = utcnow()
    db.flush()
    rows = []
    for (entry, position, chunk), vector in zip(passages, vectors):
        row = KBChunk(position=position, text=chunk, embedding=vector.tobytes())
        entry.chunks.append(row)
        rows.append(row)
    db.commit()
    kb_index.remove(stale)
    kb_index.upsert([row.id for row in rows], vectors)


def similar_tickets(db: Session, query: str, k: int = 5, exclude_id: int | None = None) -> list[dict]:
    hits = [(i, s) for i, s in tickets_index.search(embed([query])[0], k + 1)
            if i != exclude_id and s >= SIMILAR_TICKET_MIN][:k]
    found = {t.id: t for t in db.scalars(select(Ticket).where(Ticket.id.in_([i for i, _ in hits])))}
    return [{"id": t.id, "subject": t.subject, "message": t.message, "category": t.category,
             "status": t.status, "resolution": t.resolution, "is_demo": t.is_demo, "score": round(s, 4)}
            for i, s in hits if (t := found.get(i))]


def search_kb_for_reply(db: Session, ticket: Ticket) -> list[dict]:
    """Passages for the request itself and for what the customer asked most recently."""
    hits = search_kb(db, ticket_text(ticket))
    latest = ticket.customer_texts[-1]
    if latest and latest != ticket.message:
        best = {h["entry_id"]: h for h in hits}
        for hit in search_kb(db, english_hints(latest)):
            if hit["entry_id"] not in best or hit["score"] > best[hit["entry_id"]]["score"]:
                best[hit["entry_id"]] = hit
        hits = sorted(best.values(), key=lambda h: -h["score"])
    return hits


def search_kb(db: Session, query: str, k: int = 4) -> list[dict]:
    """Best passage per entry, highest score first."""
    hits = [(i, s) for i, s in kb_index.search(embed([query])[0], k * 4) if s >= KB_MIN]
    chunks = {c.id: c for c in db.scalars(select(KBChunk).where(KBChunk.id.in_([i for i, _ in hits])))}
    results: dict[int, dict] = {}
    for chunk_id, score in hits:
        chunk = chunks.get(chunk_id)
        if chunk and chunk.entry_id not in results:
            results[chunk.entry_id] = {
                "entry_id": chunk.entry_id, "title": chunk.entry.title, "kind": chunk.entry.kind,
                "passage": chunk.text, "score": round(score, 4), "is_evidence": score >= KB_EVIDENCE}
    return list(results.values())[:k]
