//! Checks followed channels and searches, and writes alerts.

use std::collections::HashMap;

use chrono::{DateTime, Duration, Local, Timelike, Utc};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;
use tokio_util::sync::CancellationToken;

use crate::cache::{self, Kind};
use crate::commands::App;
use crate::engine::{Progress, Run, Step};
use crate::error::Result;
use crate::settings;
use crate::youtube::SearchFilters;

const UPLOADS: usize = 50;

#[derive(Debug, Default, Serialize, PartialEq, Eq)]
pub struct Checked {
    pub checked: usize,
    /// Channel IDs with the error code. One problem does not stop the rest.
    pub failed: Vec<(String, &'static str)>,
    pub alerts: usize,
}

/// These stop everything, because the next request would fail as well.
fn stops_all(code: &str) -> bool {
    matches!(
        code,
        "cancelled"
            | "quota_finished"
            | "quota_own_limit"
            | "offline"
            | "key_missing"
            | "youtube_key_invalid"
            | "youtube_api_disabled"
            | "youtube_key_other_api"
            | "youtube_key_restricted"
    )
}

impl App {
    /// About 2 units for each channel.
    pub async fn check_channels(&self, ids: &[String], run: &Run<'_>) -> Result<Checked> {
        let mut result = Checked::default();
        self.load(Kind::Channels, ids, true, run).await?;
        for (index, id) in ids.iter().enumerate() {
            run.report(Progress {
                step: Step::Channels,
                done: index,
                total: ids.len(),
            });
            match self.check_channel(id, run).await {
                Ok(alerts) => {
                    result.checked += 1;
                    result.alerts += alerts;
                }
                Err(error) if stops_all(error.code) => return Err(error),
                Err(error) => result.failed.push((id.clone(), error.code)),
            }
        }
        Ok(result)
    }

    async fn check_channel(&self, id: &str, run: &Run<'_>) -> Result<usize> {
        let started = Utc::now();
        let videos = self.upload_ids(id, UPLOADS, run).await?;
        let titles = |app: &App| -> Result<HashMap<String, (String, Option<String>)>> {
            Ok(cache::videos(&*app.db()?, &videos)?
                .into_iter()
                .map(|v| (v.item.id, (v.item.title, v.item.published_at)))
                .collect())
        };
        let before = titles(self)?;
        self.load(Kind::Videos, &videos, true, run).await?;
        let after = titles(self)?;

        let connection = self.db()?;
        let last_check: Option<String> = connection.query_row(
            "SELECT max(checked_at) FROM watchlist WHERE channel_id = ?1",
            [id],
            |row| row.get(0),
        )?;
        let mut alerts = 0;
        for (video, (title, published)) in &after {
            match before.get(video) {
                Some((old, _)) if old != title => {
                    alert(&connection, "title", id, video, Some(old), None, started)?;
                    alerts += 1;
                }
                // The first check has nothing to compare with.
                None if last_check.is_some() && *published > last_check => {
                    alert(&connection, "upload", id, video, None, None, started)?;
                    alerts += 1;
                }
                _ => {}
            }
        }
        connection.execute(
            "UPDATE watchlist SET checked_at = ?2 WHERE channel_id = ?1",
            params![id, cache::stamp(started)],
        )?;
        Ok(alerts)
    }

    /// Runs a followed search again and reports videos that were not there before.
    async fn check_search(&self, id: i64, run: &Run<'_>) -> Result<usize> {
        let (query, filters): (String, String) = self.db()?.query_row(
            "SELECT query, filters FROM searches WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        let Ok(filters) = serde_json::from_str::<SearchFilters>(&filters) else {
            return Ok(0);
        };
        let known = cache::search_video_ids(&*self.db()?, id)?;
        // One page is enough for new videos, and searches are scarce.
        let filters = SearchFilters {
            pages: 1,
            ..filters
        };
        let result = self.search(&query, &filters, true, None, run).await?;

        let now = Utc::now();
        let mut connection = self.db()?;
        let transaction = connection.transaction()?;
        let mut alerts = 0;
        for video in &result.details.videos {
            let video = &video.item;
            if known.contains(&video.id) {
                continue;
            }
            // Without earlier results, everything would look new.
            if !known.is_empty() {
                alert(
                    &transaction,
                    "match",
                    &video.channel_id,
                    &video.id,
                    None,
                    Some(&query),
                    now,
                )?;
                alerts += 1;
            }
            transaction.execute(
                "INSERT OR IGNORE INTO search_results (search_id, position, video_id, fetched_at)
                 SELECT ?1, coalesce(max(position), 0) + 1, ?2, ?3
                 FROM search_results WHERE search_id = ?1",
                params![id, video.id, cache::stamp(now)],
            )?;
        }
        transaction.execute("DELETE FROM searches WHERE id = ?1", [result.search_id])?;
        transaction.execute(
            "UPDATE searches SET created_at = ?2 WHERE id = ?1",
            params![id, cache::stamp(now)],
        )?;
        transaction.commit()?;
        Ok(alerts)
    }

