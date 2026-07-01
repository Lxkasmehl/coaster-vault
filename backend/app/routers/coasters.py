from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
import aiosqlite
from app.database import get_db
from app.auth import CurrentUser
from app.schemas import CoasterUpdate, CoasterOut, CoasterListResponse
from app.config import settings
from app.services import activity
from app.services.coaster_ops import soft_delete_coaster

router = APIRouter(prefix="/coasters", tags=["coasters"])

_UPDATABLE_FIELDS = ("brewery_id", "shape", "country", "description", "notes")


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
    conditions = ["c.deleted_at IS NULL"]
    params = []
    if brewery_id is not None:
        conditions.append("c.brewery_id = ?")
        params.append(brewery_id)
    if shape:
        conditions.append("c.shape = ?")
        params.append(shape)

    where = "WHERE " + " AND ".join(conditions)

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
           WHERE c.id = ? AND c.deleted_at IS NULL""",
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

    async with db.execute(
        f"SELECT {', '.join(_UPDATABLE_FIELDS)}, brewery_id FROM coasters WHERE id = ? AND deleted_at IS NULL",
        (coaster_id,),
    ) as cur:
        before_row = await cur.fetchone()
    if not before_row:
        raise HTTPException(status_code=404, detail="Coaster not found")
    before = {k: before_row[k] for k in fields}

    set_clause = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [coaster_id]
    await db.execute(
        f"UPDATE coasters SET {set_clause}, updated_at = datetime('now') WHERE id = ?", values
    )
    await activity.log_action(
        db, "coaster", coaster_id, "update",
        summary=f"Bierdeckel #{coaster_id} bearbeitet ({', '.join(fields)})",
        before=before, after=fields,
    )
    await db.commit()
    return await get_coaster(coaster_id, _, db)


@router.delete("/{coaster_id}", status_code=204)
async def delete_coaster(coaster_id: int, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    async with db.execute(
        """SELECT b.name as brewery_name FROM coasters c
           LEFT JOIN breweries b ON b.id = c.brewery_id
           WHERE c.id = ? AND c.deleted_at IS NULL""",
        (coaster_id,),
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Coaster not found")

    try:
        snapshot = await soft_delete_coaster(db, coaster_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Coaster not found")

    await activity.log_action(
        db, "coaster", coaster_id, "delete",
        summary=f"Bierdeckel #{coaster_id} ({row['brewery_name'] or 'ohne Brauerei'}) gelöscht",
        before=snapshot,
    )
    await db.commit()


@router.get("/image/{image_path:path}")
async def serve_image(image_path: str, _: CurrentUser):
    full_path = settings.image_dir / image_path
    if not full_path.exists():
        raise HTTPException(status_code=404, detail="Image not found")
    return FileResponse(full_path)
