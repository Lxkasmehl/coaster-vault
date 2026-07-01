ALTER TABLE coasters ADD COLUMN deleted_at DATETIME;
ALTER TABLE breweries ADD COLUMN deleted_at DATETIME;

CREATE TABLE IF NOT EXISTS activity_log (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type  TEXT NOT NULL CHECK(entity_type IN ('coaster','brewery')),
    entity_id    INTEGER NOT NULL,
    action       TEXT NOT NULL CHECK(action IN ('create','update','delete')),
    summary      TEXT NOT NULL,
    before_json  TEXT,
    after_json   TEXT,
    undone_at    DATETIME,
    created_at   DATETIME NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_activity_log_created_at ON activity_log(created_at DESC);

CREATE TABLE IF NOT EXISTS backup_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    run_at     DATETIME NOT NULL DEFAULT (datetime('now')),
    status     TEXT NOT NULL CHECK(status IN ('success','error')),
    detail     TEXT
);

DROP VIEW IF EXISTS brewery_coaster_counts;

CREATE VIEW brewery_coaster_counts AS
SELECT
    b.id,
    b.name,
    b.name_normalized,
    b.country,
    b.description,
    b.legacy_count,
    b.created_at,
    b.updated_at,
    COUNT(c.id) as scanned_count,
    CASE WHEN COUNT(c.id) > 0 THEN COUNT(c.id) ELSE b.legacy_count END as effective_count
FROM breweries b
LEFT JOIN coasters c ON c.brewery_id = b.id AND c.source = 'scan' AND c.deleted_at IS NULL
WHERE b.deleted_at IS NULL
GROUP BY b.id;
