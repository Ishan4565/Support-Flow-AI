import numpy as np

from retrieval.chunking import chunk_text
from retrieval.embedder import DIM, embed
from retrieval.index import VectorIndex


def test_chunking_keeps_topics_apart_and_loses_nothing():
    text = "First topic. " + "word " * 200 + "end.\n\nSecond topic here."
    chunks = chunk_text(text, max_words=50)
    assert chunks[-1] == "Second topic here."
    assert all(len(c.split()) <= 50 for c in chunks)
    assert " ".join(chunks).split() == text.split()


def test_index_upsert_search_remove():
    vectors = np.eye(3, DIM, dtype=np.float32)
    index = VectorIndex()
    assert index.search(vectors[0], 5) == []
    index.upsert([10, 20, 30], vectors)
    index.upsert([10], vectors[:1])  # replaces, never duplicates
    assert len(index) == 3
    assert index.search(vectors[1], 1) == [(20, 1.0)]
    index.remove([20])
    assert 20 not in [i for i, _ in index.search(vectors[1], 5)]


def test_embeddings_capture_meaning():
    a, b, c = embed(["I forgot my password", "cannot remember my login credentials", "The parcel is damaged"])
    assert a @ b > a @ c
    assert np.isclose(np.linalg.norm(a), 1, atol=1e-5)
