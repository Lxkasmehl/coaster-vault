import aiosqlite
from pathlib import Path
from app.config import settings


async def get_db() -> aiosqlite.Connection:
    db = await aiosqlite.connect(settings.database_url.replace("sqlite+aiosqlite:///", ""))
    db.row_factory = aiosqlite.Row
    try:
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA foreign_keys=ON")
        yield db
    finally:
        await db.close()


async def run_migrations():
    db_path = settings.database_url.replace("sqlite+aiosqlite:///", "")
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)

    async with aiosqlite.connect(db_path) as db:
        await db.execute("PRAGMA foreign_keys=ON")
        await db.execute(
            "CREATE TABLE IF NOT EXISTS _migrations_applied (filename TEXT PRIMARY KEY)"
        )
        migrations_dir = settings.migrations_dir
        for sql_file in sorted(migrations_dir.glob("*.sql")):
            async with db.execute(
                "SELECT 1 FROM _migrations_applied WHERE filename = ?", (sql_file.name,)
            ) as cur:
                if await cur.fetchone():
                    continue
            sql = sql_file.read_text(encoding="utf-8")
            await db.executescript(sql)
            await db.execute(
                "INSERT INTO _migrations_applied (filename) VALUES (?)", (sql_file.name,)
            )
        await db.commit()
