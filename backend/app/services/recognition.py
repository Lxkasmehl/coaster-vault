"""Main ML pipeline: embed → similarity → OCR → brewery match → shape → cache."""
import uuid
import time
from dataclasses import dataclass, field
from typing import Optional
import numpy as np
from rapidfuzz import fuzz
import aiosqlite

from app.config import settings
from app.services import embeddings as emb_service
from app.services.image_utils import preprocess_for_clip, strip_exif
from app.services.ocr import extract_text, extract_brewery_name, extract_country
from app.services.shape import classify_shape
from app.schemas import ScanResult, DetectedFields, MatchedBrewery

# Short-lived cache: scan_token → ScanCache
_scan_cache: dict[str, "_ScanCache"] = {}
CACHE_TTL = 600  # 10 minutes


@dataclass
class _ScanCache:
    result: ScanResult
    front_bytes: bytes
    back_bytes: Optional[bytes]
    front_vec: np.ndarray
    back_vec: Optional[np.ndarray]
    expires_at: float = field(default_factory=lambda: time.time() + CACHE_TTL)


def _evict_expired():
    now = time.time()
    expired = [k for k, v in _scan_cache.items() if v.expires_at < now]
    for k in expired:
        del _scan_cache[k]


def pop_scan_cache(token: str) -> Optional[_ScanCache]:
    _evict_expired()
    return _scan_cache.pop(token, None)


async def analyze(
    front_bytes: bytes,
    back_bytes: Optional[bytes],
    db: aiosqlite.Connection,
) -> ScanResult:
    _evict_expired()

    # Step 1: Preprocess
    front_img = preprocess_for_clip(front_bytes)
    back_img = preprocess_for_clip(back_bytes) if back_bytes else None

    # Step 2: Embed
    front_vec = emb_service.encode_image(front_img)
    back_vec = emb_service.encode_image(back_img) if back_img else None

    combined_vec = front_vec if back_vec is None else (front_vec + back_vec) / 2.0
    combined_vec = combined_vec / np.linalg.norm(combined_vec)

    # Step 3: Nearest-neighbor search
    top_results = emb_service.embedding_index.search(combined_vec, top_k=1)
    confidence = top_results[0][0] if top_results else 0.0
    duplicate_coaster_id = None

    if top_results and confidence >= settings.duplicate_threshold:
        coaster_id = top_results[0][1]
        token = _make_token()
        result = ScanResult(
            status="duplicate",
            confidence=round(float(confidence), 4),
            duplicate_coaster_id=coaster_id,
            matched_brewery=await _get_brewery_for_coaster(coaster_id, db),
            detected=DetectedFields(),
            scan_token=token,
        )
        _scan_cache[token] = _ScanCache(result, front_bytes, back_bytes, front_vec, back_vec)
        return result

    # Step 4: OCR (only if not duplicate)
    from PIL import Image
    import io as _io
    front_pil = Image.open(_io.BytesIO(front_bytes)).convert("RGB")
    raw_text = extract_text(front_pil)
    brewery_name = extract_brewery_name(raw_text)

    # Step 5: Brewery matching
    matched_brewery = None
    status = "new_brewery"
    if brewery_name:
        matched_brewery = await _fuzzy_match_brewery(brewery_name, db)
        if matched_brewery:
            status = "existing_brewery"

    # Step 6: Shape classification
    shape = classify_shape(front_img)

    # Step 7: Country detection
    country = extract_country(raw_text)

    detected = DetectedFields(
        brewery_name=brewery_name,
        shape=shape,
        country=country,
    )

    token = _make_token()
    result = ScanResult(
        status=status,
        confidence=round(float(confidence), 4),
        duplicate_coaster_id=None,
        matched_brewery=matched_brewery,
        detected=detected,
        scan_token=token,
    )
    _scan_cache[token] = _ScanCache(result, front_bytes, back_bytes, front_vec, back_vec)
    return result


async def _get_brewery_for_coaster(coaster_id: int, db: aiosqlite.Connection) -> Optional[MatchedBrewery]:
    async with db.execute(
        "SELECT b.id, b.name FROM coasters c JOIN breweries b ON b.id = c.brewery_id WHERE c.id = ?",
        (coaster_id,),
    ) as cur:
        row = await cur.fetchone()
    if row:
        return MatchedBrewery(id=row[0], name=row[1])
    return None


async def _fuzzy_match_brewery(brewery_name: str, db: aiosqlite.Connection) -> Optional[MatchedBrewery]:
    normalized = brewery_name.strip().lower()
    async with db.execute("SELECT id, name, name_normalized FROM breweries") as cur:
        rows = await cur.fetchall()

    best_score = 0.0
    best_row = None
    for row in rows:
        score = fuzz.token_set_ratio(normalized, row["name_normalized"]) / 100.0
        if score > best_score:
            best_score = score
            best_row = row

    if best_row and best_score >= settings.brewery_match_threshold:
        return MatchedBrewery(id=best_row["id"], name=best_row["name"])
    return None


def _make_token() -> str:
    return uuid.uuid4().hex
