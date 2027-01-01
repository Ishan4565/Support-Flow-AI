
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from backend.app import schemas as s
from backend.app.services import attachments, responder, search, vision
from backend.app.services.auth import admin_dependency
from backend.app.services.tickets import analyse, create_ticket
from database.models import Feedback, SuggestedResponse, Ticket, User, utcnow
from database.session import get_db
from retrieval.embedder import RetrievalUnavailable

router = APIRouter(
    prefix="/api",
    tags=["tickets"],
    dependencies=[Depends(admin_dependency)],
)

PRIORITY_RANK = case(
    {"urgent": 0, "high": 1, "medium": 2, "low": 3},
    value=Ticket.priority,
)

SORTS = {
    "newest": [Ticket.created_at.desc(), Ticket.id.desc()],
    "oldest": [Ticket.created_at.asc(), Ticket.id.asc()],
    "priority": [PRIORITY_RANK, Ticket.created_at.desc()],
}


def get_ticket(ticket_id: int, db: Session = Depends(get_db)) -> Ticket:
    if ticket := db.get(Ticket, ticket_id):
        return ticket
    raise HTTPException(404, "Ticket not found")


def get_draft(
    response_id: int,
    db: Session = Depends(get_db),
) -> SuggestedResponse:
    response = db.get(SuggestedResponse, response_id)
    if not response:
        raise HTTPException(404, "Suggested response not found")
    if response.status != "draft":
        raise HTTPException(409, f"This response was already {response.status}")
    return response


@router.get("/tickets", response_model=s.Page[s.TicketOut])
def list_tickets(
    q: str = Query("", max_length=200),
    category: s.Category | None = None,
    priority: s.Priority | None = None,
    status: s.Status | None = None,
    sort: Literal["newest", "oldest", "priority"] = "newest",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(Ticket)

    if term := q.strip():
        columns = [
            Ticket.subject,
            Ticket.message,
            Ticket.customer_name,
            Ticket.customer_email,
        ]
        conditions = [
            column.icontains(term, autoescape=True) for column in columns
        ]
        if term.lstrip("#").isdecimal():
            conditions.append(Ticket.id == int(term.lstrip("#")[:15]))
        query = query.where(or_(*conditions))

    for column, value in (
        (Ticket.category, category),
        (Ticket.priority, priority),
        (Ticket.status, status),
    ):
        if value:
            query = query.where(column == value)

    total = db.scalar(
        select(func.count()).select_from(query.subquery())
    )
    items = db.scalars(
        query.order_by(*SORTS[sort])
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("/tickets", response_model=s.TicketDetail, status_code=201)
def create(body: s.TicketCreate, db: Session = Depends(get_db)):
    return create_ticket(db, **body.model_dump())


@router.get("/tickets/{ticket_id}", response_model=s.TicketDetail)
def detail(ticket: Ticket = Depends(get_ticket)):
    return ticket


@router.patch("/tickets/{ticket_id}", response_model=s.TicketDetail)
def update_status(
    body: s.StatusUpdate,
    ticket: Ticket = Depends(get_ticket),
    db: Session = Depends(get_db),
):
    ticket.status = body.status
    db.commit()
    db.refresh(ticket)
    return ticket


@router.delete("/tickets/{ticket_id}", status_code=204)
def delete_ticket(
    ticket: Ticket = Depends(get_ticket),
    db: Session = Depends(get_db),
):
    ticket_id = ticket.id
    files = [a.stored_name for a in ticket.attachments]
    db.delete(ticket)
    db.commit()
    attachments.discard(files)
    search.tickets_index.remove([ticket_id])
    return Response(status_code=204)


async def read_images(request: Request, _: User = Depends(admin_dependency)) -> list[tuple]:
    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        raise HTTPException(415, "Send the images as a form.")
    return (await attachments.read_form(request))[1]


@router.post("/tickets/{ticket_id}/attachments", response_model=s.TicketDetail, status_code=201)
def add_record_images(
    background: BackgroundTasks,
    ticket: Ticket = Depends(get_ticket),
    user: User = Depends(admin_dependency),
    files: list = Depends(read_images),
    db: Session = Depends(get_db),
):
    """Add images to the ticket record, such as photos received by email. The customer does not see them."""
    if not files:
        raise HTTPException(422, "Choose at least one image.")
    images = attachments.attach(files, user, ticket=ticket)
    attachments.commit_or_discard(db, images)
    db.refresh(ticket)
    background.add_task(vision.analyse_later, ticket.id)
    return ticket


@router.post("/tickets/{ticket_id}/image-analysis", response_model=s.TicketDetail)
def analyse_images(ticket: Ticket = Depends(get_ticket), db: Session = Depends(get_db)):
    """Analyse images that have no result yet. The outcome is stored with each image."""
    vision.analyse_pending(db, ticket)
    db.refresh(ticket)
    return ticket


@router.post("/predict", response_model=s.PredictionOut)
def predict(body: s.PredictRequest):
    return analyse(body.text)


@router.get("/tickets/{ticket_id}/similar", response_model=list[s.SimilarTicket])
def similar(
    ticket: Ticket = Depends(get_ticket),
    k: int = Query(4, ge=1, le=20),
    db: Session = Depends(get_db),
):
    return search.similar_tickets(
        db, search.ticket_text(ticket), k, exclude_id=ticket.id
    )


@router.get("/tickets/{ticket_id}/knowledge", response_model=list[s.KBHit])
def knowledge(
    ticket: Ticket = Depends(get_ticket),
    k: int = Query(4, ge=1, le=20),
    db: Session = Depends(get_db),
):
    return search.search_kb(db, search.ticket_text(ticket), k)


@router.get("/search/tickets", response_model=list[s.SimilarTicket])
def search_tickets(
    q: str = Query(min_length=2, max_length=1000),
    k: int = Query(5, ge=1, le=20),
    db: Session = Depends(get_db),
):
    return search.similar_tickets(db, q, k)


@router.post(
    "/tickets/{ticket_id}/suggestion",
    response_model=s.SuggestionOut,
    status_code=201,
)
def generate(
    ticket: Ticket = Depends(get_ticket),
    db: Session = Depends(get_db),
):
    try:
        hits = search.search_kb_for_reply(db, ticket)
    except RetrievalUnavailable:
        hits = []

    vision.analyse_pending(db, ticket)
    result = responder.draft_reply(ticket, hits)

    for previous in ticket.responses:
        if previous.status == "draft":
            db.delete(previous)

    response = SuggestedResponse(
        ticket_id=ticket.id,
        original_text=result["text"],
        **result,
    )
    db.add(response)
    db.commit()
    db.refresh(response)
    return response


@router.patch("/responses/{response_id}", response_model=s.SuggestionOut)
def save_edit(
    body: s.ResponseEdit,
    response: SuggestedResponse = Depends(get_draft),
    db: Session = Depends(get_db),
):
    response.text = body.text
    db.commit()
    db.refresh(response)
    return response


@router.post("/responses/{response_id}/approve", response_model=s.SuggestionOut)
def approve(
    body: s.ResponseEdit,
    response: SuggestedResponse = Depends(get_draft),
    db: Session = Depends(get_db),
):
    """Record approval. This endpoint does not send a customer message."""
    response.text = body.text
    response.status = "approved"
    response.reviewed_at = utcnow()

    db.add(
        Feedback(
            ticket_id=response.ticket_id,
            kind="approved",
            edited=body.text.strip() != response.original_text.strip(),
        )
    )

    if response.ticket.status == "open":
        response.ticket.status = "pending"

    db.commit()
    db.refresh(response)
    return response


@router.post("/responses/{response_id}/reject", response_model=s.SuggestionOut)
def reject(
    body: s.ResponseReject,
    response: SuggestedResponse = Depends(get_draft),
    db: Session = Depends(get_db),
):
    response.status = "rejected"
    response.reviewed_at = utcnow()
    db.add(
        Feedback(
            ticket_id=response.ticket_id,
            kind="rejected",
            comment=body.reason,
        )
    )
    db.commit()
    db.refresh(response)
    return response


@router.post("/tickets/{ticket_id}/corrections", response_model=s.TicketDetail)
def correct(
    body: s.Correction,
    ticket: Ticket = Depends(get_ticket),
    db: Session = Depends(get_db),
):
    for field in ("category", "priority"):
        new = getattr(body, field)
        old = getattr(ticket, field)

        if new and new != old:
            db.add(
                Feedback(
                    ticket_id=ticket.id,
                    kind=f"{field}_correction",
                    old_value=old,
                    new_value=new,
                    comment=body.comment,
                )
            )
            setattr(ticket, field, new)

    db.commit()
    db.refresh(ticket)
    return ticket


@router.post(
    "/tickets/{ticket_id}/feedback",
    response_model=s.FeedbackOut,
    status_code=201,
)
def rate(
    body: s.RatingCreate,
    ticket: Ticket = Depends(get_ticket),
    db: Session = Depends(get_db),
):
    feedback = Feedback(
        ticket_id=ticket.id,
        kind="rating",
        helpful=body.helpful,
        comment=body.comment,
    )
    db.add(feedback)
    db.commit()
    db.refresh(feedback)
    return feedback
