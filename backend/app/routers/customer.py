
"""Customer ticket portal and admin conversation endpoints."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app import schemas as s
from backend.app.services import attachments, vision
from backend.app.services.auth import (
    admin_dependency,
    current_user_dependency,
)
from backend.app.services.tickets import create_ticket, customer_message
from database.models import Attachment, Feedback, Message, Ticket, User, utcnow
from database.session import get_db


router = APIRouter(
    prefix="/api",
    tags=["customer portal"],
)


# -------------------------
# Authentication helpers
# -------------------------

def customer_dependency(
    user: User = Depends(current_user_dependency),
) -> User:
    if user.role != "customer":
        raise HTTPException(
            status_code=403,
            detail="This endpoint is available to customer accounts only.",
        )
    return user


def owned_ticket(
    ticket_id: int,
    user: User,
    db: Session,
) -> Ticket:
    ticket = db.scalar(
        select(Ticket).where(
            Ticket.id == ticket_id,
            Ticket.customer_id == user.id,
            Ticket.is_demo.is_(False),
        )
    )

    if not ticket:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found.",
        )

    return ticket


read_ticket = attachments.body_with_images(s.CustomerTicketCreate)
read_message = attachments.body_with_images(s.MessageCreate, image_only=s.MessageWithImages)


# -------------------------
# Customer endpoints
# -------------------------

@router.get("/customer/upload-limits")
def customer_upload_limits(_: User = Depends(customer_dependency)):
    return attachments.limits()


@router.get("/customer/attachments/{attachment_id}")
def customer_attachment(
    attachment_id: int,
    user: User = Depends(customer_dependency),
    db: Session = Depends(get_db),
):
    """An image from the customer's own conversation. Staff-only images are not found."""
    attachment = db.get(Attachment, attachment_id)
    if not attachment or attachment.message_id is None:
        raise HTTPException(404, "Image not found.")
    owned_ticket(attachment.ticket_id, user, db)
    return attachments.serve(attachment)


@router.post(
    "/customer/tickets",
    response_model=s.CustomerTicketDetail,
    status_code=201,
    openapi_extra=attachments.json_or_form(s.CustomerTicketCreate),
)
def submit_ticket(
    background: BackgroundTasks,
    user: User = Depends(customer_dependency),
    sent: tuple = Depends(read_ticket),
    db: Session = Depends(get_db),
):
    """Create a ticket owned by the authenticated customer."""

    body, files = sent
    message = customer_message(user, body.message)
    images = attachments.attach(files, user, message=message)

    # The first message and its images are saved with the ticket, so none can exist alone.
    ticket = create_ticket(
        db,
        subject=body.subject,
        message=body.message,
        customer_name=user.full_name,
        customer_email=user.email,
        customer_id=user.id,
        channel=body.channel,
        messages=[message],
        attachments=images,
    )
    if images:
        background.add_task(vision.analyse_later, ticket.id)
    return ticket


@router.get(
    "/customer/tickets",
    response_model=list[s.CustomerTicketOut],
)
def list_customer_tickets(
    user: User = Depends(customer_dependency),
    db: Session = Depends(get_db),
):
    """Return only tickets belonging to the logged-in customer."""

    return db.scalars(
        select(Ticket)
        .where(
            Ticket.customer_id == user.id,
            Ticket.is_demo.is_(False),
        )
        .order_by(Ticket.updated_at.desc(), Ticket.id.desc())
    ).all()


@router.get(
    "/customer/tickets/{ticket_id}",
    response_model=s.CustomerTicketDetail,
)
def get_customer_ticket(
    ticket_id: int,
    user: User = Depends(customer_dependency),
    db: Session = Depends(get_db),
):
    """Return a customer's ticket and its conversation."""

    ticket = owned_ticket(ticket_id, user, db)

    return ticket


