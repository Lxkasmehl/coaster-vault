"""CLIP-based image embedding and nearest-neighbor search."""
import numpy as np
import torch
import open_clip
from PIL import Image
from app.config import settings

_model = None
_preprocess = None
_tokenizer = None


def get_model():
    global _model, _preprocess, _tokenizer
    if _model is None:
        _model, _, _preprocess = open_clip.create_model_and_transforms(
            settings.clip_model, pretrained=settings.clip_pretrained
        )
        _tokenizer = open_clip.get_tokenizer(settings.clip_model)
        _model.eval()
    return _model, _preprocess, _tokenizer


def encode_image(img: Image.Image) -> np.ndarray:
    model, preprocess, _ = get_model()
    tensor = preprocess(img).unsqueeze(0)
    with torch.no_grad():
        features = model.encode_image(tensor)
        features = features / features.norm(dim=-1, keepdim=True)
    return features[0].numpy().astype(np.float32)


def encode_text(texts: list[str]) -> np.ndarray:
    model, _, tokenizer = get_model()
    tokens = tokenizer(texts)
    with torch.no_grad():
        features = model.encode_text(tokens)
        features = features / features.norm(dim=-1, keepdim=True)
    return features.numpy().astype(np.float32)


def embedding_to_blob(vec: np.ndarray) -> bytes:
    return vec.astype(np.float32).tobytes()


def blob_to_embedding(blob: bytes) -> np.ndarray:
    return np.frombuffer(blob, dtype=np.float32)


class EmbeddingIndex:
    """In-memory cosine similarity index loaded at startup."""

    def __init__(self):
        self.matrix: np.ndarray = np.empty((0, 512), dtype=np.float32)
        self.ids: list[tuple[int, str]] = []  # (coaster_id, side)

    def load(self, rows: list[tuple[int, str, bytes]]):
        """rows: list of (coaster_id, side, embedding_blob)"""
        self.ids = [(r[0], r[1]) for r in rows]
        if rows:
            self.matrix = np.stack([blob_to_embedding(r[2]) for r in rows])
        else:
            self.matrix = np.empty((0, 512), dtype=np.float32)

    def add(self, coaster_id: int, side: str, vec: np.ndarray):
        self.ids.append((coaster_id, side))
        self.matrix = np.vstack([self.matrix, vec[np.newaxis, :]]) if len(self.ids) > 1 else vec[np.newaxis, :]

    def remove(self, coaster_id: int):
        keep = [i for i, (cid, _) in enumerate(self.ids) if cid != coaster_id]
        self.ids = [self.ids[i] for i in keep]
        self.matrix = self.matrix[keep] if keep else np.empty((0, 512), dtype=np.float32)

    def search(self, query_vec: np.ndarray, top_k: int = 1) -> list[tuple[float, int, str]]:
        """Returns list of (score, coaster_id, side) sorted by score desc."""
        if self.matrix.shape[0] == 0:
            return []
        scores = self.matrix @ query_vec
        top_indices = np.argsort(scores)[::-1][:top_k]
        return [(float(scores[i]), self.ids[i][0], self.ids[i][1]) for i in top_indices]


embedding_index = EmbeddingIndex()
