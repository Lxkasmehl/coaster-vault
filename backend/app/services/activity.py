"""Activity log helper: every create/update/delete of a coaster or brewery is recorded here."""
import json
from typing import Literal, Optional
import aiosqlite

EntityType = Literal["coaster", "brewery"]
Action = Literal["create", "update", "delete"]


async def log_action(
    db: aiosqlite.Connection,
    entity_type: EntityType,
    entity_id: int,
    action: Action,
    summary: str,
    before: Optional[dict] = None,
    after: Optional[dict] = None,
) -> None:
    await db.execute(
        """INSERT INTO activity_log (entity_type, entity_id, action, summary, before_json, after_json)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (
            entity_type,
            entity_id,
            action,
            summary,
            json.dumps(before) if before is not None else None,
            json.dumps(after) if after is not None else None,
        ),
    )
