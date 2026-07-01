import json
from fastapi import APIRouter, Depends, HTTPException, Query
import aiosqlite
from app.database import get_db
from app.auth import CurrentUser
from app.schemas import ActivityLogOut, ActivityListResponse
from app.services import activity as activity_service
from app.services.coaster_ops import soft_delete_coaster, restore_coaster
from app.services.brewery_ops import soft_delete_brewery, restore_brewery, normalize

router = APIRouter(prefix="/activity", tags=["activity"])


def _row_to_out(row: aiosqlite.Row) -> ActivityLogOut:
    d = dict(row)
    d["undoable"] = d["undone_at"] is None and d["entity_id"] != 0
    return ActivityLogOut(**d)


@router.get("", response_model=ActivityListResponse)
async def list_activity(
    _: CurrentUser,
    db: aiosqlite.Connection = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
):
    offset = (page - 1) * page_size
    async with db.execute("SELECT COUNT(*) FROM activity_log") as cur:
        total = (await cur.fetchone())[0]
    async with db.execute(
        "SELECT * FROM activity_log ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
        (page_size, offset),
    ) as cur:
        rows = await cur.fetchall()
    return ActivityListResponse(
        items=[_row_to_out(r) for r in rows], total=total, page=page, page_size=page_size,
    )


@router.post("/{log_id}/undo", response_model=ActivityLogOut)
async def undo_activity(log_id: int, _: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    async with db.execute("SELECT * FROM activity_log WHERE id = ?", (log_id,)) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Log entry not found")
    if row["undone_at"] is not None:
        raise HTTPException(status_code=409, detail="Already undone")
    if row["entity_id"] == 0:
        raise HTTPException(status_code=409, detail="This entry cannot be undone")

    entity_type = row["entity_type"]
    action = row["action"]
    entity_id = row["entity_id"]
    before = json.loads(row["before_json"]) if row["before_json"] else {}

    try:
        if action == "update":
            if not before:
                raise HTTPException(status_code=409, detail="Nothing to restore")
            table = "coasters" if entity_type == "coaster" else "breweries"
            fields = dict(before)
            if entity_type == "brewery" and "name" in fields:
                fields["name_normalized"] = normalize(fields["name"])
            set_clause = ", ".join(f"{k} = ?" for k in fields)
            values = list(fields.values()) + [entity_id]
            cur = await db.execute(
                f"UPDATE {table} SET {set_clause}, updated_at = datetime('now') "
                f"WHERE id = ? AND deleted_at IS NULL",
                values,
            )
            if cur.rowcount == 0:
                raise HTTPException(status_code=409, detail="Entity no longer exists")

        elif action == "delete":
            if entity_type == "coaster":
                await restore_coaster(db, entity_id)
            else:
                await restore_brewery(db, entity_id)

        elif action == "create":
            if entity_type == "coaster":
                await soft_delete_coaster(db, entity_id)
                await activity_service.log_action(
                    db, "coaster", entity_id, "delete",
                    summary=f"Bierdeckel #{entity_id} entfernt (Rückgängig von Log #{log_id})",
                )
            else:
                async with db.execute(
                    "SELECT COUNT(*) FROM coasters WHERE brewery_id = ? AND deleted_at IS NULL",
                    (entity_id,),
                ) as c:
                    count = (await c.fetchone())[0]
                if count > 0:
                    raise HTTPException(
                        status_code=409,
                        detail="Brauerei hat noch Bierdeckel, kann nicht rückgängig gemacht werden",
                    )
                await soft_delete_brewery(db, entity_id)
                await activity_service.log_action(
                    db, "brewery", entity_id, "delete",
                    summary=f"Brauerei #{entity_id} entfernt (Rückgängig von Log #{log_id})",
                )
    except ValueError:
        raise HTTPException(status_code=409, detail="Entity no longer exists")

    await db.execute(
        "UPDATE activity_log SET undone_at = datetime('now') WHERE id = ?", (log_id,)
    )
    await db.commit()

    async with db.execute("SELECT * FROM activity_log WHERE id = ?", (log_id,)) as cur:
        updated_row = await cur.fetchone()
    return _row_to_out(updated_row)
