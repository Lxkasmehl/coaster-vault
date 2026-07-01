from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
import io
import re
import aiosqlite
from app.database import get_db
from app.auth import CurrentUser
from app.schemas import ImportResult
from app.services import activity

router = APIRouter(prefix="/import", tags=["import"])

_JUNK_NAME_RE = re.compile(r"^[\*\-_=\s]+$")
_NUMERIC_NAME_RE = re.compile(r"^[\d.,]+$")


def _normalize(name: str) -> str:
    return name.strip().lower()


def _is_junk_row(name: str) -> bool:
    """Older exports of the spreadsheet had a trailing "Gesamt" total row plus
    "****"-style separator rows and a stray bare number - none of those are breweries."""
    if name.lower() == "gesamt":
        return True
    if _JUNK_NAME_RE.match(name):
        return True
    if _NUMERIC_NAME_RE.match(name):
        return True
    return False


def _read_xlsx(content: bytes) -> list[tuple]:
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    ws = wb.active
    return list(ws.iter_rows(min_row=2, values_only=True))


def _read_xls(content: bytes) -> list[tuple]:
    try:
        import xlrd
    except ImportError:
        raise HTTPException(status_code=500, detail="xlrd nicht installiert – .xls wird nicht unterstützt")
    wb = xlrd.open_workbook(file_contents=content)
    ws = wb.sheet_by_index(0)
    result = []
    for r in range(1, ws.nrows):
        row = tuple(ws.cell_value(r, c) if c < ws.ncols else None for c in range(max(ws.ncols, 3)))
        result.append(row)
    return result


@router.post("/excel", response_model=ImportResult)
async def import_excel(
    _: CurrentUser,
    db: aiosqlite.Connection = Depends(get_db),
    file: UploadFile = File(...),
):
    content = await file.read()
    filename = (file.filename or "").lower()

    try:
        if filename.endswith(".xls") and not filename.endswith(".xlsx"):
            rows = _read_xls(content)
        else:
            rows = _read_xlsx(content)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Datei konnte nicht gelesen werden: {e}")

    inserted = 0
    updated = 0
    skipped = 0
    errors = []

    for i, row in enumerate(rows, start=2):
        try:
            if not row or not row[0]:
                skipped += 1
                continue

            name = str(row[0]).strip()
            if not name or _is_junk_row(name):
                skipped += 1
                continue

            try:
                # xlrd returns floats for numeric cells (20 → 20.0); int(float(...)) handles both
                count = int(float(row[1])) if row[1] not in (None, "") else 0
            except (ValueError, TypeError):
                count = 0

            code_cell = row[2] if len(row) > 2 else None
            code = str(code_cell).strip().lower() if code_cell not in (None, "") else None

            normalized = _normalize(name)

            async with db.execute(
                "SELECT id, legacy_count FROM breweries WHERE name_normalized = ?", (normalized,)
            ) as cur:
                existing = await cur.fetchone()

            if existing:
                new_count = max(existing["legacy_count"], count)
                await db.execute(
                    """UPDATE breweries SET legacy_count = ?,
                       legacy_shape_codes = COALESCE(?, legacy_shape_codes),
                       updated_at = datetime('now') WHERE id = ?""",
                    (new_count, code, existing["id"]),
                )
                updated += 1
            else:
                await db.execute(
                    """INSERT INTO breweries (name, name_normalized, legacy_count, legacy_shape_codes)
                       VALUES (?, ?, ?, ?)""",
                    (name, normalized, count, code),
                )
                inserted += 1

        except Exception as e:
            errors.append(f"Zeile {i}: {e}")

    if inserted or updated:
        await activity.log_action(
            db, "brewery", 0, "create",
            summary=f"Excel-Import: {inserted} Brauerei(en) angelegt, {updated} aktualisiert, {skipped} übersprungen",
            after={"inserted": inserted, "updated": updated, "skipped": skipped},
        )
    await db.commit()
    return ImportResult(inserted=inserted, updated=updated, skipped=skipped, errors=errors)
