"""Coaster mutation helpers shared by the coasters router and the activity/undo router."""
import shutil
from pathlib import Path
import aiosqlite
from app.config import settings
from app.services.embeddings import embedding_index, blob_to_embedding

TRASH_DIRNAME = ".trash"


def trash_dir(coaster_id: int) -> Path:
    return settings.image_dir / TRASH_DIRNAME / str(coaster_id)


def trash_path(coaster_id: int, filename: str) -> Path:
    return trash_dir(coaster_id) / filename


async def soft_delete_coaster(db: aiosqlite.Connection, coaster_id: int) -> dict:
    """Marks a coaster deleted, moves its images into the trash dir, and removes it
    from the in-memory embedding index. Returns a snapshot dict for the activity log."""
    async with db.execute(
        "SELECT brewery_id, shape, front_image, back_image FROM coasters WHERE id = ? AND deleted_at IS NULL",
        (coaster_id,),
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise ValueError(f"Coaster {coaster_id} not found or already deleted")

    for filename in (row["front_image"], row["back_image"]):
        if not filename:
            continue
        src = settings.image_dir / filename
        if src.exists():
            dest = trash_path(coaster_id, filename)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(dest))

    await db.execute("UPDATE coasters SET deleted_at = datetime('now') WHERE id = ?", (coaster_id,))
    embedding_index.remove(coaster_id)

    return {"brewery_id": row["brewery_id"], "shape": row["shape"]}


async def restore_coaster(db: aiosqlite.Connection, coaster_id: int) -> None:
    """Reverses soft_delete_coaster: clears deleted_at, moves images back, reloads embeddings."""
    async with db.execute(
        "SELECT front_image, back_image FROM coasters WHERE id = ? AND deleted_at IS NOT NULL",
        (coaster_id,),
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise ValueError(f"Coaster {coaster_id} not found or not deleted")

    for filename in (row["front_image"], row["back_image"]):
        if not filename:
            continue
        src = trash_path(coaster_id, filename)
        if src.exists():
            dest = settings.image_dir / filename
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(dest))

    await db.execute("UPDATE coasters SET deleted_at = NULL WHERE id = ?", (coaster_id,))

    async with db.execute(
        "SELECT side, embedding FROM coaster_embeddings WHERE coaster_id = ?", (coaster_id,)
    ) as cur:
        emb_rows = await cur.fetchall()
    for emb_row in emb_rows:
        embedding_index.add(coaster_id, emb_row["side"], blob_to_embedding(emb_row["embedding"]))
