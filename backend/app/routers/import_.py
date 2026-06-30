from fastapi import APIRouter, Depends, UploadFile, File
import io
import aiosqlite
from app.database import get_db
from app.auth import CurrentUser
from app.schemas import ImportResult

router = APIRouter(prefix="/import", tags=["import"])

SHAPE_MAP = {"E": "E", "R": "R", "X": "X", "O": "O"}


def _normalize(name: str) -> str:
    return name.strip().lower()


def _parse_shapes(code: str) -> list[str]:
    if not code:
        return []
    return [SHAPE_MAP[c] for c in str(code).upper() if c in SHAPE_MAP]


@router.post("/excel", response_model=ImportResult)
async def import_excel(
    _: CurrentUser,
    db: aiosqlite.Connection = Depends(get_db),
    file: UploadFile = File(...),
):
    import openpyxl

    content = await file.read()
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    ws = wb.active

    inserted = 0
    updated = 0
    skipped = 0
    errors = []

    rows = list(ws.iter_rows(min_row=2, values_only=True))
    for i, row in enumerate(rows, start=2):
        try:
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

        except Exception as e:
            errors.append(f"Row {i}: {e}")

    await db.commit()
    return ImportResult(inserted=inserted, updated=updated, skipped=skipped, errors=errors)
