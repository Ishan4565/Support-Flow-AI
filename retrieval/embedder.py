"""Sentence-embedding model, loaded once on first use."""
import os
import threading

import numpy as np

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
DIM = 384
_model = None
_lock = threading.Lock()


class RetrievalUnavailable(RuntimeError):
    """The embedding model could not be loaded (typically: first run without internet)."""


def _load():
    from sentence_transformers import SentenceTransformer
    try:  # Cached copy first: no network round-trips on normal starts.
        return SentenceTransformer(MODEL_NAME, device="cpu", local_files_only=True)
    except Exception:
        return SentenceTransformer(MODEL_NAME, device="cpu")


def embed(texts: list[str]) -> np.ndarray:
    """Return L2-normalised float32 vectors, so inner product equals cosine similarity."""
    global _model
    if os.getenv("SUPPORTFLOW_DISABLE_EMBEDDINGS") == "1":
        raise RetrievalUnavailable("Embeddings are disabled by configuration")
    with _lock:
        if _model is None:
            try:
                _model = _load()
            except Exception as exc:
                raise RetrievalUnavailable(f"Could not load {MODEL_NAME}") from exc
        return _model.encode(texts, normalize_embeddings=True, convert_to_numpy=True,
                             show_progress_bar=False).astype(np.float32)


def warm_up() -> None:
    """Load the model in the background so the first request does not wait for it."""
    def run():
        try:
            embed(["warm up"])
        except RetrievalUnavailable:
            pass  # Reported to the user when a search is attempted.
    threading.Thread(target=run, daemon=True).start()


def is_loaded() -> bool:
    return _model is not None
