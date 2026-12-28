//! YouTube data in the database: saving, reading, and the 30-day rule.

use std::collections::HashSet;

use chrono::{DateTime, Duration, SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;

use crate::error::{AppError, Result};
use crate::settings;
use crate::youtube::{Channel, Comment, Video};

/// YouTube's policy: refresh or delete after 30 days.
const KEEP_DAYS: i64 = 30;
/// Data behind the user's own work is refreshed from this age on.
const REFRESH_DAYS: i64 = 25;
/// Details and searches younger than this are used again.
pub const REUSE_HOURS: i64 = 24;

/// The same text format everywhere, so that dates compare correctly as text.
pub fn stamp(time: DateTime<Utc>) -> String {
    time.to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn json(ids: &[String]) -> String {
    serde_json::json!(ids).to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Videos,
    Channels,
}

impl Kind {
    fn table(self) -> &'static str {
        match self {
            Kind::Videos => "videos",
            Kind::Channels => "channels",
        }
    }
}

/// Saves what YouTube returned and deletes requested videos that it no longer has.
pub fn save_videos(
    connection: &mut Connection,
    requested: &[String],
    videos: &[Video],
    now: DateTime<Utc>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    for v in videos {
        // Updating keeps the row number that the text search depends on.
        transaction.execute(
            "INSERT INTO videos (id, channel_id, title, description, youtube_tags,
                 thumbnail_url, published_at, duration_seconds, language, live_status,
                 views, likes, comments, fetched_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
             ON CONFLICT (id) DO UPDATE SET
                 channel_id = excluded.channel_id, title = excluded.title,
                 description = excluded.description, youtube_tags = excluded.youtube_tags,
                 thumbnail_url = excluded.thumbnail_url, published_at = excluded.published_at,
                 duration_seconds = excluded.duration_seconds, language = excluded.language,
                 live_status = excluded.live_status, views = excluded.views,
                 likes = excluded.likes, comments = excluded.comments,
                 fetched_at = excluded.fetched_at",
            params![
                v.id,
                v.channel_id,
                v.title,
                v.description,
                json(&v.tags),
                v.thumbnail_url,
                v.published_at,
                v.duration_seconds,
                v.language,
                v.live_status,
                v.views,
                v.likes,
                v.comments,
                stamp(now),
            ],
        )?;
        remember(&transaction, &v.id, v.views, None, now)?;
    }
    delete_gone(
        &transaction,
        Kind::Videos,
        requested,
        videos.iter().map(|v| &v.id),
    )?;
    transaction.commit()?;
    Ok(())
}

pub fn save_channels(
    connection: &mut Connection,
    requested: &[String],
    channels: &[Channel],
    now: DateTime<Utc>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    for c in channels {
        transaction.execute(
            "INSERT OR REPLACE INTO channels (id, handle, title, description, thumbnail_url,
                 country, created_at, subscribers, views, video_count, uploads_playlist,
                 fetched_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                c.id,
                c.handle,
                c.title,
                c.description,
                c.thumbnail_url,
                c.country,
                c.created_at,
                c.subscribers,
                c.views,
                c.video_count,
                c.uploads_playlist,
                stamp(now),
            ],
        )?;
        remember(&transaction, &c.id, c.views, c.subscribers, now)?;
    }
    delete_gone(
        &transaction,
        Kind::Channels,
        requested,
        channels.iter().map(|c| &c.id),
    )?;
    transaction.commit()?;
    Ok(())
}