    /// What the user asked to check daily. Gives the number of new alerts.
    pub async fn check_followed(&self) -> Result<usize> {
        let token = CancellationToken::new();
        let run = Run::new(&token, &|_| ());
        let yesterday = cache::stamp(Utc::now() - Duration::hours(24));
        let channels: Vec<String> = {
            let connection = self.db()?;
            let mut statement = connection.prepare(
                "SELECT channel_id FROM watchlist
                 WHERE auto_refresh = 1 AND coalesce(checked_at, '') <= ?1",
            )?;
            let rows = statement.query_map([&yesterday], |row| row.get(0))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let searches: Vec<i64> = {
            let connection = self.db()?;
            let mut statement = connection
                .prepare("SELECT id FROM searches WHERE watch = 1 AND created_at <= ?1 LIMIT 20")?;
            let rows = statement.query_map([&yesterday], |row| row.get(0))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let mut alerts = 0;
        if !channels.is_empty() {
            alerts += self.check_channels(&channels, &run).await?.alerts;
        }
        for search in searches {
            alerts += self.check_search(search, &run).await?;
        }
        Ok(alerts)
    }

    fn may_notify(&self, hour: u32) -> Result<bool> {
        let connection = self.db()?;
        let from = settings::number(&connection, "quiet_from")?;
        let to = settings::number(&connection, "quiet_to")?;
        Ok(settings::get(&connection, "notifications")? == "on" && !is_quiet(hour, from, to))
    }
}

/// Quiet hours can pass midnight, such as 22 to 7. The same hour twice means none.
fn is_quiet(hour: u32, from: u32, to: u32) -> bool {
    if from <= to {
        (from..to).contains(&hour)
    } else {
        hour >= from || hour < to
    }
}

fn alert(
    connection: &Connection,
    kind: &str,
    channel: &str,
    video: &str,
    old_title: Option<&str>,
    query: Option<&str>,
    now: DateTime<Utc>,
) -> Result<()> {
    connection.execute(
        "INSERT INTO alerts (kind, channel_id, video_id, old_title, search_query, fetched_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![kind, channel, video, old_title, query, cache::stamp(now)],
    )?;
    Ok(())
}

/// Shows a desktop notification, unless the user turned them off or it is quiet time.
pub fn notify(handle: &AppHandle, app: &App, body: &str) -> Result<()> {
    if app.may_notify(Local::now().hour())? {
        // A system without notifications is not a problem: alerts stay in the app.
        let _ = handle
            .notification()
            .builder()
            .title("OpenNiche")
            .body(body)
            .show();
    }
    Ok(())
}

/// The text for new alerts, from the same file as all other text.
pub fn new_alerts_text(count: usize) -> String {
    let texts: serde_json::Value =
        serde_json::from_str(include_str!("../../src/locales/en.json")).unwrap_or_default();
    let key = if count == 1 {
        "newAlerts_one"
    } else {
        "newAlerts_other"
    };
    texts["notify"][key]
        .as_str()
        .unwrap_or("{{count}}")
        .replace("{{count}}", &count.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quiet_hours_can_pass_midnight() {
        for (hour, from, to, quiet) in [
            (23, 22, 7, true),
            (6, 22, 7, true),
            (7, 22, 7, false),
            (12, 22, 7, false),
            (13, 12, 14, true),
            (14, 12, 14, false),
            (5, 0, 0, false),
        ] {
            assert_eq!(is_quiet(hour, from, to), quiet, "{hour} in {from}-{to}");
        }
    }

    #[test]
    fn notification_text_is_translated_text() {
        assert!(new_alerts_text(3).contains('3'));
        assert!(!new_alerts_text(1).contains("{{"));
    }
}
