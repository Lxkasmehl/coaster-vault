from fastapi import APIRouter, Depends, HTTPException, Query
import aiosqlite
from app.database import get_db
from app.auth import CurrentUser
from app.schemas import BreweryCreate, BreweryUpdate, BreweryOut, BreweryListResponse
from app.services import activity
from app.services.brewery_ops import get_or_create_brewery, soft_delete_brewery

router = APIRouter(prefix="/breweries", tags=["breweries"])

_UPDATABLE_FIELDS = ("name", "country", "description")


def _normalize(name: str) -> str:
    return name.strip().lower()


def _row_to_brewery(row: aiosqlite.Row) -> BreweryOut:
    d = dict(row)
    # View may not have all fields; fill defaults
    d.setdefault("scanned_count", 0)
    d.setdefault("effective_count", d.get("legacy_count", 0))
    d.setdefault("updated_at", d.get("created_at"))
    return BreweryOut(**d)


@router.get("", response_model=BreweryListResponse)
async def list_breweries(
    _: CurrentUser,
    db: aiosqlite.Connection = Depends(get_db),
    q: str = Query(default="", description="Search by name"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
):
    offset = (page - 1) * page_size
    search = f"%{q}%"

    async with db.execute(
        "SELECT COUNT(*) FROM brewery_coaster_counts WHERE name LIKE ?", (search,)
    ) as cur:
        total = (await cur.fetchone())[0]

    async with db.execute(
        """SELECT * FROM brewery_coaster_counts
           WHERE name LIKE ?
           ORDER BY effective_count DESC, name ASC
           LIMIT ? OFFSET ?""",
        (search, page_size, offset),
    ) as cur:
        rows = await cur.fetchall()

    return BreweryListResponse(
        items=[_row_to_brewery(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{brewery_id}", response_model=BreweryOut)
async def get_brewery(brewery_id: int, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    async with db.execute(
        "SELECT * FROM brewery_coaster_counts WHERE id = ?", (brewery_id,)
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Brewery not found")
    return _row_to_brewery(row)


@router.post("", response_model=BreweryOut, status_code=201)
async def create_brewery(body: BreweryCreate, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    normalized = _normalize(body.name)
    async with db.execute(
        "SELECT id FROM breweries WHERE name_normalized = ? AND deleted_at IS NULL", (normalized,)
    ) as cur:
        existing = await cur.fetchone()
    if existing:
        raise HTTPException(status_code=409, detail="Brewery already exists")

    new_id, _created = await get_or_create_brewery(
        db, body.name, body.country, body.description, body.legacy_count
    )
    await activity.log_action(
        db, "brewery", new_id, "create",
        summary=f"Neue Brauerei „{body.name}“ angelegt",
        after=body.model_dump(),
    )
    await db.commit()
    return await get_brewery(new_id, _, db)


@router.patch("/{brewery_id}", response_model=BreweryOut)
async def update_brewery(
    brewery_id: int, body: BreweryUpdate, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)
):
    fields = body.model_dump(exclude_none=True)
    if not fields:
        return await get_brewery(brewery_id, _, db)

    async with db.execute(
        f"SELECT {', '.join(_UPDATABLE_FIELDS)} FROM breweries WHERE id = ? AND deleted_at IS NULL",
        (brewery_id,),
    ) as cur:
        before_row = await cur.fetchone()
    if not before_row:
        raise HTTPException(status_code=404, detail="Brewery not found")
    before = {k: before_row[k] for k in fields}

    if "name" in fields:
        fields["name_normalized"] = _normalize(fields["name"])

    set_clause = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [brewery_id]
    await db.execute(
        f"UPDATE breweries SET {set_clause}, updated_at = datetime('now') WHERE id = ?", values
    )
    await activity.log_action(
        db, "brewery", brewery_id, "update",
        summary=f"Brauerei #{brewery_id} bearbeitet ({', '.join(before)})",
        before=before, after={k: fields[k] for k in before},
    )
    await db.commit()
    return await get_brewery(brewery_id, _, db)


@router.delete("/{brewery_id}", status_code=204)
async def delete_brewery(brewery_id: int, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    async with db.execute(
        "SELECT name FROM breweries WHERE id = ? AND deleted_at IS NULL", (brewery_id,)
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Brewery not found")

    async with db.execute(
        "SELECT COUNT(*) FROM coasters WHERE brewery_id = ? AND deleted_at IS NULL", (brewery_id,)
    ) as cur:
        count = (await cur.fetchone())[0]
    if count > 0:
        raise HTTPException(status_code=409, detail="Cannot delete brewery with coasters")

    await soft_delete_brewery(db, brewery_id)
    await activity.log_action(
        db, "brewery", brewery_id, "delete",
        summary=f"Brauerei „{row['name']}“ gelöscht",
        before={"name": row["name"]},
    )
    await db.commit()
