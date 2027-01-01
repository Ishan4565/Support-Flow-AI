"""Uploaded images: reading the request, checking the files, storing and removing them.

A file is accepted for what it contains, not for its name or declared type. It is stored
under a random name in a private folder and only leaves through an authorised endpoint.
"""
import io
import logging
import warnings
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from uuid import uuid4

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session
from starlette.datastructures import UploadFile

from backend.app import config
from database.models import Attachment, Message, Ticket, User

log = logging.getLogger(__name__)

# What the file contains -> (MIME type it is served as, extension it is stored with).
FORMATS = {"JPEG": ("image/jpeg", "jpg"), "PNG": ("image/png", "png"), "WEBP": ("image/webp", "webp")}
DECLARED = {mime for mime, _ in FORMATS.values()} | {"image/jpg", "image/pjpeg"}
MAX_PIXELS = 100_000_000  # A small file can unpack into a huge picture.
FORM_ROOM = 1024 * 1024  # For the text fields sent along with the images.


@dataclass(frozen=True)
class Upload:
    name: str
    mime_type: str
    data: bytes
    extension: str
    width: int
    height: int


def limits() -> dict:
    return {
        "max_images": config.MAX_IMAGES,
        "max_bytes": config.MAX_IMAGE_BYTES,
        "types": [mime for mime, _ in FORMATS.values()],
    }


def display_name(name: str | None) -> str:
    """The last part of the name, without control characters. Only ever shown, never used as a path."""
    last = PurePosixPath((name or "").replace("\\", "/")).name
    clean = "".join(c for c in last if c.isprintable()).strip()
    return clean[-200:] or "image"


def check_image(name: str | None, declared: str | None, data: bytes) -> Upload:
    shown = display_name(name)
    if len(data) > config.MAX_IMAGE_BYTES:
        raise HTTPException(413, f"{shown} is larger than {config.MAX_IMAGE_BYTES / 1024 / 1024:g} MB.")
    wrong_type = HTTPException(415, f"{shown} is not a JPEG, PNG or WebP image.")
    if (declared or "").split(";")[0].strip().lower() not in DECLARED:
        raise wrong_type
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=list(FORMATS)) as image:
                width, height = image.size
                if width * height > MAX_PIXELS:
                    raise HTTPException(413, f"{shown} has too many pixels. Please send a smaller version.")
                mime_type, extension = FORMATS[image.format]
                image.load()  # Reads every pixel, so a damaged or disguised file fails here.
    except HTTPException:
        raise
    except Exception as exc:  # Pillow raises many different types for malformed files.
        raise wrong_type from exc
    return Upload(shown, mime_type, data, extension, width, height)


# ---- Reading requests ------------------------------------------------------------------
def body_with_images(model: type[BaseModel], image_only: type[BaseModel] | None = None):
    """A dependency that accepts JSON as before, or a form with the same fields plus `images`.

    `image_only` replaces the model when images are attached, so text can become optional.
    """
    async def read(request: Request) -> tuple[BaseModel, list[tuple]]:
        files: list[tuple] = []
        chosen = model
        if request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
            fields, files = await read_form(request)
            if files and image_only:
                chosen = image_only
        else:
            try:
                fields = await request.json()
            except ValueError as exc:
                raise RequestValidationError(
                    [{"type": "json_invalid", "loc": ("body",), "msg": "Invalid JSON", "input": None}]) from exc
        try:
            return chosen.model_validate(fields), files
        except ValidationError as exc:
            raise RequestValidationError(
                [{**e, "loc": ("body", *e["loc"])} for e in exc.errors(include_url=False)]) from exc
    return read


async def read_form(request: Request) -> tuple[dict, list[tuple]]:
    """Text fields and raw (name, declared type, bytes) files. Oversized requests are refused unread."""
    length = request.headers.get("content-length", "")
    if not length.isdecimal():
        raise HTTPException(411, "The upload did not say how large it is.")
    if int(length) > config.MAX_IMAGES * config.MAX_IMAGE_BYTES + FORM_ROOM:
        raise HTTPException(413, too_large())
    async with request.form(max_files=config.MAX_IMAGES + 20, max_fields=20) as form:
        fields = {k: v for k, v in form.items() if isinstance(v, str)}
        sent = [f for f in form.getlist("images") if isinstance(f, UploadFile)]
        if len(sent) > config.MAX_IMAGES:
            raise HTTPException(413, too_large())
        return fields, [(f.filename, f.content_type, await f.read()) for f in sent]


def too_large() -> str:
    return (f"You can attach up to {config.MAX_IMAGES} images at a time, "
            f"each up to {config.MAX_IMAGE_BYTES / 1024 / 1024:g} MB.")


def json_or_form(model: type[BaseModel]) -> dict:
    """API docs for endpoints that use `body_with_images`."""
    schema = model.model_json_schema()
    images = {"type": "array", "items": {"type": "string", "format": "binary"}, "maxItems": config.MAX_IMAGES}
    form = {**schema, "properties": {**schema.get("properties", {}), "images": images}}
    return {"requestBody": {"required": True, "content": {
        "application/json": {"schema": schema}, "multipart/form-data": {"schema": form}}}}


# ---- Storing ---------------------------------------------------------------------------
def attach(files: list[tuple], user: User, ticket: Ticket | None = None,
           message: Message | None = None) -> list[Attachment]:
    """Check every file, then write them. The caller commits, using `commit_or_discard`."""
    uploads = [check_image(*f) for f in files]
    rows: list[Attachment] = []
    if uploads:
        config.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    try:
        for upload in uploads:
            stored = f"{uuid4().hex}.{upload.extension}"
            row = Attachment(
                uploader_id=user.id, uploader_role=user.role, original_name=upload.name,
                stored_name=stored, mime_type=upload.mime_type, size=len(upload.data),
                width=upload.width, height=upload.height)
            rows.append(row)
            (config.UPLOAD_DIR / stored).write_bytes(upload.data)
    except OSError as exc:
        discard([r.stored_name for r in rows])
        log.error("Could not store an upload: %s", exc)
        raise HTTPException(507, "The images could not be saved. Please try again later.") from exc
    for row in rows:
        if ticket is not None:  # First, because every row needs its ticket when it is saved.
            ticket.attachments.append(row)
        if message is not None:
            message.attachments.append(row)
    return rows


def commit_or_discard(db: Session, rows: list[Attachment]) -> None:
    names = [r.stored_name for r in rows]
    try:
        db.commit()
    except Exception:
        db.rollback()
        discard(names)
        raise


def discard(stored_names: list[str]) -> None:
    for name in stored_names:
        try:
            (config.UPLOAD_DIR / name).unlink(missing_ok=True)
        except OSError as exc:  # For example, open in another program on Windows.
            log.warning("Could not remove the upload %s: %s", name, exc)


def path_of(attachment: Attachment) -> Path:
    return config.UPLOAD_DIR / attachment.stored_name


def serve(attachment: Attachment) -> FileResponse:
    path = path_of(attachment)
    if not path.is_file():
        raise HTTPException(404, "The image file is missing from the server.")
    return FileResponse(
        path, media_type=attachment.mime_type, filename=attachment.original_name,
        content_disposition_type="inline",
        headers={
            "Cache-Control": "private, max-age=600",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        })
