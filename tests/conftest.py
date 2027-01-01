
import os
import tempfile
from pathlib import Path
from uuid import uuid4

_tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["SUPPORTFLOW_DB"] = str(Path(_tmp.name) / "test.db")
os.environ["SUPPORTFLOW_SEED_DEMO"] = "false"
os.environ["ANTHROPIC_API_KEY"] = ""
# Throwaway credentials. These take precedence over .env, so tests never use the real ones.
os.environ["SUPPORTFLOW_SECRET_KEY"] = "test-only-secret-key-0123456789abcdef"
os.environ["SUPPORTFLOW_ADMIN_EMAIL"] = "admin@test.local"
os.environ["SUPPORTFLOW_ADMIN_PASSWORD"] = "test-only-password"
os.environ["SUPPORTFLOW_COOKIE_SECURE"] = "false"

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app


@pytest.fixture(scope="session")
def _client():
    with TestClient(app) as client:
        email = os.environ["SUPPORTFLOW_ADMIN_EMAIL"]
        password = os.environ["SUPPORTFLOW_ADMIN_PASSWORD"]

        response = client.post(
            "/api/auth/login",
            json={"email": email, "password": password},
        )
        assert response.status_code == 200, response.text

        yield client


@pytest.fixture
def client(_client):
    """An empty workspace for every test, authenticated as admin."""
    for ticket in _client.get("/api/tickets?page_size=100").json()["items"]:
        _client.delete(f"/api/tickets/{ticket['id']}")

    for entry in _client.get("/api/kb").json():
        _client.delete(f"/api/kb/{entry['id']}")

    return _client


@pytest.fixture
def anonymous(_client):
    """A separate browser with no session."""
    return TestClient(app)


@pytest.fixture
def register(_client):
    """Register a new customer. Returns their own signed-in client."""
    def make(name="Ana Diaz"):
        browser = TestClient(app)
        response = browser.post(
            "/api/auth/register",
            json={
                "full_name": name,
                "email": f"{uuid4().hex}@test.local",
                "password": "customer-password",
            },
        )
        assert response.status_code == 201, response.text
        browser.user = response.json()
        return browser

    return make


@pytest.fixture
def make_ticket(client):
    def make(
        message="I want a refund for order #123, when do I get my money back?",
        subject="Refund",
        name="Ana Diaz",
    ):
        response = client.post(
            "/api/tickets",
            json={
                "subject": subject,
                "message": message,
                "customer_name": name,
            },
        )
        assert response.status_code == 201, response.text
        return response.json()

    return make


@pytest.fixture
def refund_faq(client):
    response = client.post(
        "/api/kb",
        json={
            "title": "How long do refunds take?",
            "content": (
                "Refunds reach your bank within 7 business days of approval."
            ),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()
