from fastapi import APIRouter, Depends
import aiosqlite
from app.database import get_db
from app.auth import CurrentUser
from app.config import settings
from app.schemas import BackupStatus
from app.services import scheduler as scheduler_service

router = APIRouter(prefix="/backup", tags=["backup"])


async def _build_status(db: aiosqlite.Connection) -> BackupStatus:
    async with db.execute(
        "SELECT run_at, status, detail FROM backup_log ORDER BY run_at DESC, id DESC LIMIT 1"
    ) as cur:
        row = await cur.fetchone()
    job = scheduler_service.scheduler.get_job("backup")
    return BackupStatus(
        enabled=settings.backup_enabled,
        last_run_at=row["run_at"] if row else None,
        last_status=row["status"] if row else None,
        last_detail=row["detail"] if row else None,
        next_run_at=job.next_run_time if job else None,
        include_images=settings.backup_include_images,
    )


@router.get("/status", response_model=BackupStatus)
async def backup_status(_: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    return await _build_status(db)


@router.post("/run", response_model=BackupStatus)
async def run_backup_now(_: CurrentUser, db: aiosqlite.Connection = Depends(get_db)):
    await scheduler_service.run_backup()
    return await _build_status(db)