/// Keeps counts over time for Analytics, at most one per day.
fn remember(
    connection: &Connection,
    id: &str,
    views: Option<i64>,
    subscribers: Option<i64>,
    now: DateTime<Utc>,
) -> Result<()> {
    if settings::get(connection, "analytics")? == "on" {
        connection.execute(
            "INSERT INTO stats_history (item_id, fetched_at, views, subscribers)
             SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (
                 SELECT 1 FROM stats_history WHERE item_id = ?1 AND fetched_at > ?5
             )",
            params![
                id,
                stamp(now),
                views,
                subscribers,
                stamp(now - Duration::hours(20))
            ],
        )?;
    }
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct Moment {
    pub at: String,
    pub views: Option<i64>,
    pub subscribers: Option<i64>,
}

pub fn history(connection: &Connection, id: &str) -> Result<Vec<Moment>> {
    let mut statement = connection.prepare(
        "SELECT fetched_at, views, subscribers FROM stats_history
         WHERE item_id = ?1 ORDER BY fetched_at",
    )?;
    let rows = statement.query_map([id], |row| {
        Ok(Moment {
            at: row.get(0)?,
            views: row.get(1)?,
            subscribers: row.get(2)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Loaded videos with some of these words, best match first.
pub fn matching(connection: &Connection, text: &str, limit: u32) -> Result<Vec<String>> {
    // Quoted, so that nothing in the text is read as a search command.
    let words: Vec<String> = text
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| word.chars().count() > 2)
        .take(20)
        .map(|word| format!("\"{word}\""))
        .collect();
    if words.is_empty() {
        return Ok(Vec::new());
    }
    let mut statement = connection.prepare(
        // A word in the title matters more than one in the description.
        "SELECT v.id FROM videos_fts JOIN videos v ON v.rowid = videos_fts.rowid
         WHERE videos_fts MATCH ?1 ORDER BY bm25(videos_fts, 10.0, 1.0) LIMIT ?2",
    )?;
    let rows = statement.query_map(params![words.join(" OR "), limit], |row| row.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// All videos found by the searches of a project.
pub fn project_video_ids(connection: &Connection, project: i64) -> Result<Vec<String>> {
    let mut statement = connection.prepare(
        "SELECT video_id FROM search_results JOIN searches ON searches.id = search_id
         WHERE project_id = ?1 GROUP BY video_id ORDER BY min(position), min(search_id)",
    )?;
    let rows = statement.query_map([project], |row| row.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Puts a search into a project. A search that belongs elsewhere is copied.
pub fn attach_search(connection: &mut Connection, search: i64, project: i64) -> Result<()> {
    let transaction = connection.transaction()?;
    let owner: Option<i64> = transaction.query_row(
        "SELECT project_id FROM searches WHERE id = ?1",
        [search],
        |row| row.get(0),
    )?;
    if owner.is_none() {
        transaction.execute(
            "UPDATE searches SET project_id = ?2 WHERE id = ?1",
            [search, project],
        )?;
    } else if owner != Some(project) {
        transaction.execute(
            "INSERT INTO searches (project_id, query, filters, pages, complete, created_at)
             SELECT ?2, query, filters, pages, complete, created_at FROM searches WHERE id = ?1",
            [search, project],
        )?;
        let copy = transaction.last_insert_rowid();
        transaction.execute(
            "INSERT INTO search_results (search_id, position, video_id, fetched_at)
             SELECT ?2, position, video_id, fetched_at FROM search_results WHERE search_id = ?1",
            [search, copy],
        )?;
    }
    transaction.commit()?;
    Ok(())
}

pub fn save_comments(
    connection: &mut Connection,
    video: &str,
    comments: &[Comment],
    now: DateTime<Utc>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    transaction.execute("DELETE FROM comments_cache WHERE video_id = ?1", [video])?;
    for comment in comments {
        transaction.execute(
            "INSERT OR REPLACE INTO comments_cache (id, video_id, text, likes, fetched_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![comment.id, video, comment.text, comment.likes, stamp(now)],
        )?;
    }
    transaction.commit()?;
    Ok(())
}

/// Comments loaded in the last 24 hours.
pub fn comments(connection: &Connection, video: &str, now: DateTime<Utc>) -> Result<Vec<Comment>> {
    let mut statement = connection.prepare(
        "SELECT id, video_id, text, likes FROM comments_cache
         WHERE video_id = ?1 AND fetched_at > ?2 ORDER BY likes DESC",
    )?;
    let since = stamp(now - Duration::hours(REUSE_HOURS));
    let rows = statement.query_map(params![video, since], |row| {
        Ok(Comment {
            id: row.get(0)?,
            video_id: row.get(1)?,
            text: row.get(2)?,
            likes: row.get(3)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn delete_gone<'a>(
    connection: &Connection,
    kind: Kind,
    requested: &[String],
    found: impl Iterator<Item = &'a String>,
) -> Result<()> {
    let found: HashSet<_> = found.collect();
    let gone: Vec<String> = requested
        .iter()
        .filter(|id| !found.contains(id))
        .cloned()
        .collect();
    let sql = format!(
        "DELETE FROM {} WHERE id IN (SELECT value FROM json_each(?1))",
        kind.table()
    );
    connection.execute(&sql, [json(&gone)])?;
    Ok(())
}

/// The IDs without details, or with details older than `REUSE_HOURS`.
pub fn outdated(
    connection: &Connection,
    kind: Kind,
    ids: &[String],
    now: DateTime<Utc>,
) -> Result<Vec<String>> {
    let sql = format!(
        "SELECT id FROM {} WHERE fetched_at > ?1 AND id IN (SELECT value FROM json_each(?2))",
        kind.table()
    );
    let mut statement = connection.prepare(&sql)?;
    let fresh: HashSet<String> = statement
        .query_map(
            params![stamp(now - Duration::hours(REUSE_HOURS)), json(ids)],
            |row| row.get(0),
        )?
        .collect::<rusqlite::Result<_>>()?;
    Ok(ids
        .iter()
        .filter(|id| !fresh.contains(*id))
        .cloned()
        .collect())
}

/// Details in the order of `ids`. Videos that no longer exist are left out.
pub fn videos(connection: &Connection, ids: &[String]) -> Result<Vec<Stored<Video>>> {
    let mut statement = connection.prepare(
        "SELECT v.* FROM json_each(?1) AS wanted JOIN videos v ON v.id = wanted.value
         ORDER BY wanted.key",
    )?;
    let rows = statement.query_map([json(ids)], |row| {
        Ok(Stored {
            fetched_at: row.get("fetched_at")?,
            item: read_video(row)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn read_video(row: &Row) -> rusqlite::Result<Video> {
    let tags: String = row.get("youtube_tags")?;
    Ok(Video {
        id: row.get("id")?,
        channel_id: row.get("channel_id")?,
        title: row.get("title")?,
        description: row.get("description")?,
        tags: serde_json::from_str(&tags).unwrap_or_default(),
        thumbnail_url: row.get("thumbnail_url")?,
        published_at: row.get("published_at")?,
        duration_seconds: row.get("duration_seconds")?,
        language: row.get("language")?,
        live_status: row.get("live_status")?,
        views: row.get("views")?,
        likes: row.get("likes")?,
        comments: row.get("comments")?,
    })
}

pub fn channels(connection: &Connection, ids: &[String]) -> Result<Vec<Stored<Channel>>> {
    let mut statement = connection.prepare(
        "SELECT c.* FROM json_each(?1) AS wanted JOIN channels c ON c.id = wanted.value
         ORDER BY wanted.key",
    )?;
    let rows = statement.query_map([json(ids)], |row| {
        Ok(Stored {
            fetched_at: row.get("fetched_at")?,
            item: Channel {
                id: row.get("id")?,
                handle: row.get("handle")?,
                title: row.get("title")?,
                description: row.get("description")?,
                thumbnail_url: row.get("thumbnail_url")?,
                country: row.get("country")?,
                created_at: row.get("created_at")?,
                subscribers: row.get("subscribers")?,
                views: row.get("views")?,
                video_count: row.get("video_count")?,
                uploads_playlist: row.get("uploads_playlist")?,
            },
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// An item with the time when it was loaded from YouTube.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stored<T> {
    #[serde(flatten)]
    pub item: T,
    pub fetched_at: String,
}

pub struct SavedSearch {
    pub id: i64,
    pub created_at: String,
}

pub fn save_search(
    connection: &mut Connection,
    query: &str,
    filters: &str,
    pages: u32,
    complete: bool,
    ids: &[String],
    now: DateTime<Utc>,
) -> Result<SavedSearch> {
    let created_at = stamp(now);
    let transaction = connection.transaction()?;
    transaction.execute(
        "INSERT INTO searches (query, filters, pages, complete, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![query, filters, pages, complete, created_at],
    )?;
    let id = transaction.last_insert_rowid();
    transaction.execute(
        "INSERT INTO search_results (search_id, position, video_id, fetched_at)
         SELECT ?1, key, value, ?2 FROM json_each(?3)",
        params![id, created_at, json(ids)],
    )?;
    transaction.commit()?;
    Ok(SavedSearch { id, created_at })
}

/// The same complete search from the last 24 hours.
pub fn recent_search(
    connection: &Connection,
    query: &str,
    filters: &str,
    now: DateTime<Utc>,
) -> Result<Option<SavedSearch>> {
    Ok(connection
        .query_row(
            // Clearing YouTube data removes results; such a search must run again.
            // An empty result is not kept either: trying again is what users expect.
            "SELECT id, created_at FROM searches
             WHERE query = ?1 AND filters = ?2 AND complete = 1 AND created_at > ?3
                 AND EXISTS (SELECT 1 FROM search_results WHERE search_id = searches.id)
             ORDER BY created_at DESC, id DESC LIMIT 1",
            params![query, filters, stamp(now - Duration::hours(REUSE_HOURS))],
            |row| {
                Ok(SavedSearch {
                    id: row.get(0)?,
                    created_at: row.get(1)?,
                })
            },
        )
        .optional()?)
}

pub fn search_video_ids(connection: &Connection, search: i64) -> Result<Vec<String>> {
    let mut statement = connection
        .prepare("SELECT video_id FROM search_results WHERE search_id = ?1 ORDER BY position")?;
    let ids = statement.query_map([search], |row| row.get(0))?;
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

/// Deletes YouTube data that reached 30 days. The user's work is not touched.
pub fn clean_up(connection: &mut Connection, now: DateTime<Utc>) -> Result<()> {
    let limit = stamp(now - Duration::days(KEEP_DAYS));
    let transaction = connection.transaction()?;
    for table in crate::db::YOUTUBE_TABLES {
        transaction.execute(
            &format!("DELETE FROM {table} WHERE fetched_at <= ?1"),
            [&limit],
        )?;
    }
    transaction.commit()?;
    Ok(())
}

/// Items behind the user's work that need a refresh before they expire.
pub fn due_for_refresh(
    connection: &Connection,
    kind: Kind,
    now: DateTime<Utc>,
) -> Result<Vec<String>> {
    let used = match kind {
        Kind::Videos => {
            "SELECT youtube_id FROM saved_items WHERE kind = 'video'
             UNION SELECT video_id FROM evidence
             UNION SELECT published_video_id FROM drafts WHERE published_video_id IS NOT NULL"
        }
        Kind::Channels => {
            "SELECT youtube_id FROM saved_items WHERE kind = 'channel'
             UNION SELECT channel_id FROM watchlist"
        }
    };
    let sql = format!(
        "SELECT id FROM {} WHERE fetched_at <= ?1 AND id IN ({used}) ORDER BY fetched_at",
        kind.table()
    );
    let mut statement = connection.prepare(&sql)?;
    let ids = statement.query_map([stamp(now - Duration::days(REFRESH_DAYS))], |row| {
        row.get(0)
    })?;
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

/// Protects against a flood of IDs from the UI.
pub fn check_ids(ids: &[String]) -> Result<()> {
    check_many_ids(ids, 500)
}

pub fn check_many_ids(ids: &[String], most: usize) -> Result<()> {
    let valid = |id: &String| {
        (1..=64).contains(&id.len())
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    };
    if ids.len() > most || !ids.iter().all(valid) {
        return Err(AppError::new("invalid_request", "bad list of IDs"));
    }
    Ok(())
}
