
"""Customer registration, login, logout and current-user endpoints."""
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app import schemas as s
from backend.app.services.auth import (
    APP_HEADER,
    SESSION_SECONDS,
    cookie_name,
    cookie_secure,
    create_session,
    current_user_dependency,
    hash_password,
    login_throttle,
    verify_password,
)
from database.models import User
from database.session import get_db

router = APIRouter(prefix="/api/auth", tags=["authentication"])


class RegisterRequest(BaseModel):
    full_name: s.text(120, 2)
    email: s.Email
    password: str = Field(min_length=10, max_length=128)


class LoginRequest(BaseModel):
    email: s.Email
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    role: str
    is_active: bool


WRONG_APP = {
    "admin": "This account doesn't have administrator access. Use the customer portal instead.",
    "customer": "This is an administrator account. Sign in at the admin portal instead.",
}


def set_session_cookie(request: Request, response: Response, user: User) -> None:
    response.set_cookie(
        key=cookie_name(request),
        value=create_session(user),
        max_age=SESSION_SECONDS,
        httponly=True,
        secure=cookie_secure(),
        samesite="strict",
        path="/",
    )


@router.post("/register", response_model=UserOut, status_code=201)
def register(
    body: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    email = body.email.strip().lower()

    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists.")

    user = User(
        email=email,
        full_name=body.full_name,
        password_hash=hash_password(body.password),
        role="customer",
        is_active=True,
    )
    db.add(user)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists.")

    db.refresh(user)
    set_session_cookie(request, response, user)
    return user


@router.post("/login", response_model=UserOut)
def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    email = body.email.strip().lower()
    attempt = (request.client.host if request.client else "", email)
    if login_throttle.blocked(attempt):
        raise HTTPException(
            429, "Too many failed sign-in attempts. Try again in a few minutes."
        )

    user = db.scalar(select(User).where(User.email == email))

    if not user or not verify_password(body.password, user.password_hash):
        login_throttle.failed(attempt)
        raise HTTPException(401, "Incorrect email or password.")

    if not user.is_active:
        raise HTTPException(403, "This account is disabled.")

    login_throttle.clear(attempt)

    portal = request.headers.get(APP_HEADER)
    if portal in WRONG_APP and portal != user.role:
        raise HTTPException(403, WRONG_APP[portal])

    set_session_cookie(request, response, user)
    return user


@router.post("/logout", status_code=204)
def logout(request: Request):
    # Build the response here. FastAPI's injected Response has no status code, so
    # returning it crashes the server and the browser never clears the cookie.
    response = Response(status_code=204)
    response.delete_cookie(
        key=cookie_name(request),
        path="/",
        httponly=True,
        secure=cookie_secure(),
        samesite="strict",
    )
    return response


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user_dependency)):
    return user
