CREATE TABLE IF NOT EXISTS breweries (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    name             TEXT NOT NULL,
    name_normalized  TEXT NOT NULL UNIQUE,
    country          TEXT,
    description      TEXT,
    legacy_count     INTEGER NOT NULL DEFAULT 0,
    created_at       DATETIME NOT NULL DEFAULT (datetime('now')),
    updated_at       DATETIME NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coasters (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    brewery_id   INTEGER NOT NULL REFERENCES breweries(id) ON DELETE RESTRICT,
    shape        TEXT CHECK(shape IN ('E','R','X','O')),
    country      TEXT,
    description  TEXT,
    front_image  TEXT,
    back_image   TEXT,
    source       TEXT NOT NULL DEFAULT 'scan',
    notes        TEXT,
    created_at   DATETIME NOT NULL DEFAULT (datetime('now')),
    updated_at   DATETIME NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_coasters_brewery_id ON coasters(brewery_id);

CREATE TABLE IF NOT EXISTS coaster_embeddings (
    coaster_id  INTEGER NOT NULL REFERENCES coasters(id) ON DELETE CASCADE,
    side        TEXT NOT NULL CHECK(side IN ('front','back')),
    embedding   BLOB NOT NULL,
    PRIMARY KEY (coaster_id, side)
);

CREATE VIEW IF NOT EXISTS brewery_coaster_counts AS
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
LEFT JOIN coasters c ON c.brewery_id = b.id AND c.source = 'scan'
GROUP BY b.id;
