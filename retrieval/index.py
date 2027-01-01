"""Exact cosine search over FAISS. Vectors live in SQLite; this is a rebuildable cache."""
import threading

import faiss
import numpy as np

from retrieval.embedder import DIM


class VectorIndex:
    def __init__(self):
        self._lock = threading.Lock()
        self._index = faiss.IndexIDMap2(faiss.IndexFlatIP(DIM))

    def __len__(self) -> int:
        return self._index.ntotal

    def rebuild(self, items: list[tuple[int, bytes]]) -> None:
        index = faiss.IndexIDMap2(faiss.IndexFlatIP(DIM))
        if items:
            vectors = np.stack([np.frombuffer(blob, dtype=np.float32) for _, blob in items])
            index.add_with_ids(vectors, np.array([i for i, _ in items], dtype=np.int64))
        with self._lock:
            self._index = index

    def upsert(self, ids: list[int], vectors: np.ndarray) -> None:
        keys = np.array(ids, dtype=np.int64)
        with self._lock:
            self._index.remove_ids(keys)
            self._index.add_with_ids(vectors, keys)

    def remove(self, ids: list[int]) -> None:
        if ids:
            with self._lock:
                self._index.remove_ids(np.array(ids, dtype=np.int64))

    def search(self, vector: np.ndarray, k: int) -> list[tuple[int, float]]:
        with self._lock:
            k = min(k, self._index.ntotal)
            if k <= 0:
                return []
            scores, ids = self._index.search(vector.reshape(1, -1), k)
        return [(int(i), float(s)) for i, s in zip(ids[0], scores[0]) if i != -1]
