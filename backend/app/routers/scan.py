from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from typing import Optional
import uuid
from pathlib import Path
import aiosqlite

from app.database import get_db
from app.auth import CurrentUser
from app.schemas import ScanResult, ScanConfirm, CoasterOut
from app.services import recognition, activity
from app.services.embeddings import embedding_to_blob, embedding_index
from app.services.image_utils import strip_exif
from app.services.brewery_ops import get_or_create_brewery
from app.config import settings

router = APIRouter(prefix="/scan", tags=["scan"])


@router.post("/analyze", response_model=ScanResult)
async def analyze(
    _: CurrentUser,
    db: aiosqlite.Connection = Depends(get_db),
    front: UploadFile = File(...),
    back: Optional[UploadFile] = File(default=None),
):
    front_bytes = await front.read()
    back_bytes = await back.read() if back else None

    if len(front_bytes) == 0:
        raise HTTPException(status_code=400, detail="Front image required")

    return await recognition.analyze(front_bytes, back_bytes, db)


@router.post("/confirm", response_model=CoasterOut)
async def confirm(
    body: ScanConfirm,
    _: CurrentUser,
    db: aiosqlite.Connection = Depends(get_db),
):
    cached = recognition.pop_scan_cache(body.scan_token)
    if not cached:
        raise HTTPException(status_code=404, detail="Scan token expired or not found")

    if body.action == "mark_duplicate":
        coaster_id = cached.result.duplicate_coaster_id
        if not coaster_id:
            raise HTTPException(status_code=400, detail="No duplicate coaster in scan result")
        return await _fetch_coaster(coaster_id, db)

    # Resolve brewery
    brewery_id: int
    if body.action == "add_to_brewery":
        if not body.brewery_id:
            raise HTTPException(status_code=400, detail="brewery_id required for add_to_brewery")
        brewery_id = body.brewery_id
    else:  # create_brewery
        name = (body.brewery_name or cached.result.detected.brewery_name or "Unknown").strip()
        brewery_id, brewery_created = await get_or_create_brewery(db, name)
        if brewery_created:
            await activity.log_action(
                db, "brewery", brewery_id, "create",
                summary=f"Neue Brauerei „{name}“ beim Scannen angelegt",
                after={"name": name},
            )

    # Apply overrides
    overrides = body.overrides or {}
    if hasattr(overrides, "model_dump"):
        overrides = overrides.model_dump(exclude_none=True)

    shape = overrides.get("shape") or cached.result.detected.shape
    country = overrides.get("country") or cached.result.detected.country
    description = overrides.get("description") or cached.result.detected.description
    notes = overrides.get("notes")

    # Save images
    settings.image_dir.mkdir(parents=True, exist_ok=True)
    front_filename = _save_image(cached.front_bytes)
    back_filename = _save_image(cached.back_bytes) if cached.back_bytes else None

    # Insert coaster
    async with db.execute(
        """INSERT INTO coasters (brewery_id, shape, country, description, front_image, back_image, notes, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'scan') RETURNING id""",
        (brewery_id, shape, country, description, front_filename, back_filename, notes),
    ) as cur:
        coaster_id = (await cur.fetchone())[0]

    # Store embeddings
    await db.execute(
        "INSERT INTO coaster_embeddings (coaster_id, side, embedding) VALUES (?, 'front', ?)",
        (coaster_id, embedding_to_blob(cached.front_vec)),
    )
    if cached.back_vec is not None:
        await db.execute(
            "INSERT INTO coaster_embeddings (coaster_id, side, embedding) VALUES (?, 'back', ?)",
            (coaster_id, embedding_to_blob(cached.back_vec)),
        )

    async with db.execute("SELECT name FROM breweries WHERE id = ?", (brewery_id,)) as cur:
        brewery_row = await cur.fetchone()
    await activity.log_action(
        db, "coaster", coaster_id, "create",
        summary=f"Bierdeckel #{coaster_id} zu „{brewery_row['name'] if brewery_row else brewery_id}“ hinzugefügt",
        after={"brewery_id": brewery_id, "shape": shape},
    )

    await db.commit()

    # Update in-memory index
    embedding_index.add(coaster_id, "front", cached.front_vec)
    if cached.back_vec is not None:
        embedding_index.add(coaster_id, "back", cached.back_vec)

    return await _fetch_coaster(coaster_id, db)


def _save_image(data: bytes) -> str:
    filename = f"{uuid.uuid4().hex}.jpg"
    path = settings.image_dir / filename
    path.write_bytes(strip_exif(data))
    return filename


async def _fetch_coaster(coaster_id: int, db: aiosqlite.Connection) -> CoasterOut:
    from app.schemas import CoasterOut
    async with db.execute(
        """SELECT c.*, b.name as brewery_name
           FROM coasters c LEFT JOIN breweries b ON b.id = c.brewery_id
           WHERE c.id = ?""",
        (coaster_id,),
    ) as cur:
        row = await cur.fetchone()
    return CoasterOut(**dict(row))
