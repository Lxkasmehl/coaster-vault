"""Brewery mutation helpers shared by the breweries router and the scan/activity routers."""
from typing import Optional
import aiosqlite


def normalize(name: str) -> str:
    return name.strip().lower()


async def find_by_normalized(db: aiosqlite.Connection, normalized: str) -> Optional[aiosqlite.Row]:
    async with db.execute(
        "SELECT id, deleted_at FROM breweries WHERE name_normalized = ?", (normalized,)
    ) as cur:
        return await cur.fetchone()


async def get_or_create_brewery(
    db: aiosqlite.Connection,
    name: str,
    country: Optional[str] = None,
    description: Optional[str] = None,
    legacy_count: int = 0,
) -> tuple[int, bool]:
    """Returns (brewery_id, created). Revives a soft-deleted brewery with the same
    normalized name instead of violating the UNIQUE constraint on name_normalized."""
    normalized = normalize(name)
    existing = await find_by_normalized(db, normalized)
    if existing and existing["deleted_at"] is None:
        return existing["id"], False
    if existing and existing["deleted_at"] is not None:
        await db.execute(
            "UPDATE breweries SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?",
            (existing["id"],),
        )
        return existing["id"], True

    async with db.execute(
        """INSERT INTO breweries (name, name_normalized, country, description, legacy_count)
           VALUES (?, ?, ?, ?, ?) RETURNING id""",
        (name, normalized, country, description, legacy_count),
    ) as cur:
        row = await cur.fetchone()
    return row[0], True


async def soft_delete_brewery(db: aiosqlite.Connection, brewery_id: int) -> None:
    await db.execute("UPDATE breweries SET deleted_at = datetime('now') WHERE id = ?", (brewery_id,))


async def restore_brewery(db: aiosqlite.Connection, brewery_id: int) -> None:
    await db.execute("UPDATE breweries SET deleted_at = NULL WHERE id = ?", (brewery_id,))
