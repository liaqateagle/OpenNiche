-- 1 when every requested page was loaded. Only complete searches are reused.
ALTER TABLE searches ADD COLUMN complete INTEGER NOT NULL DEFAULT 0 CHECK (complete IN (0, 1));
CREATE INDEX searches_reuse ON searches (query, created_at);
