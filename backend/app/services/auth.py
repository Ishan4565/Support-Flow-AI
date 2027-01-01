
"""Password hashing and signed session authentication."""
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import threading
import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from database.models import User
from database.session import get_db

log = logging.getLogger(__name__)

COOKIE_NAME = "supportflow_session"
ADMIN_COOKIE_NAME = "supportflow_admin_session"
# Each frontend names itself in this header, so both can be signed in at once in one
# browser. It only selects a cookie. Access always depends on the user's stored role.
APP_HEADER = "X-SupportFlow-App"
ITERATIONS = 600_000
SESSION_SECONDS = 60 * 60 * 24 * 7


class LoginThrottle:
    """Blocks password guessing: too many recent failures per address and email."""

    def __init__(self, limit: int = 10, window: int = 300):
        self.limit, self.window = limit, window
        self._failures: dict[tuple[str, str], list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: tuple[str, str]) -> list[float]:
        cutoff = time.monotonic() - self.window
        return [t for t in self._failures.get(key, []) if t > cutoff]

    def blocked(self, key: tuple[str, str]) -> bool:
        with self._lock:
            return len(self._recent(key)) >= self.limit

    def failed(self, key: tuple[str, str]) -> None:
        with self._lock:
            self._failures[key] = [*self._recent(key), time.monotonic()]
            if len(self._failures) > 1000:
                self._failures = {k: r for k in self._failures if (r := self._recent(k))}

    def clear(self, key: tuple[str, str]) -> None:
        with self._lock:
            self._failures.pop(key, None)


login_throttle = LoginThrottle()


def cookie_name(request: Request) -> str:
    # An <img> cannot send headers, so image links name the app in the query string.
    app = request.headers.get(APP_HEADER) or request.query_params.get("app")
    is_admin_app = app == "admin"
    return ADMIN_COOKIE_NAME if is_admin_app else COOKIE_NAME


def cookie_secure() -> bool:
    return os.getenv("SUPPORTFLOW_COOKIE_SECURE", "false").lower() == "true"


def secret_key() -> bytes:
    value = os.getenv("SUPPORTFLOW_SECRET_KEY", "")
    if len(value) < 32:
        raise RuntimeError(
            "SUPPORTFLOW_SECRET_KEY must contain at least 32 characters. "
            "Check your .env file."
        )
    return value.encode("utf-8")


def hash_password(password: str) -> str:
    if len(password) < 10:
        raise ValueError("Password must contain at least 10 characters.")

    salt = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, ITERATIONS
    )
    return (
        f"pbkdf2_sha256${ITERATIONS}$"
        f"{base64.urlsafe_b64encode(salt).decode()}$"
        f"{base64.urlsafe_b64encode(derived).decode()}"
    )


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations, salt_text, hash_text = stored.split("$")
        if algorithm != "pbkdf2_sha256":
            return False

        rounds = int(iterations)
        if rounds < 100_000 or rounds > 2_000_000:
            return False

        salt = base64.urlsafe_b64decode(salt_text)
        expected = base64.urlsafe_b64decode(hash_text)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, rounds
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError, UnicodeError):
        return False


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def _account_mark(user: User) -> str:
    """Ties a session to this exact account. IDs are reused when a temporary database is
    recreated, so an ID alone could open someone else's account. Hashes are salted."""
    return _encode(
        hmac.new(
            secret_key(), f"account:{user.password_hash}".encode("utf-8"), hashlib.sha256
        ).digest()[:16]
    )


def create_session(user: User) -> str:
    payload = {
        "sub": user.id,
        "acc": _account_mark(user),
        "exp": int(time.time()) + SESSION_SECONDS,
        "nonce": secrets.token_urlsafe(12),
    }
    encoded = _encode(
        json.dumps(payload, separators=(",", ":")).encode("utf-8")
    )
    signature = _encode(
        hmac.new(secret_key(), encoded.encode("ascii"), hashlib.sha256).digest()
    )
    return f"{encoded}.{signature}"


def read_session(token: str) -> tuple[int, str] | None:
    """The user ID and account mark of a valid, unexpired token."""
    try:
        encoded, supplied_signature = token.split(".", 1)
        expected_signature = _encode(
            hmac.new(
                secret_key(), encoded.encode("ascii"), hashlib.sha256
            ).digest()
        )

        if not hmac.compare_digest(supplied_signature, expected_signature):
            return None

        payload = json.loads(_decode(encoded))
        if int(payload["exp"]) <= int(time.time()):
            return None

        user_id = int(payload["sub"])
        return (user_id, str(payload["acc"])) if user_id > 0 else None
    except (ValueError, TypeError, KeyError, UnicodeError):
        return None


def get_current_user(request: Request, db: Session) -> User:
    token = request.cookies.get(cookie_name(request))
    if not token:
        raise HTTPException(status_code=401, detail="Please log in.")

    session = read_session(token)
    user = db.get(User, session[0]) if session else None
    if session is None or (user and not hmac.compare_digest(session[1].encode(), _account_mark(user).encode())):
        raise HTTPException(
            status_code=401,
            detail="Your session is invalid or expired. Please log in again.",
        )

    if not user or not user.is_active:
        raise HTTPException(
            status_code=401, detail="Account unavailable. Please log in again."
        )

    return user


def current_user_dependency(
    request: Request, db: Session = Depends(get_db)
) -> User:
    return get_current_user(request, db)


def admin_dependency(
    request: Request, db: Session = Depends(get_db)
) -> User:
    user = get_current_user(request, db)
    if user.role != "admin":
        raise HTTPException(
            status_code=403, detail="Administrator access required."
        )
    return user


def bootstrap_admin(db: Session) -> None:
    """Create the initial administrator from private environment settings."""
    email = os.getenv("SUPPORTFLOW_ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("SUPPORTFLOW_ADMIN_PASSWORD", "")

    if not email or not password:
        raise RuntimeError(
            "Set SUPPORTFLOW_ADMIN_EMAIL and SUPPORTFLOW_ADMIN_PASSWORD in .env."
        )

    if len(password) < 10:
        raise RuntimeError("The configured administrator password is too short.")

    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        if existing.role != "admin":
            raise RuntimeError(
                "The configured administrator email already belongs "
                "to a non-admin account."
            )
        if not verify_password(password, existing.password_hash):
            log.warning(
                "SUPPORTFLOW_ADMIN_PASSWORD does not match the stored administrator "
                "password. The stored password stays in effect."
            )
        return

    admin = User(
        email=email,
        full_name="SupportFlow Administrator",
        password_hash=hash_password(password),
        role="admin",
        is_active=True,
    )
    db.add(admin)
    db.commit()
