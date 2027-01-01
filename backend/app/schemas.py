from datetime import datetime
from typing import Annotated, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, StringConstraints, model_validator

Category = Literal["ACCOUNT", "CANCEL", "CONTACT", "DELIVERY", "FEEDBACK", "INVOICE",
                   "ORDER", "PAYMENT", "REFUND", "SHIPPING", "SUBSCRIPTION"]
Priority = Literal["urgent", "high", "medium", "low"]
Status = Literal["open", "pending", "resolved"]
Channel = Literal["email", "chat", "web"]

UTCDatetime = Annotated[datetime, PlainSerializer(lambda d: d.isoformat() + "Z", return_type=str)]


def text(max_length: int, min_length: int = 1):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length)]


# Whitespace is removed before the pattern is checked, so a stray space is not an error.
Email = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=5, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- requests ----
class TicketCreate(BaseModel):
    subject: text(200)
    message: text(8000, 5)
    customer_name: text(120)
    customer_email: Email | None = None
    channel: Channel = "email"


class StatusUpdate(BaseModel):
    status: Status


class PredictRequest(BaseModel):
    text: text(8000, 5)


class Correction(BaseModel):
    category: Category | None = None
    priority: Priority | None = None
    comment: text(1000) | None = None

    @model_validator(mode="after")
    def _has_change(self):
        if not (self.category or self.priority):
            raise ValueError("Provide a category or a priority")
        return self


class RatingCreate(BaseModel):
    helpful: bool
    comment: text(1000) | None = None


class ResponseEdit(BaseModel):
    text: text(10000)


class ResponseReject(BaseModel):
    reason: text(1000) | None = None


class MessageCreate(BaseModel):
    body: text(10000)


class MessageWithImages(BaseModel):
    """Pictures can speak for themselves, so the text is optional when some are attached."""
    body: text(10000, 0) = ""


class CustomerTicketCreate(BaseModel):
    subject: text(200)
    message: text(8000, 5)
    channel: Channel = "web"


class KBCreate(BaseModel):
    title: text(200)
    content: text(100_000, 10)
    kind: Literal["faq", "document"] = "faq"


# ---- responses ----
class PredictionOut(ORM):
    category: str
    category_score: float
    intent: str
    intent_score: float
    alternatives: list[dict]
    needs_review: bool
    priority: str
    priority_points: int
    priority_reasons: list[dict]
    model_version: str


class AttachmentOut(ORM):
    id: int
    original_name: str
    mime_type: str
    size: int
    width: int
    height: int
    uploader_role: str
    created_at: UTCDatetime


class AdminAttachmentOut(AttachmentOut):
    message_id: int | None
    analysis_status: str | None
    analysis: dict | None
    analysis_detail: str | None
    analysed_at: UTCDatetime | None


class WritingOut(ORM):
    language: str
    script: str
    mixed: bool


class MessageOut(ORM):
    id: int
    ticket_id: int
    sender_id: int | None
    sender_role: str
    body: str
    created_at: UTCDatetime
    attachments: list[AttachmentOut]


class AdminMessageOut(MessageOut):
    """Adds what only staff see: the image analysis and the detected language."""
    language: str | None
    script: str | None
    attachments: list[AdminAttachmentOut]


class CustomerTicketOut(ORM):
    id: int
    subject: str
    status: str
    category: str
    priority: str
    created_at: UTCDatetime
    updated_at: UTCDatetime


class CustomerTicketDetail(CustomerTicketOut):
    messages: list[MessageOut]
    customer_rating: bool | None


class TicketOut(ORM):
    id: int
    customer_id: int | None
    subject: str
    message: str
    customer_name: str
    customer_email: str | None
    channel: str
    status: str
    category: str
    priority: str
    resolution: str | None
    is_demo: bool
    created_at: UTCDatetime
    updated_at: UTCDatetime
    prediction: PredictionOut


class SuggestionOut(ORM):
    id: int
    ticket_id: int
    text: str
    original_text: str
    status: str
    generator: str
    generator_detail: str
    evidence_sufficient: bool
    sources: list[dict]
    language: str | None
    script: str | None
    image_count: int | None
    created_at: UTCDatetime
    reviewed_at: UTCDatetime | None


class FeedbackOut(ORM):
    id: int
    kind: str
    old_value: str | None
    new_value: str | None
    edited: bool | None
    helpful: bool | None
    comment: str | None
    created_at: UTCDatetime


class TicketDetail(TicketOut):
    responses: list[SuggestionOut]
    feedback: list[FeedbackOut]
    messages: list[AdminMessageOut]
    record_images: list[AdminAttachmentOut]
    writing: WritingOut | None


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class SimilarTicket(BaseModel):
    id: int
    subject: str
    message: str
    category: str
    status: str
    resolution: str | None
    is_demo: bool
    score: float


class KBHit(BaseModel):
    entry_id: int
    title: str
    kind: str
    passage: str
    score: float
    is_evidence: bool


class KBOut(ORM):
    id: int
    title: str
    content: str
    kind: str
    is_demo: bool
    created_at: UTCDatetime
    indexed_at: UTCDatetime | None
    chunk_count: int
