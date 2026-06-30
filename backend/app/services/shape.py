"""CLIP zero-shot shape classification."""
import numpy as np
from app.services.embeddings import encode_text, encode_image
from PIL import Image

SHAPE_LABELS = [
    "a square beer coaster",
    "a round beer coaster",
    "an irregularly shaped beer coaster",
    "an oval beer coaster",
]
SHAPE_CODES = ["E", "R", "X", "O"]

_text_vecs: np.ndarray | None = None


def _get_text_vecs() -> np.ndarray:
    global _text_vecs
    if _text_vecs is None:
        _text_vecs = encode_text(SHAPE_LABELS)
    return _text_vecs


def classify_shape(img: Image.Image) -> str:
    img_vec = encode_image(img)
    text_vecs = _get_text_vecs()
    scores = text_vecs @ img_vec
    best_idx = int(np.argmax(scores))
    return SHAPE_CODES[best_idx]
