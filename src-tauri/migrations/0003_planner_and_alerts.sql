-- The research form, planned searches and notes about AI runs, as JSON.
ALTER TABLE projects ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
-- Checked once a day for new videos.
ALTER TABLE searches ADD COLUMN watch INTEGER NOT NULL DEFAULT 0 CHECK (watch IN (0, 1));
-- The brief and checklist, as JSON.
ALTER TABLE drafts ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
ALTER TABLE drafts ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE transcripts ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
ALTER TABLE watchlist ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE watchlist ADD COLUMN checked_at TEXT;

------------------------------------------------------------------ YouTube data

CREATE TABLE alerts (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('upload', 'title', 'match')),
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    old_title TEXT,
    search_query TEXT,
    is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
    fetched_at TEXT NOT NULL
) STRICT;
CREATE INDEX alerts_fetched ON alerts (fetched_at);

-- Counts over time, at most one per day. Written only when Analytics is on.
CREATE TABLE stats_history (
    item_id TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    views INTEGER,
    subscribers INTEGER,
    PRIMARY KEY (item_id, fetched_at)
) STRICT, WITHOUT ROWID;
CREATE INDEX stats_history_fetched ON stats_history (fetched_at);
