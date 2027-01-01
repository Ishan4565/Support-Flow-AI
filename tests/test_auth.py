"""Sign-in, sessions, logout and role checks."""
import http.client
import json
import os
import socket
import sqlite3
import subprocess
import sys
import time

import pytest
from fastapi import HTTPException, Request

from backend.app.main import app
from backend.app.services.auth import ADMIN_COOKIE_NAME, COOKIE_NAME, LoginThrottle, create_session, get_current_user
from database.models import User

ADMIN = {"email": "admin@test.local", "password": "test-only-password"}


def test_admin_login_session_and_logout(anonymous):
    assert anonymous.get("/api/auth/me").status_code == 401

    login = anonymous.post("/api/auth/login", json={**ADMIN, "email": " Admin@Test.local "})
    assert login.status_code == 200 and login.json()["role"] == "admin"
    assert "password" not in login.text
    cookie = login.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/" in cookie

    assert anonymous.get("/api/auth/me").json()["role"] == "admin"
    assert anonymous.get("/api/tickets").status_code == 200

    logout = anonymous.post("/api/auth/logout")
    assert logout.status_code == 204
    assert "max-age=0" in logout.headers["set-cookie"].lower()
    assert COOKIE_NAME not in anonymous.cookies
    assert anonymous.get("/api/auth/me").status_code == 401


def test_admin_can_sign_in_after_a_customer_signs_out(register):
    browser = register()
    assert browser.get("/api/auth/me").json()["role"] == "customer"
    assert browser.post("/api/auth/logout").status_code == 204
    assert browser.post("/api/auth/login", json=ADMIN).json()["role"] == "admin"
    assert browser.get("/api/auth/me").json()["role"] == "admin"