@router.post(
    "/customer/tickets/{ticket_id}/messages",
    response_model=s.MessageOut,
    status_code=201,
    openapi_extra=attachments.json_or_form(s.MessageCreate),
)
def send_customer_message(
    ticket_id: int,
    background: BackgroundTasks,
    user: User = Depends(customer_dependency),
    sent: tuple = Depends(read_message),
    db: Session = Depends(get_db),
):
    """Allow a customer to reply to their own support ticket."""

    ticket = owned_ticket(ticket_id, user, db)

    if ticket.status == "resolved":
        raise HTTPException(
            status_code=409,
            detail="This ticket is closed. Please create a new ticket.",
        )

    body, files = sent
    message = customer_message(user, body.body)
    ticket.messages.append(message)
    images = attachments.attach(files, user, ticket=ticket, message=message)

    # The ticket is waiting for an agent again.
    ticket.status = "open"
    ticket.updated_at = utcnow()

    attachments.commit_or_discard(db, images)
    db.refresh(message)
    if images:
        background.add_task(vision.analyse_later, ticket.id)

    return message


@router.post(
    "/customer/tickets/{ticket_id}/close",
    response_model=s.CustomerTicketOut,
)
def close_customer_ticket(
    ticket_id: int,
    user: User = Depends(customer_dependency),
    db: Session = Depends(get_db),
):
    """Allow a customer to close their own ticket."""

    ticket = owned_ticket(ticket_id, user, db)

    ticket.status = "resolved"
    ticket.updated_at = utcnow()

    db.commit()
    db.refresh(ticket)

    return ticket


@router.post(
    "/customer/tickets/{ticket_id}/feedback",
    response_model=s.CustomerTicketDetail,
)
def rate_support(
    ticket_id: int,
    body: s.RatingCreate,
    user: User = Depends(customer_dependency),
    db: Session = Depends(get_db),
):
    """Rate a closed ticket. Rating again replaces the earlier answer."""

    ticket = owned_ticket(ticket_id, user, db)

    if ticket.status != "resolved":
        raise HTTPException(
            status_code=409,
            detail="You can rate this ticket once it is closed.",
        )

    rating = next(
        (f for f in ticket.feedback if f.kind == "customer_rating"), None
    )
    if rating is None:
        rating = Feedback(kind="customer_rating")
        ticket.feedback.append(rating)

    rating.helpful = body.helpful
    rating.comment = body.comment
    rating.created_at = utcnow()

    db.commit()
    db.refresh(ticket)

    return ticket


# -------------------------
# Admin conversation endpoints
# -------------------------

@router.get("/admin/upload-limits", dependencies=[Depends(admin_dependency)])
def admin_upload_limits():
    return attachments.limits()


@router.get("/admin/attachments/{attachment_id}", dependencies=[Depends(admin_dependency)])
def admin_attachment(attachment_id: int, db: Session = Depends(get_db)):
    attachment = db.get(Attachment, attachment_id)
    if not attachment:
        raise HTTPException(404, "Image not found.")
    return attachments.serve(attachment)


@router.post(
    "/admin/tickets/{ticket_id}/messages",
    response_model=s.AdminMessageOut,
    status_code=201,
    dependencies=[Depends(admin_dependency)],
    openapi_extra=attachments.json_or_form(s.MessageCreate),
)
def send_admin_message(
    ticket_id: int,
    user: User = Depends(current_user_dependency),
    sent: tuple = Depends(read_message),
    db: Session = Depends(get_db),
):
    """Allow an authenticated admin to reply to a customer."""

    ticket = db.get(Ticket, ticket_id)

    if not ticket or ticket.is_demo:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found.",
        )

    if ticket.customer_id is None:
        raise HTTPException(
            status_code=409,
            detail="This customer has no portal account, so a reply here would not reach them.",
        )

    body, files = sent
    message = Message(sender_id=user.id, sender_role="admin", body=body.body)
    ticket.messages.append(message)
    images = attachments.attach(files, user, ticket=ticket, message=message)

    ticket.status = "pending"
    ticket.updated_at = utcnow()

    attachments.commit_or_discard(db, images)
    db.refresh(message)

    return message
