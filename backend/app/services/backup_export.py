"""Builds an .xlsx export in the same Sorte/Anzahl/Code layout as the legacy Bier.xls."""
import io
import aiosqlite
import openpyxl


async def build_excel_export(db: aiosqlite.Connection) -> io.BytesIO:
    async with db.execute(
        """SELECT id, name, effective_count, scanned_count, legacy_shape_codes
           FROM brewery_coaster_counts ORDER BY name COLLATE NOCASE ASC"""
    ) as cur:
        breweries = await cur.fetchall()

    shapes_by_brewery: dict[int, set[str]] = {}
    async with db.execute(
        "SELECT brewery_id, shape FROM coasters WHERE deleted_at IS NULL AND shape IS NOT NULL"
    ) as cur:
        async for row in cur:
            shapes_by_brewery.setdefault(row["brewery_id"], set()).add(row["shape"])

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Tabelle1"
    ws.append(["Sorte", "Anzahl", "Code"])

    row_idx = 1
    for b in breweries:
        if b["scanned_count"] > 0:
            code = "+".join(sorted(c.lower() for c in shapes_by_brewery.get(b["id"], set())))
        else:
            # No scanned coasters yet - fall back to whatever Code the legacy import
            # captured, so re-exports keep matching the original spreadsheet.
            code = b["legacy_shape_codes"] or ""
        ws.append([b["name"], b["effective_count"], code])
        row_idx += 1

    ws.append(["Gesamt", f"=SUM(B2:B{max(row_idx, 2)})", None])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf
