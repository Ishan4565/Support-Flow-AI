
"""Persistent entities. All datetimes are stored as naive UTC."""
from datetime import datetime, timezone

from sqlalchemy import JSON, ForeignKey, LargeBinary, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.session import Base
from ml.language import Writing, detect_latest


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(300))
    role: Mapped[str] = mapped_column(String(20), default="customer", index=True)
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    tickets: Mapped[list["Ticket"]] = relationship(back_populates="customer")
    messages: Mapped[list["Message"]] = relationship(back_populates="sender")


class Ticket(Base):
    __tablename__ = "tickets"

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    subject: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    customer_name: Mapped[str] = mapped_column(String(120))
    customer_email: Mapped[str | None] = mapped_column(String(200))
    channel: Mapped[str] = mapped_column(String(20), default="email")
    status: Mapped[str] = mapped_column(String(20), default="open", index=True)
    category: Mapped[str] = mapped_column(String(30), index=True)
    priority: Mapped[str] = mapped_column(String(10), index=True)
    resolution: Mapped[str | None] = mapped_column(Text)
    is_demo: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)

    customer: Mapped[User | None] = relationship(back_populates="tickets")
    prediction: Mapped["Prediction"] = relationship(
        back_populates="ticket", cascade="all, delete-orphan", uselist=False
    )
    responses: Mapped[list["SuggestedResponse"]] = relationship(
        back_populates="ticket", cascade="all, delete-orphan",
        order_by="SuggestedResponse.id.desc()"
    )
    feedback: Mapped[list["Feedback"]] = relationship(
        back_populates="ticket", cascade="all, delete-orphan",
        order_by="Feedback.id.desc()"
    )
    messages: Mapped[list["Message"]] = relationship(
        back_populates="ticket", cascade="all, delete-orphan",
        order_by="Message.id"
    )
    attachments: Mapped[list["Attachment"]] = relationship(
        back_populates="ticket", cascade="all, delete-orphan",
        order_by="Attachment.id"
    )

    @property
    def customer_texts(self) -> list[str]:
        """Everything the customer wrote, oldest first. Tickets entered by staff have no messages."""
        texts = [m.body for m in self.messages if m.sender_role == "customer"]
        return texts if texts and texts[0] == self.message else [self.message, *texts]

    @property
    def writing(self) -> Writing | None:
        """The language and script the customer uses now. Replies are drafted in it."""
        return detect_latest(self.customer_texts)

    @property
    def record_images(self) -> list["Attachment"]:
        """Images staff added to the ticket itself. The customer does not see them."""
        return [a for a in self.attachments if a.message_id is None]

    @property
    def evidence_images(self) -> list["Attachment"]:
        """Images that show the customer's problem, as opposed to images in staff replies."""
        return [a for a in self.attachments if a.message_id is None or a.uploader_role == "customer"]

    @property
    def customer_rating(self) -> bool | None:
        """The customer's own rating of the support they received, if any."""
        return next((f.helpful for f in self.feedback if f.kind == "customer_rating"), None)


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"), index=True
    )
    sender_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    sender_role: Mapped[str] = mapped_column(String(20))
    body: Mapped[str] = mapped_column(Text)
    # Detected for customer messages. Empty when the text says too little, such as "ok".
    language: Mapped[str | None] = mapped_column(String(10))
    script: Mapped[str | None] = mapped_column(String(12))
    created_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)

    ticket: Mapped[Ticket] = relationship(back_populates="messages")
    sender: Mapped[User | None] = relationship(back_populates="messages")
    attachments: Mapped[list["Attachment"]] = relationship(
        back_populates="message", order_by="Attachment.id"
    )


class Attachment(Base):
    """An uploaded image. The file itself is in the private upload folder."""
    __tablename__ = "attachments"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"), index=True
    )
    # Empty for images staff added to the ticket record rather than to a message.
    message_id: Mapped[int | None] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), index=True
    )
    uploader_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    uploader_role: Mapped[str] = mapped_column(String(20))
    original_name: Mapped[str] = mapped_column(String(200))  # For display only.
    stored_name: Mapped[str] = mapped_column(String(60), unique=True)
    mime_type: Mapped[str] = mapped_column(String(40))
    size: Mapped[int]
    width: Mapped[int]
    height: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    # What the vision model reported. Status is empty until analysis was attempted,
    # then "complete", "unavailable" (not possible as configured) or "failed" (may work later).
    analysis_status: Mapped[str | None] = mapped_column(String(20))
    analysis: Mapped[dict | None] = mapped_column(JSON)
    analysis_detail: Mapped[str | None] = mapped_column(String(300))  # The model, or the reason.
    analysed_at: Mapped[datetime | None]

    ticket: Mapped[Ticket] = relationship(back_populates="attachments")
    message: Mapped[Message | None] = relationship(back_populates="attachments")


class Prediction(Base):
    """What the model and rules said when the ticket arrived. Never edited."""
    __tablename__ = "predictions"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"), unique=True
    )
    category: Mapped[str] = mapped_column(String(30))
    category_score: Mapped[float]
    intent: Mapped[str] = mapped_column(String(50), index=True)
    intent_score: Mapped[float]
    alternatives: Mapped[list] = mapped_column(JSON)
    needs_review: Mapped[bool]
    priority: Mapped[str] = mapped_column(String(10))
    priority_points: Mapped[int]
    priority_reasons: Mapped[list] = mapped_column(JSON)
    model_version: Mapped[str] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    ticket: Mapped[Ticket] = relationship(back_populates="prediction")


class SuggestedResponse(Base):
    __tablename__ = "suggested_responses"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"), index=True
    )
    original_text: Mapped[str] = mapped_column(Text)
    text: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    generator: Mapped[str] = mapped_column(String(20))
    generator_detail: Mapped[str] = mapped_column(String(200))
    evidence_sufficient: Mapped[bool]
    sources: Mapped[list] = mapped_column(JSON)
    language: Mapped[str | None] = mapped_column(String(10))
    script: Mapped[str | None] = mapped_column(String(12))
    image_count: Mapped[int | None]  # Analysed images the draft took into account.
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    reviewed_at: Mapped[datetime | None]

    ticket: Mapped[Ticket] = relationship(back_populates="responses")


class Feedback(Base):
    __tablename__ = "feedback"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(30), index=True)
    old_value: Mapped[str | None] = mapped_column(String(50))
    new_value: Mapped[str | None] = mapped_column(String(50))
    edited: Mapped[bool | None]
    helpful: Mapped[bool | None]
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    ticket: Mapped[Ticket] = relationship(back_populates="feedback")


class KBEntry(Base):
    __tablename__ = "kb_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(20), default="faq")
    is_demo: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    indexed_at: Mapped[datetime | None]

    chunks: Mapped[list["KBChunk"]] = relationship(
        back_populates="entry", cascade="all, delete-orphan",
        order_by="KBChunk.position"
    )


class KBChunk(Base):
    __tablename__ = "kb_chunks"

    id: Mapped[int] = mapped_column(primary_key=True)
    entry_id: Mapped[int] = mapped_column(
        ForeignKey("kb_entries.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int]
    text: Mapped[str] = mapped_column(Text)
    embedding: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)

    entry: Mapped[KBEntry] = relationship(back_populates="chunks")
