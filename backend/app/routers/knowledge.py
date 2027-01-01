
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app import schemas as s
from backend.app.services import search
from backend.app.services.auth import admin_dependency
from database.models import KBChunk, KBEntry
from database.session import get_db

router = APIRouter(
    prefix="/api/kb",
    tags=["knowledge base"],
    dependencies=[Depends(admin_dependency)],
)


def get_entry(entry_id: int, db: Session = Depends(get_db)) -> KBEntry:
    if entry := db.get(KBEntry, entry_id):
        return entry
    raise HTTPException(404, "Knowledge-base entry not found")


def to_out(entry: KBEntry, chunk_count: int) -> dict:
    return {
        **{
            f: getattr(entry, f)
            for f in (
                "id", "title", "content", "kind", "is_demo",
                "created_at", "indexed_at"
            )
        },
        "chunk_count": chunk_count,
    }


@router.get("", response_model=list[s.KBOut])
def list_entries(db: Session = Depends(get_db)):
    counts = dict(
        db.execute(
            select(KBChunk.entry_id, func.count()).group_by(KBChunk.entry_id)
        ).tuples().all()
    )
    entries = db.scalars(
        select(KBEntry).order_by(KBEntry.id.desc())
    ).all()
    return [to_out(entry, counts.get(entry.id, 0)) for entry in entries]


@router.post("", response_model=s.KBOut, status_code=201)
def create_entry(body: s.KBCreate, db: Session = Depends(get_db)):
    entry = KBEntry(**body.model_dump())
    db.add(entry)
    search.index_entries(db, [entry])
    return to_out(entry, len(entry.chunks))


@router.get("/search", response_model=list[s.KBHit])
def search_entries(
    q: str = Query(min_length=2, max_length=1000),
    k: int = Query(8, ge=1, le=20),
    db: Session = Depends(get_db),
):
    return search.search_kb(db, q, k)


@router.post("/reindex")
def reindex_all(db: Session = Depends(get_db)):
    entries = list(db.scalars(select(KBEntry)))
    search.index_entries(db, entries)
    search.index_missing_tickets(db)
    search.rebuild_from_db(db)
    return {"entries": len(entries), "passages": len(search.kb_index)}


@router.post("/{entry_id}/reindex", response_model=s.KBOut)
def reindex(entry: KBEntry = Depends(get_entry), db: Session = Depends(get_db)):
    search.index_entries(db, [entry])
    return to_out(entry, len(entry.chunks))


@router.put("/{entry_id}", response_model=s.KBOut)
def update_entry(
    body: s.KBCreate,
    entry: KBEntry = Depends(get_entry),
    db: Session = Depends(get_db),
):
    for field, value in body.model_dump().items():
        setattr(entry, field, value)
    # Commits the text and its new passages together, or neither.
    search.index_entries(db, [entry])
    return to_out(entry, len(entry.chunks))


@router.delete("/{entry_id}", status_code=204)
def delete_entry(
    entry: KBEntry = Depends(get_entry),
    db: Session = Depends(get_db),
):
    chunk_ids = [chunk.id for chunk in entry.chunks]
    db.delete(entry)
    db.commit()
    search.kb_index.remove(chunk_ids)
    return Response(status_code=204)
