"""Weekly Google Drive backup + soft-delete retention purge."""
import asyncio
import logging
import os
import shutil
import tempfile
import zipfile
from pathlib import Path
import aiosqlite
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from app.config import settings
from app.services.backup_export import build_excel_export
from app.services import gdrive
from app.services.coaster_ops import trash_dir

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()

EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
ZIP_MIME = "application/zip"


def start_scheduler():
    trigger = CronTrigger.from_crontab(settings.backup_cron)
    scheduler.add_job(run_backup, trigger, id="backup", replace_existing=True)
    scheduler.add_job(purge_soft_deleted, trigger, id="purge", replace_existing=True)
    scheduler.start()


def stop_scheduler():
    scheduler.shutdown(wait=False)


async def _open_db() -> aiosqlite.Connection:
    db_path = settings.database_url.replace("sqlite+aiosqlite:///", "")
    db = await aiosqlite.connect(db_path)
    db.row_factory = aiosqlite.Row
    return db


def _build_images_zip() -> Path:
    fd, path_str = tempfile.mkstemp(suffix=".zip")
    os.close(fd)
    path = Path(path_str)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        for img in settings.image_dir.glob("*.jpg"):
            zf.write(img, arcname=img.name)
    return path


async def run_backup():
    if not settings.backup_enabled:
        logger.info("Backup skipped: Google Drive not configured")
        return

    db = await _open_db()
    try:
        detail_parts = []
        buf = await build_excel_export(db)
        await asyncio.to_thread(
            gdrive.upload_or_replace_bytes, settings.backup_excel_filename, buf.read(), EXCEL_MIME
        )
        detail_parts.append("Excel hochgeladen")

        if settings.backup_include_images:
            zip_path = await asyncio.to_thread(_build_images_zip)
            try:
                await asyncio.to_thread(
                    gdrive.upload_or_replace_file, settings.backup_images_filename, zip_path, ZIP_MIME
                )
                detail_parts.append("Bilder-Zip hochgeladen")
            finally:
                zip_path.unlink(missing_ok=True)

        await db.execute(
            "INSERT INTO backup_log (status, detail) VALUES ('success', ?)",
            (", ".join(detail_parts),),
        )
        await db.commit()
    except Exception as e:
        logger.exception("Backup failed")
        await db.execute("INSERT INTO backup_log (status, detail) VALUES ('error', ?)", (str(e),))
        await db.commit()
    finally:
        await db.close()


async def purge_soft_deleted():
    modifier = f"-{settings.soft_delete_retention_days} days"
    db = await _open_db()
    try:
        async with db.execute(
            "SELECT id FROM coasters WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', ?)",
            (modifier,),
        ) as cur:
            rows = await cur.fetchall()

        for row in rows:
            shutil.rmtree(trash_dir(row["id"]), ignore_errors=True)
            await db.execute("DELETE FROM coasters WHERE id = ?", (row["id"],))

        await db.execute(
            "DELETE FROM breweries WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', ?)",
            (modifier,),
        )
        await db.commit()
    finally:
        await db.close()
