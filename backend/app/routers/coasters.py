from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
import aiosqlite
from pathlib import Path
from app.database import get_db
from app.auth import CurrentUser
from app.schemas import CoasterUpdate, CoasterOut, CoasterListResponse
from app.config import settings

router = APIRouter(prefix="/coasters", tags=["coasters"])


def _row_to_coaster(row: aiosqlite.Row) -> CoasterOut:
    return CoasterOut(**dict(row))


@router.get("", response_model=CoasterListResponse)
async def list_coasters(
    _: CurrentUser,
    db: aiosqlite.Connection = Depends(get_db),
    brewery_id: int = Query(default=None),
    shape: str = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
):
    offset = (page - 1) * page_size
    conditions = []
    params = []
    if brewery_id is not None:
        conditions.append("c.brewery_id = ?")
        params.append(brewery_id)
    if shape:
        conditions.append("c.shape = ?")
        params.append(shape)

    where = ("WHERE " + " AND ".join(conditions)) if conditions else ""

    async with db.execute(
        f"""SELECT COUNT(*) FROM coasters c {where}""", params
    ) as cur:
        total = (await cur.fetchone())[0]

    async with db.execute(
        f"""SELECT c.*, b.name as brewery_name
            FROM coasters c
            LEFT JOIN breweries b ON b.id = c.brewery_id
            {where}
            ORDER BY c.created_at DESC
            LIMIT ? OFFSET ?""",
        params + [page_size, offset],
    ) as cur:
        rows = await cur.fetchall()

    return CoasterListResponse(
        items=[_row_to_coaster(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{coaster_id}", response_model=CoasterOut)
async def get_coaster(coaster_id: int, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    async with db.execute(
        """SELECT c.*, b.name as brewery_name
           FROM coasters c
           LEFT JOIN breweries b ON b.id = c.brewery_id
           WHERE c.id = ?""",
        (coaster_id,),
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Coaster not found")
    return _row_to_coaster(row)


@router.patch("/{coaster_id}", response_model=CoasterOut)
async def update_coaster(
    coaster_id: int, body: CoasterUpdate, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)
):
    fields = body.model_dump(exclude_none=True)
    if not fields:
        return await get_coaster(coaster_id, _, db)
    set_clause = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [coaster_id]
    await db.execute(
        f"UPDATE coasters SET {set_clause}, updated_at = datetime('now') WHERE id = ?", values
    )
    await db.commit()
    return await get_coaster(coaster_id, _, db)


@router.delete("/{coaster_id}", status_code=204)
async def delete_coaster(coaster_id: int, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    async with db.execute("SELECT front_image, back_image FROM coasters WHERE id = ?", (coaster_id,)) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Coaster not found")
    # Delete image files
    for img_path in [row["front_image"], row["back_image"]]:
        if img_path:
            p = settings.image_dir / img_path
            if p.exists():
                p.unlink()
    await db.execute("DELETE FROM coasters WHERE id = ?", (coaster_id,))
    await db.commit()


@router.get("/image/{image_path:path}")
async def serve_image(image_path: str, _: CurrentUser):
    full_path = settings.image_dir / image_path
    if not full_path.exists():
        raise HTTPException(status_code=404, detail="Image not found")
    return FileResponse(full_path)
