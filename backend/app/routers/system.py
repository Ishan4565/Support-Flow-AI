
import json

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app import config
from backend.app.services import analytics, demo, search, vision
from backend.app.services.auth import admin_dependency
from database.session import get_db
from ml.predictor import get_classifier
from retrieval import embedder

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "classifier": get_classifier().version,
        "embedding_model": embedder.MODEL_NAME,
        "embedding_loaded": embedder.is_loaded(),
        "indexed_tickets": len(search.tickets_index),
        "indexed_passages": len(search.kb_index),
        "llm": config.LLM_MODEL if config.llm_enabled() else None,
        "vision": config.VISION_MODEL if vision.why_unavailable() is None else None,
        "has_demo_data": demo.has_demo(db),
    }


@router.get("/analytics", dependencies=[Depends(admin_dependency)])
def get_analytics(
    days: int = Query(30, ge=7, le=365),
    db: Session = Depends(get_db),
):
    return analytics.build(db, days)


@router.get("/model", dependencies=[Depends(admin_dependency)])
def model_report():
    if not config.METRICS_PATH.exists():
        raise HTTPException(
            404, "No evaluation report. Run: python -m ml.train"
        )
    return json.loads(config.METRICS_PATH.read_text(encoding="utf-8"))


@router.post(
    "/demo",
    status_code=201,
    dependencies=[Depends(admin_dependency)],
)
def load_demo(db: Session = Depends(get_db)):
    demo.load_demo(db)
    return {"loaded": True}


@router.delete(
    "/demo",
    dependencies=[Depends(admin_dependency)],
)
def clear_demo(db: Session = Depends(get_db)):
    demo.clear_demo(db)
    return {"cleared": True}
