#!/usr/bin/env python3
"""Standalone script to import Excel file into the database.

Usage:
    python scripts/import_excel.py /path/to/bierdeckel.xlsx

Can also be run inside Docker:
    docker exec -it coaster-backend python scripts/import_excel.py /data/bierdeckel.xlsx
"""
import sys
import asyncio
import io
from pathlib import Path

# Add parent dir to path when running as script
sys.path.insert(0, str(Path(__file__).parent.parent))

import aiosqlite
import openpyxl
from app.config import settings
from app.database import run_migrations


def _normalize(name: str) -> str:
    return name.strip().lower()


async def main(xlsx_path: str):
    await run_migrations()

    db_path = settings.database_url.replace("sqlite+aiosqlite:///", "")
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    ws = wb.active

    inserted = updated = skipped = 0

    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA foreign_keys=ON")

        for i, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
            if not row or not row[0]:
                skipped += 1
                continue

            name = str(row[0]).strip()
            if not name:
                skipped += 1
                continue

            try:
                count = int(row[1]) if row[1] is not None else 0
            except (ValueError, TypeError):
                count = 0

            normalized = _normalize(name)

            async with db.execute(
                "SELECT id, legacy_count FROM breweries WHERE name_normalized = ?", (normalized,)
            ) as cur:
                existing = await cur.fetchone()

            if existing:
                new_count = max(existing["legacy_count"], count)
                await db.execute(
                    "UPDATE breweries SET legacy_count = ?, updated_at = datetime('now') WHERE id = ?",
                    (new_count, existing["id"]),
                )
                updated += 1
            else:
                await db.execute(
                    "INSERT INTO breweries (name, name_normalized, legacy_count) VALUES (?, ?, ?)",
                    (name, normalized, count),
                )
                inserted += 1

            if i % 100 == 0:
                await db.commit()
                print(f"  Row {i}: {inserted} inserted, {updated} updated, {skipped} skipped")

        await db.commit()

    print(f"\nDone: {inserted} inserted, {updated} updated, {skipped} skipped")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python import_excel.py <path_to_excel.xlsx>")
        sys.exit(1)
    asyncio.run(main(sys.argv[1]))
