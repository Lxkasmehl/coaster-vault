"""Main ML pipeline: embed → per-side similarity → OCR fallback → shape → cache."""
import uuid
import time
from dataclasses import dataclass, field
from typing import Optional
import numpy as np
from rapidfuzz import fuzz
import aiosqlite

from app.config import settings
from app.services import embeddings as emb_service
from app.services.image_utils import preprocess_for_clip
from app.services.ocr import extract_text, extract_brewery_name, extract_country
from app.services.shape import classify_shape
from app.schemas import ScanResult, DetectedFields, MatchedBrewery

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


def _make_token() -> str:
    return uuid.uuid4().hex


def _cache_and_return(result: ScanResult, front_bytes: bytes, back_bytes: Optional[bytes],
                      front_vec: np.ndarray, back_vec: Optional[np.ndarray]) -> ScanResult:
    _scan_cache[result.scan_token] = _ScanCache(result, front_bytes, back_bytes, front_vec, back_vec)
    return result


async def analyze(
    front_bytes: bytes,
    back_bytes: Optional[bytes],
    db: aiosqlite.Connection,
) -> ScanResult:
    _evict_expired()

    # Step 1: Preprocess + embed both sides
    front_img = preprocess_for_clip(front_bytes)
    back_img = preprocess_for_clip(back_bytes) if back_bytes else None
    front_vec = emb_service.encode_image(front_img)
    back_vec = emb_service.encode_image(back_img) if back_img else None

    # Step 2: Nearest-neighbor search for each side independently
    # The index contains per-side embeddings (front/back stored separately).
    # Searching each side against the full index catches cross-orientation matches
    # (e.g. what one user called "front" another user may have stored as "back").
    front_hits = emb_service.embedding_index.search(front_vec, top_k=1)
    back_hits = (
        emb_service.embedding_index.search(back_vec, top_k=1)
        if back_vec is not None
        else []
    )

    front_score = front_hits[0][0] if front_hits else 0.0
    front_cid = front_hits[0][1] if front_hits else None
    back_score = back_hits[0][0] if back_hits else 0.0
    back_cid = back_hits[0][1] if back_hits else None

    # Step 3: Shape classification (CLIP zero-shot, fast — always run)
    shape = classify_shape(front_img)

    # Step 4: Determine match status
    #
    # DUPLICATE: both scanned sides strongly match the SAME stored coaster.
    # EXISTING_BREWERY: at least one side exceeds the partial threshold —
    #   same brewery, but the other side differs (new coaster design) or
    #   the user didn't scan the back.
    # Otherwise: fall through to OCR.

    if back_vec is not None:
        # Both sides available
        both_same_coaster = (
            front_cid is not None
            and back_cid is not None
            and front_cid == back_cid
        )
        if (
            both_same_coaster
            and front_score >= settings.duplicate_threshold
            and back_score >= settings.duplicate_threshold
        ):
            # Confident duplicate — both sides match the same stored coaster
            confidence = (front_score + back_score) / 2
            brewery = await _get_brewery_for_coaster(front_cid, db)
            return _cache_and_return(
                ScanResult(
                    status="duplicate",
                    confidence=round(float(confidence), 4),
                    duplicate_coaster_id=front_cid,
                    matched_brewery=brewery,
                    detected=DetectedFields(shape=shape),
                    scan_token=_make_token(),
                    match_source="clip_full",
                ),
                front_bytes, back_bytes, front_vec, back_vec,
            )

        best_score = max(front_score, back_score)
        if best_score >= settings.partial_threshold:
            # One side matched well enough → same brewery, likely different design
            best_cid = front_cid if front_score >= back_score else back_cid
            brewery = await _get_brewery_for_coaster(best_cid, db)
            return _cache_and_return(
                ScanResult(
                    status="existing_brewery",
                    confidence=round(float(best_score), 4),
                    matched_brewery=brewery,
                    detected=DetectedFields(shape=shape),
                    scan_token=_make_token(),
                    match_source="clip_partial",
                ),
                front_bytes, back_bytes, front_vec, back_vec,
            )
    else:
        # Only front scanned
        if front_cid is not None and front_score >= settings.duplicate_threshold:
            brewery = await _get_brewery_for_coaster(front_cid, db)
            return _cache_and_return(
                ScanResult(
                    status="duplicate",
                    confidence=round(float(front_score), 4),
                    duplicate_coaster_id=front_cid,
                    matched_brewery=brewery,
                    detected=DetectedFields(shape=shape),
                    scan_token=_make_token(),
                    match_source="clip_full",
                ),
                front_bytes, back_bytes, front_vec, back_vec,
            )
        if front_cid is not None and front_score >= settings.partial_threshold:
            brewery = await _get_brewery_for_coaster(front_cid, db)
            return _cache_and_return(
                ScanResult(
                    status="existing_brewery",
                    confidence=round(float(front_score), 4),
                    matched_brewery=brewery,
                    detected=DetectedFields(shape=shape),
                    scan_token=_make_token(),
                    match_source="clip_partial",
                ),
                front_bytes, back_bytes, front_vec, back_vec,
            )

    # Step 5: No CLIP match → OCR fallback
    from PIL import Image
    import io as _io
    front_pil = Image.open(_io.BytesIO(front_bytes)).convert("RGB")
    raw_text = extract_text(front_pil)
    brewery_name = extract_brewery_name(raw_text)
    country = extract_country(raw_text)

    ocr_brewery = None
    status = "new_brewery"
    match_source = "none"
    if brewery_name:
        ocr_brewery = await _fuzzy_match_brewery(brewery_name, db)
        if ocr_brewery:
            status = "existing_brewery"
            match_source = "ocr"

    return _cache_and_return(
        ScanResult(
            status=status,
            confidence=round(float(max(front_score, back_score)), 4),
            matched_brewery=ocr_brewery,
            detected=DetectedFields(brewery_name=brewery_name, shape=shape, country=country),
            scan_token=_make_token(),
            match_source=match_source,
        ),
        front_bytes, back_bytes, front_vec, back_vec,
    )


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