def test_logout_on_a_real_server(tmp_path):
    """Regression: TestClient tolerated a response without a status code, but uvicorn
    dropped the connection, so browsers kept the old session and reported no server."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "SUPPORTFLOW_DB": str(tmp_path / "server.db"),
           "SUPPORTFLOW_DISABLE_EMBEDDINGS": "1"}
    log = open(tmp_path / "server.log", "w+", encoding="utf-8")
    server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.app.main:app", "--port", str(port)],
        env=env, stdout=log, stderr=log)

    def call(method, path, body=None, cookie=""):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
        connection.request(method, path, json.dumps(body) if body else None,
                           {"Content-Type": "application/json", "Cookie": cookie})
        response = connection.getresponse()
        response.read()
        connection.close()
        return response.status, response.getheader("set-cookie") or ""

    try:
        deadline = time.monotonic() + 90
        while True:
            try:
                call("GET", "/api/health")
                break
            except OSError:
                if server.poll() is not None or time.monotonic() > deadline:
                    log.seek(0)
                    pytest.fail(f"Server did not start:\n{log.read()}")
                time.sleep(0.25)

        status, cookie = call("POST", "/api/auth/login", ADMIN)
        assert status == 200
        cookie = cookie.split(";")[0]
        assert call("GET", "/api/auth/me", cookie=cookie)[0] == 200
        status, cleared = call("POST", "/api/auth/logout", cookie=cookie)
        assert status == 204 and "max-age=0" in cleared.lower()
    finally:
        server.terminate()
        server.wait(10)
        log.close()


def test_wrong_password_forged_cookie_and_throttling(anonymous):
    bad = {"email": "nobody@test.local", "password": "wrong-password"}
    for _ in range(10):
        assert anonymous.post("/api/auth/login", json=bad).status_code == 401
    assert anonymous.post("/api/auth/login", json=bad).status_code == 429
    assert anonymous.post("/api/auth/login", json=ADMIN).status_code == 200  # others unaffected

    token = anonymous.cookies[COOKIE_NAME]
    anonymous.cookies.clear()
    for forged in (token[:-4] + "xxxx", "junk", "a.b"):
        assert anonymous.get("/api/auth/me", headers={"Cookie": f"{COOKIE_NAME}={forged}"}).status_code == 401


def test_a_session_never_opens_another_account_with_the_same_id():
    """A temporary database starts its IDs again after a reset. Old cookies must not match new accounts."""
    def person(salt):
        return User(id=1, email="a@test.local", password_hash=f"hash-{salt}", role="customer", is_active=True)

    class Db:
        def __init__(self, user): self.user = user
        def get(self, _, user_id): return self.user if user_id == self.user.id else None

    request = Request({"type": "http", "query_string": b"", "headers": [
        (b"cookie", f"{COOKIE_NAME}={create_session(person(1))}".encode())]})
    assert get_current_user(request, Db(person(1))).id == 1
    with pytest.raises(HTTPException) as refused:
        get_current_user(request, Db(person(2)))
    assert refused.value.status_code == 401


def test_throttle_expires():
    throttle = LoginThrottle(limit=1, window=0)
    throttle.failed(("a", "b"))
    assert not throttle.blocked(("a", "b"))


def test_registration_rules(register, anonymous):
    email = register().user["email"]
    body = {"full_name": "Ana Diaz", "email": email.upper(), "password": "customer-password"}
    assert anonymous.post("/api/auth/register", json=body).status_code == 409
    for patch in ({"password": "short"}, {"email": "nope"}, {"full_name": "  "}):
        assert anonymous.post("/api/auth/register", json={**body, "email": "x@test.local", **patch}).status_code == 422
    created = anonymous.post("/api/auth/register", json={**body, "email": "role@test.local", "role": "admin"})
    assert created.json()["role"] == "customer"


PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/register", "/api/auth/logout"}


def _operations():
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            if path.startswith("/api") and path not in PUBLIC:
                yield method.upper(), path


def test_every_endpoint_is_protected(anonymous, register):
    """Covers endpoints added later too: anything not public needs a session, and
    anything outside the customer portal needs an administrator."""
    customer = register()
    checked = 0
    for method, path in _operations():
        url = path
        for name in ("ticket_id", "response_id", "entry_id"):
            url = url.replace("{%s}" % name, "1")
        assert anonymous.request(method, url).status_code == 401, (method, path)
        if not path.startswith(("/api/customer", "/api/auth")):
            assert customer.request(method, url).status_code == 403, (method, path)
        checked += 1
    assert checked > 25


def test_old_database_is_backed_up_and_migrated(tmp_path):
    path = tmp_path / "old.db"
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE tickets (id INTEGER PRIMARY KEY, subject VARCHAR(200) NOT NULL)")
    db.execute("INSERT INTO tickets VALUES (1, 'Keep me')")
    db.commit()
    db.close()

    env = {**os.environ, "SUPPORTFLOW_DB": str(path)}
    for _ in range(2):  # the second run must change nothing
        result = subprocess.run([sys.executable, "-m", "database.migrate"], env=env, capture_output=True, text=True)
        assert result.returncode == 0, result.stderr

    db = sqlite3.connect(path)
    assert db.execute("SELECT subject, customer_id FROM tickets").fetchall() == [("Keep me", None)]
    db.close()
    backups = list(tmp_path.glob("old.pre-migration-*.db"))
    assert len(backups) == 1
    db = sqlite3.connect(backups[0])
    assert db.execute("SELECT subject FROM tickets").fetchall() == [("Keep me",)]
    db.close()


def test_each_portal_keeps_its_own_session(anonymous, register):
    admin_app, customer_app = {"X-SupportFlow-App": "admin"}, {"X-SupportFlow-App": "customer"}
    customer = {"email": register().user["email"], "password": "customer-password"}

    # The wrong kind of account is refused and gets no session.
    for headers, login in ((admin_app, customer), (customer_app, ADMIN)):
        refused = anonymous.post("/api/auth/login", json=login, headers=headers)
        assert refused.status_code == 403 and "set-cookie" not in refused.headers

    # One browser can be signed in to both, and signing out of one keeps the other.
    assert anonymous.post("/api/auth/login", json=ADMIN, headers=admin_app).status_code == 200
    assert anonymous.post("/api/auth/login", json=customer, headers=customer_app).status_code == 200
    assert anonymous.get("/api/auth/me", headers=admin_app).json()["role"] == "admin"
    assert anonymous.get("/api/auth/me", headers=customer_app).json()["role"] == "customer"
    assert anonymous.post("/api/auth/logout", headers=customer_app).status_code == 204
    assert anonymous.get("/api/auth/me", headers=customer_app).status_code == 401
    assert anonymous.get("/api/tickets", headers=admin_app).status_code == 200


def test_the_app_header_grants_nothing(register):
    customer = register()
    token = customer.cookies[COOKIE_NAME]
    forged = {"X-SupportFlow-App": "admin", "Cookie": f"{ADMIN_COOKIE_NAME}={token}"}
    assert customer.get("/api/tickets", headers=forged).status_code == 403
