-- Times are UTC in ISO 8601. Unknown counts are NULL, never 0.

------------------------------------------------------------------ YouTube data
-- Refreshed or deleted within 30 days of fetched_at.

CREATE TABLE channels (
    id TEXT PRIMARY KEY,
    handle TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    thumbnail_url TEXT,
    country TEXT,
    created_at TEXT,
    subscribers INTEGER,
    views INTEGER,
    video_count INTEGER,
    uploads_playlist TEXT,
    fetched_at TEXT NOT NULL
) STRICT;
CREATE INDEX channels_fetched ON channels (fetched_at);

CREATE TABLE videos (
    rowid INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    channel_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    youtube_tags TEXT NOT NULL DEFAULT '[]',
    thumbnail_url TEXT,
    published_at TEXT,
    duration_seconds INTEGER,
    language TEXT,
    live_status TEXT,
    views INTEGER,
    likes INTEGER,
    comments INTEGER,
    fetched_at TEXT NOT NULL
) STRICT;
CREATE INDEX videos_fetched ON videos (fetched_at);
CREATE INDEX videos_channel ON videos (channel_id, published_at);

CREATE VIRTUAL TABLE videos_fts USING fts5 (
    title, description, content = 'videos', content_rowid = 'rowid'
);
CREATE TRIGGER videos_fts_insert AFTER INSERT ON videos BEGIN
    INSERT INTO videos_fts (rowid, title, description)
        VALUES (new.rowid, new.title, new.description);
END;
CREATE TRIGGER videos_fts_delete AFTER DELETE ON videos BEGIN
    INSERT INTO videos_fts (videos_fts, rowid, title, description)
        VALUES ('delete', old.rowid, old.title, old.description);
END;
CREATE TRIGGER videos_fts_update AFTER UPDATE ON videos BEGIN
    INSERT INTO videos_fts (videos_fts, rowid, title, description)
        VALUES ('delete', old.rowid, old.title, old.description);
    INSERT INTO videos_fts (rowid, title, description)
        VALUES (new.rowid, new.title, new.description);
END;

CREATE TABLE comments_cache (
    id TEXT PRIMARY KEY,
    video_id TEXT NOT NULL,
    text TEXT NOT NULL,
    likes INTEGER,
    fetched_at TEXT NOT NULL
) STRICT;
CREATE INDEX comments_video ON comments_cache (video_id);
CREATE INDEX comments_fetched ON comments_cache (fetched_at);

-------------------------------------------------------------------- User's work
-- Points to YouTube by ID without a foreign key, so cleaning up YouTube data
-- can never delete or block the user's work.

CREATE TABLE projects (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    goal TEXT NOT NULL DEFAULT '',
    language TEXT,
    region TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE TABLE searches (
    id INTEGER PRIMARY KEY,
    project_id INTEGER REFERENCES projects (id) ON DELETE SET NULL,
    query TEXT NOT NULL,
    filters TEXT NOT NULL DEFAULT '{}',
    pages INTEGER NOT NULL DEFAULT 1,
    saved INTEGER NOT NULL DEFAULT 0 CHECK (saved IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;
CREATE INDEX searches_project ON searches (project_id);

-- YouTube data: the results of a search.
CREATE TABLE search_results (
    search_id INTEGER NOT NULL REFERENCES searches (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    video_id TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (search_id, video_id)
) STRICT;
CREATE INDEX search_results_fetched ON search_results (fetched_at);

CREATE TABLE niches (
    id INTEGER PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    audience TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'ai')),
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'shortlisted', 'rejected')),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;
CREATE INDEX niches_project ON niches (project_id);

CREATE TABLE topics (
    id INTEGER PRIMARY KEY,
    niche_id INTEGER REFERENCES niches (id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    angle TEXT NOT NULL DEFAULT '',
    hook TEXT NOT NULL DEFAULT '',
    outline TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'ai')),
    status TEXT NOT NULL DEFAULT 'idea' CHECK (
        status IN ('idea', 'researching', 'ready', 'filming', 'published', 'rejected')
    ),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;
CREATE INDEX topics_niche ON topics (niche_id);

CREATE TABLE evidence (
    id INTEGER PRIMARY KEY,
    niche_id INTEGER REFERENCES niches (id) ON DELETE CASCADE,
    topic_id INTEGER REFERENCES topics (id) ON DELETE CASCADE,
    video_id TEXT NOT NULL,
    CHECK ((niche_id IS NULL) <> (topic_id IS NULL)),
    UNIQUE (niche_id, video_id),
    UNIQUE (topic_id, video_id)
) STRICT;
CREATE INDEX evidence_video ON evidence (video_id);

CREATE TABLE saved_items (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('video', 'channel')),
    youtube_id TEXT NOT NULL,
    folder TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (kind, youtube_id)
) STRICT;

CREATE TABLE drafts (
    id INTEGER PRIMARY KEY,
    topic_id INTEGER REFERENCES topics (id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    script TEXT NOT NULL DEFAULT '',
    planned_at TEXT,
    published_video_id TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;
CREATE INDEX drafts_topic ON drafts (topic_id);

CREATE TABLE transcripts (
    id INTEGER PRIMARY KEY,
    video_id TEXT,
    title TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE TABLE tags (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE
) STRICT;

CREATE TABLE item_tags (
    tag_id INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('video', 'channel', 'niche', 'topic')),
    item_id TEXT NOT NULL,
    PRIMARY KEY (tag_id, kind, item_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX item_tags_item ON item_tags (kind, item_id);

CREATE TABLE watchlist (
    channel_id TEXT PRIMARY KEY,
    group_name TEXT NOT NULL DEFAULT '',
    auto_refresh INTEGER NOT NULL DEFAULT 0 CHECK (auto_refresh IN (0, 1)),
    added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
) STRICT;

--------------------------------------------------------------------- Local logs

CREATE TABLE ai_runs (
    id INTEGER PRIMARY KEY,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    task TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ok', 'failed', 'cancelled')),
    input_tokens INTEGER,
    output_tokens INTEGER,
    duration_ms INTEGER,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE TABLE quota_log (
    pacific_date TEXT PRIMARY KEY,
    searches INTEGER NOT NULL DEFAULT 0 CHECK (searches >= 0),
    units INTEGER NOT NULL DEFAULT 0 CHECK (units >= 0)
) STRICT;
