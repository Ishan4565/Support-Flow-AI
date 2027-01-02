
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect

from backend.app import config
from backend.app.routers import auth, customer, knowledge, system, tickets
from backend.app.services import demo, search
from backend.app.services.auth import bootstrap_admin
from database import models  # noqa: F401
from database.migrate import migrate
from database.session import SessionLocal, engine
from ml.predictor import get_classifier
from retrieval.embedder import RetrievalUnavailable, warm_up

logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s  %(name)s  %(message)s",
)
logging.getLogger("httpx").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(_: FastAPI):
    first_run = not inspect(engine).has_table("tickets")

    migrate()

    get_classifier()
    warm_up()

    with SessionLocal() as db:
        bootstrap_admin(db)

        if first_run and config.SEED_DEMO:
            demo.load_demo(db)
        else:
            search.rebuild_from_db(db)
            search.index_missing_tickets(db)

    yield


app = FastAPI(
    title="SupportFlow AI",
    version="1.0.0",
    lifespan=lifespan,
)

# Comma-separated frontend origins configured in Render.
# Example:
# SUPPORTFLOW_CORS_ORIGINS=https://customer-site.onrender.com,https://admin-site.onrender.com
cors_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "SUPPORTFLOW_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(customer.router)
app.include_router(tickets.router)
app.include_router(knowledge.router)
app.include_router(system.router)


@app.exception_handler(RetrievalUnavailable)
async def retrieval_unavailable(_: Request, exc: RetrievalUnavailable):
    return JSONResponse(
        {"detail": f"Semantic search is unavailable: {exc}"},
        status_code=503,
    )


def serve_app(dist: Path, base: str) -> None:
    """Serve one built frontend under `base`. Unknown paths get its index.html, so
    links into the app keep working after a refresh."""
    if not (dist / "index.html").exists():
        return

    root = dist.resolve()
    app.mount(f"{base}/assets", StaticFiles(directory=dist / "assets"))

    def page(path: str = ""):
        if not base and (
            path in ("api", "admin")
            or path.startswith(("api/", "admin/"))
        ):
            raise HTTPException(404, "Not found")

        file = (root / path).resolve()
        if path and file.is_file() and file.is_relative_to(root):
            return FileResponse(file)

        # Revalidate every time, or a cached page can point at assets from an old build.
        return FileResponse(
            root / "index.html",
            headers={"Cache-Control": "no-cache"},
        )

    if base:
        app.get(base, include_in_schema=False)(
            lambda: RedirectResponse(f"{base}/")
        )

    app.get(f"{base}/{{path:path}}", include_in_schema=False)(page)


# The customer portal answers every remaining path, so it must come last.
serve_app(config.ADMIN_DIST, "/admin")
serve_app(config.CUSTOMER_DIST, "")
