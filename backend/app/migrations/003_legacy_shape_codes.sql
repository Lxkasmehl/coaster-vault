ALTER TABLE breweries ADD COLUMN legacy_shape_codes TEXT;

DROP VIEW IF EXISTS brewery_coaster_counts;

CREATE VIEW brewery_coaster_counts AS
SELECT
    b.id,
    b.name,
    b.name_normalized,
    b.country,
    b.description,
    b.legacy_count,
    b.legacy_shape_codes,
    b.created_at,
    b.updated_at,
    COUNT(c.id) as scanned_count,
    CASE WHEN COUNT(c.id) > 0 THEN COUNT(c.id) ELSE b.legacy_count END as effective_count
FROM breweries b
LEFT JOIN coasters c ON c.brewery_id = b.id AND c.source = 'scan' AND c.deleted_at IS NULL
WHERE b.deleted_at IS NULL
GROUP BY b.id;
