use std::sync::Mutex;

use chrono::Duration as Days;
use httpmock::prelude::*;
use httpmock::Mock;
use serde_json::json;
use tempfile::TempDir;

use super::*;
use crate::db;
use crate::secrets::tests::with_test_keychain;
use crate::settings;

struct Fake {
    app: App,
    server: MockServer,
    _folder: TempDir,
}

impl Fake {
    async fn start() -> Self {
        let folder = tempfile::tempdir().unwrap();
        let server = MockServer::start_async().await;
        let mut app = App::with_secrets(folder.path().to_path_buf(), with_test_keychain());
        app.youtube_url = server.base_url();
        app.retry_wait = Duration::ZERO;
        app.secrets
            .save(YOUTUBE, &Key::parse("KEY").unwrap(), false)
            .unwrap();
        Self {
            app,
            server,
            _folder: folder,
        }
    }

    async fn page(&self, token: Option<&str>, ids: &[&str], next: Option<&str>) -> Mock<'_> {
        let items: Vec<_> = ids
            .iter()
            .map(|id| json!({ "id": { "videoId": id } }))
            .collect();
        let body = json!({ "items": items, "nextPageToken": next });
        self.server
            .mock_async(|when, then| {
                let when = when.path("/search").query_param("q", "roman roads");
                match token {
                    Some(token) => when.query_param("pageToken", token),
                    None => when.query_param_missing("pageToken"),
                };
                then.status(200).json_body(body);
            })
            .await
    }

    async fn answer(&self, path: &'static str, status: u16, body: Value) -> Mock<'_> {
        self.server
            .mock_async(|when, then| {
                when.path(path);
                then.status(status).json_body(body);
            })
            .await
    }

    async fn details(&self, ids: &[&str]) -> (Mock<'_>, Mock<'_>) {
        let videos: Vec<_> = ids.iter().map(|id| video(id)).collect();
        (
            self.answer("/videos", 200, json!({ "items": videos }))
                .await,
            self.answer("/channels", 200, json!({ "items": [channel()] }))
                .await,
        )
    }

    async fn search(&self, pages: u32, refresh: bool) -> Result<SearchResult> {
        let token = CancellationToken::new();
        self.app
            .search(
                "  roman   roads ",
                &filters(pages),
                refresh,
                None,
                &Run::new(&token, &|_| ()),
            )
            .await
    }

    fn used(&self) -> (u32, u32) {
        let usage = quota::usage(&self.app.db().unwrap(), Utc::now()).unwrap();
        (usage.searches, usage.units)
    }

    fn sql(&self, sql: &str) {
        self.app.db().unwrap().execute_batch(sql).unwrap();
    }

    fn count(&self, table: &str) -> i64 {
        let sql = format!("SELECT count(*) FROM {table}");
        let connection = self.app.db().unwrap();
        connection.query_row(&sql, [], |row| row.get(0)).unwrap()
    }

    /// Makes all stored YouTube data look this old.
    fn age(&self, days: i64) {
        let then = cache::stamp(Utc::now() - Days::days(days));
        for table in db::YOUTUBE_TABLES {
            self.sql(&format!("UPDATE {table} SET fetched_at = '{then}'"));
        }
        self.sql(&format!("UPDATE searches SET created_at = '{then}'"));
    }
}

fn filters(pages: u32) -> SearchFilters {
    serde_json::from_value(json!({ "pages": pages })).unwrap()
}

fn video(id: &str) -> Value {
    json!({
        "id": id,
        "snippet": { "channelId": "c1", "title": format!("Video {id}") },
        "statistics": { "viewCount": "10" },
    })
}

fn channel() -> Value {
    json!({
        "id": "c1",
        "snippet": { "title": "History", "customUrl": "@history" },
        "contentDetails": { "relatedPlaylists": { "uploads": "UU1" } },
    })
}

fn ids(videos: &[Stored<Video>]) -> Vec<&str> {
    videos.iter().map(|v| &*v.item.id).collect()
}

fn refusal(reason: &str) -> Value {
    json!({ "error": { "errors": [{ "reason": reason }] } })
}

#[tokio::test]
async fn a_search_collects_everything_once() {
    let fake = Fake::start().await;
    fake.page(None, &["a", "b"], Some("P2")).await;
    fake.page(Some("P2"), &["b", "gone", "c"], None).await;
    // Another order, and one video that no longer exists.
    fake.details(&["c", "a", "b"]).await;

    let steps = Mutex::new(Vec::new());
    let token = CancellationToken::new();
    let report = |p: Progress| steps.lock().unwrap().push(p.step);
    let run = Run::new(&token, &report);
    let estimate = fake
        .app
        .estimate_search("roman roads", &filters(5), false)
        .unwrap();
    assert_eq!((estimate.searches, estimate.units), (5, 10));
    let result = fake
        .app
        .search("roman roads", &filters(5), false, None, &run)
        .await
        .unwrap();

    assert_eq!(ids(&result.details.videos), ["a", "b", "c"]);
    assert_eq!(result.details.channels.len(), 1);
    assert_eq!((result.reused, result.incomplete), (false, None));
    // YouTube had only two pages.
    assert_eq!(fake.used(), (2, 2));
    assert_eq!(
        *steps.lock().unwrap(),
        [
            Step::Searching,
            Step::Searching,
            Step::Videos,
            Step::Channels
        ]
    );
}

#[tokio::test]
async fn the_same_search_is_reused_for_a_day() {
    let fake = Fake::start().await;
    fake.page(None, &["a"], None).await;
    fake.details(&["a"]).await;
    fake.search(1, false).await.unwrap();
    assert_eq!(fake.used(), (1, 2));

    let estimate = fake
        .app
        .estimate_search("roman roads", &filters(1), false)
        .unwrap();
    assert_eq!((estimate.searches, estimate.units), (0, 0));
    let again = fake.search(1, false).await.unwrap();
    assert!(again.reused);
    assert_eq!(ids(&again.details.videos), ["a"]);
    assert_eq!(fake.used(), (1, 2));

    // Refresh, other filters, and the next day each search again.
    assert!(!fake.search(1, true).await.unwrap().reused);
    assert_eq!(fake.used(), (2, 4));
    assert!(!fake.search(2, false).await.unwrap().reused);
    fake.age(2);
    assert!(!fake.search(1, false).await.unwrap().reused);
}

#[tokio::test]
async fn finished_quota_is_not_retried_and_keeps_earlier_pages() {
    let fake = Fake::start().await;
    fake.page(None, &["a"], Some("P2")).await;
    let refused = fake
        .server
        .mock_async(|when, then| {
            when.path("/search").query_param("pageToken", "P2");
            then.status(403).json_body(refusal("quotaExceeded"));
        })
        .await;
    fake.details(&["a"]).await;

    let result = fake.search(3, false).await.unwrap();
    assert_eq!(ids(&result.details.videos), ["a"]);
    assert_eq!(result.incomplete, Some("quota_finished"));
    assert_eq!(refused.calls_async().await, 1);
    // An incomplete search is not used again.
    assert!(!fake.search(3, false).await.unwrap().reused);
}

#[tokio::test]
async fn the_users_own_limit_stops_before_sending() {
    let fake = Fake::start().await;
    let search = fake.page(None, &["a"], None).await;
    settings::set(&fake.app.db().unwrap(), "search_limit", "0").unwrap();
    let error = fake.search(1, false).await.unwrap_err();
    assert_eq!(error.code, "quota_own_limit");
    assert_eq!(search.calls_async().await, 0);
    assert_eq!(fake.used(), (0, 0));
}

#[tokio::test]
async fn a_short_problem_is_retried_and_each_try_counts() {
    let fake = Fake::start().await;
    let down = fake.answer("/search", 503, json!({})).await;
    let error = fake.search(1, false).await.unwrap_err();
    assert_eq!(error.code, "service_down");
    assert_eq!(down.calls_async().await, 3);
    assert_eq!(fake.used(), (3, 0));
}

#[tokio::test]
async fn a_problem_with_details_does_not_waste_the_search() {
    let fake = Fake::start().await;
    fake.page(None, &["a"], None).await;
    let broken = fake
        .answer("/videos", 400, refusal("API_KEY_INVALID"))
        .await;
    assert!(fake.search(1, false).await.is_err());
    broken.delete_async().await;
    fake.details(&["a"]).await;

    let result = fake.search(1, false).await.unwrap();
    assert!(result.reused);
    assert_eq!(ids(&result.details.videos), ["a"]);
    assert_eq!(fake.used().0, 1);
}

#[tokio::test]
async fn cancel_stops_a_waiting_request() {
    let fake = Fake::start().await;
    fake.server
        .mock_async(|when, then| {
            when.path("/search");
            then.status(200)
                .delay(Duration::from_secs(20))
                .json_body(json!({ "items": [] }));
        })
        .await;
    let token = CancellationToken::new();
    let started = std::time::Instant::now();
    let filters = filters(1);
    let run = Run::new(&token, &|_| ());
    let (result, ()) = tokio::join!(
        fake.app.search("roman roads", &filters, false, None, &run),
        async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            token.cancel();
        }
    );
    assert_eq!(result.unwrap_err().code, "cancelled");
    assert!(started.elapsed() < Duration::from_secs(5));
    assert_eq!(fake.count("searches"), 0);
    // It may have reached Google, so it counts.
    assert_eq!(fake.used(), (1, 0));
}

#[tokio::test]
async fn bad_input_costs_nothing() {
    let fake = Fake::start().await;
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());
    let long = "x".repeat(201);
    for query in ["   ", &long] {
        let error = fake.app.search(query, &filters(1), false, None, &run).await;
        assert_eq!(error.unwrap_err().code, "search_text");
    }
    assert!(fake.app.uploads("@history", 51, &run).await.is_err());
    assert_eq!(fake.used(), (0, 0));
}

#[tokio::test]
async fn uploads_come_from_the_playlist_without_a_search() {
    let fake = Fake::start().await;
    fake.details(&["a", "b"]).await;
    let list: Vec<_> = ["b", "a", "private"]
        .iter()
        .map(|id| json!({ "contentDetails": { "videoId": id } }))
        .collect();
    fake.server
        .mock_async(|when, then| {
            when.path("/playlistItems").query_param("playlistId", "UU1");
            then.status(200).json_body(json!({ "items": list }));
        })
        .await;
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());
    let uploads = fake.app.uploads("@history", 50, &run).await.unwrap();
    assert_eq!(uploads.channel.item.title, "History");
    assert_eq!(ids(&uploads.videos), ["b", "a"]);
    assert_eq!(fake.used(), (0, 3));
}

#[tokio::test]
async fn channels_without_videos_and_unknown_channels() {
    let fake = Fake::start().await;
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());
    let known = fake
        .answer("/channels", 200, json!({ "items": [channel()] }))
        .await;
    fake.answer("/playlistItems", 404, refusal("playlistNotFound"))
        .await;
    let uploads = fake.app.uploads("@history", 50, &run).await.unwrap();
    assert!(uploads.videos.is_empty());

    known.delete_async().await;
    fake.answer(
        "/channels",
        200,
        json!({ "pageInfo": { "totalResults": 0 } }),
    )
    .await;
    let error = fake.app.uploads("@nobody", 50, &run).await.unwrap_err();
    assert_eq!(error.code, "channel_not_found");
}

#[tokio::test]
async fn old_data_is_deleted_and_the_users_work_stays() {
    let fake = Fake::start().await;
    fake.page(None, &["a", "b"], None).await;
    let mocks = fake.details(&["a", "b"]).await;
    fake.search(1, false).await.unwrap();
    fake.sql("INSERT INTO saved_items (kind, youtube_id, note) VALUES ('video', 'a', 'mine')");

    // Day 29: saved data is refreshed, the rest is left.
    fake.age(29);
    fake.app.maintain().await.unwrap();
    assert_eq!(mocks.0.calls_async().await, 2);
    assert_eq!(fake.count("videos"), 2);

    // Two days later only the refreshed video is young enough.
    fake.sql(&format!(
        "UPDATE videos SET fetched_at = '{}' WHERE id = 'b'",
        cache::stamp(Utc::now() - Days::days(31))
    ));
    fake.app.maintain().await.unwrap();
    assert_eq!(fake.count("videos"), 1);

    // Without a working key the limit still holds.
    fake.app.secrets.delete(YOUTUBE).unwrap();
    fake.age(30);
    assert_eq!(fake.app.maintain().await.unwrap_err().code, "key_missing");
    for table in db::YOUTUBE_TABLES {
        assert_eq!(fake.count(table), 0, "{table}");
    }
    assert_eq!(fake.count("saved_items"), 1);
    assert_eq!(fake.count("searches"), 1);
}

#[tokio::test]
async fn old_data_is_gone_as_soon_as_the_app_opens() {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().to_path_buf();
    db::open(&path.join("openniche.db"))
        .unwrap()
        .execute(
            "INSERT INTO videos (id, channel_id, title, fetched_at)
             VALUES ('v', 'c', 'Old', '2026-01-01T00:00:00Z')",
            [],
        )
        .unwrap();
    let app = App::with_secrets(path, with_test_keychain());
    assert!(cache::videos(&app.db().unwrap(), &["v".into()])
        .unwrap()
        .is_empty());
}

#[tokio::test]
async fn a_strange_answer_does_not_delete_saved_details() {
    let fake = Fake::start().await;
    fake.page(None, &["a"], None).await;
    let good = fake.details(&["a"]).await;
    fake.search(1, false).await.unwrap();
    good.0.delete_async().await;
    fake.answer("/videos", 200, json!({ "unexpected": true }))
        .await;
    assert!(fake.search(1, true).await.is_err());
    assert_eq!(fake.count("videos"), 1);
}

#[tokio::test]
async fn followed_channels_report_new_uploads_and_changed_titles() {
    let fake = Fake::start().await;
    fake.sql("INSERT INTO watchlist (channel_id) VALUES ('c1'), ('gone')");
    let channels = fake
        .answer("/channels", 200, json!({ "items": [channel()] }))
        .await;
    let list = |ids: &[&str]| {
        let items: Vec<_> = ids
            .iter()
            .map(|id| json!({ "contentDetails": { "videoId": id } }))
            .collect();
        json!({ "items": items })
    };
    let details = |title: &str, ids: &[&str]| {
        let items: Vec<_> = ids
            .iter()
            .map(|id| {
                let published = if *id == "new" {
                    "2999-01-01"
                } else {
                    "2020-01-01"
                };
                json!({ "id": id, "snippet": { "channelId": "c1", "title": title,
                    "publishedAt": format!("{published}T00:00:00Z") } })
            })
            .collect();
        json!({ "items": items })
    };
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());
    let ids = ["c1".to_string(), "gone".to_string()];

    let first_list = fake.answer("/playlistItems", 200, list(&["a"])).await;
    let first = fake.answer("/videos", 200, details("Old", &["a"])).await;
    let checked = fake.app.check_channels(&ids, &run).await.unwrap();
    // The first check only takes note. The missing channel does not stop it.
    assert_eq!((checked.checked, checked.alerts), (1, 0));
    assert_eq!(checked.failed, [("gone".to_string(), "channel_not_found")]);
    first_list.delete_async().await;
    first.delete_async().await;

    // "older" was published long ago, so it is not news.
    let all = ["new", "older", "a"];
    fake.answer("/playlistItems", 200, list(&all)).await;
    fake.answer("/videos", 200, details("New", &all)).await;
    let checked = fake.app.check_channels(&ids, &run).await.unwrap();
    assert_eq!(checked.alerts, 2);
    let alerts = crate::records::list(&fake.app.db().unwrap(), "alerts", None).unwrap();
    let mut kinds: Vec<_> = alerts
        .iter()
        .map(|a| (a["kind"].clone(), a["old_title"].clone()))
        .collect();
    kinds.sort_by_key(|k| k.0.to_string());
    assert_eq!(
        kinds,
        [
            (json!("title"), json!("Old")),
            (json!("upload"), json!(null))
        ]
    );
    assert_eq!(channels.calls_async().await, 2);
}

#[tokio::test]
async fn a_followed_search_reports_only_new_videos() {
    let fake = Fake::start().await;
    let first = fake.page(None, &["a"], None).await;
    fake.details(&["a", "b"]).await;
    let search = fake.search(1, false).await.unwrap().search_id;
    fake.sql("UPDATE searches SET watch = 1");
    assert_eq!(fake.app.check_followed().await.unwrap(), 0);
    assert_eq!(first.calls_async().await, 1);

    first.delete_async().await;
    fake.page(None, &["b", "a"], None).await;
    fake.age(2);
    assert_eq!(fake.app.check_followed().await.unwrap(), 1);
    assert_eq!(fake.count("searches"), 1);
    let known = cache::search_video_ids(&fake.app.db().unwrap(), search).unwrap();
    assert_eq!(known, ["a", "b"]);
    assert_eq!(fake.app.check_followed().await.unwrap(), 0);
}

#[tokio::test]
async fn comments_come_without_authors_and_can_be_off() {
    let fake = Fake::start().await;
    fake.server
        .mock_async(|when, then| {
            when.path("/commentThreads").query_param("videoId", "a");
            then.status(200).json_body(json!({ "items": [{
                "id": "c", "snippet": { "topLevelComment": { "snippet": {
                    "textOriginal": "Why?", "likeCount": 3, "authorDisplayName": "SOMEONE",
                }}},
            }]}));
        })
        .await;
    fake.server
        .mock_async(|when, then| {
            when.path("/commentThreads").query_param("videoId", "off");
            then.status(403).json_body(refusal("commentsDisabled"));
        })
        .await;
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());
    let videos = ["a".to_string(), "off".to_string()];
    for _ in 0..2 {
        let found = fake.app.comments(&videos, &run).await.unwrap();
        assert_eq!(found.unavailable, ["off"]);
        assert_eq!(found.comments[0].likes, Some(3));
        let text = serde_json::to_string(&found).unwrap();
        assert!(!text.contains("SOMEONE"));
    }
    // The comments of "a" were used again.
    assert_eq!(fake.used(), (0, 3));
}

#[tokio::test]
async fn a_project_keeps_its_searches_and_history_needs_analytics() {
    let fake = Fake::start().await;
    fake.page(None, &["a", "b"], None).await;
    fake.details(&["a", "b"]).await;
    fake.sql("INSERT INTO projects (id, name) VALUES (1, 'One'), (2, 'Two')");
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());
    for project in [1, 2, 2] {
        fake.app
            .search("roman roads", &filters(1), false, Some(project), &run)
            .await
            .unwrap();
    }
    assert_eq!(fake.used().0, 1);
    for project in [1, 2] {
        let ids = cache::project_video_ids(&fake.app.db().unwrap(), project).unwrap();
        assert_eq!(ids, ["a", "b"]);
    }
    assert_eq!(fake.count("stats_history"), 0);

    settings::set(&fake.app.db().unwrap(), "analytics", "on").unwrap();
    fake.search(1, true).await.unwrap();
    fake.search(1, true).await.unwrap();
    let moments = cache::history(&fake.app.db().unwrap(), "a").unwrap();
    assert_eq!((moments.len(), moments[0].views), (1, Some(10)));
}

#[tokio::test]
async fn finds_similar_loaded_videos() {
    let fake = Fake::start().await;
    fake.sql(
        "INSERT INTO videos (id, channel_id, title, description, fetched_at) VALUES
         ('t', 'c', 'Roman roads explained', '', '2999-01-01T00:00:00Z'),
         ('d', 'c', 'Bread', 'Sold next to roman roads', '2999-01-01T00:00:00Z'),
         ('x', 'c', 'Cats', '', '2999-01-01T00:00:00Z')",
    );
    let connection = fake.app.db().unwrap();
    let find = |text: &str| cache::matching(&connection, text, 10).unwrap();
    assert_eq!(find("How were ROMAN roads built?"), ["t", "d"]);
    assert!(find("\" OR * NEAR( -").is_empty());
}

/// Uses the key saved in the app: 2 searches and about 6 units.
/// Run it with `npm run test:live`.
#[tokio::test]
#[ignore = "uses the real key and quota"]
async fn live_youtube() {
    let folder = tempfile::tempdir().unwrap();
    let app = App::open(folder.path().to_path_buf());
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());

    let result = app
        .search("roman roads", &filters(2), false, None, &run)
        .await;
    let result = result.unwrap_or_else(|error| panic!("search: {}", error.code));
    let videos = &result.details.videos;
    println!(
        "search: {} videos from {} channels, incomplete: {:?}",
        videos.len(),
        result.details.channels.len(),
        result.incomplete
    );
    assert!(videos.len() > 20);
    assert!(videos.iter().filter(|v| v.item.views.is_some()).count() > 20);
    assert!(videos.iter().any(|v| v.item.duration_seconds.is_some()));

    let uploads = app.uploads("@YouTube", 50, &run).await;
    let uploads = uploads.unwrap_or_else(|error| panic!("uploads: {}", error.code));
    println!("uploads: {} videos", uploads.videos.len());
    assert!(uploads.videos.len() > 20);

    let used = quota::usage(&app.db().unwrap(), Utc::now()).unwrap();
    println!("used: {} searches, {} units", used.searches, used.units);
    assert_eq!(used.searches, 2);
    assert!(used.units <= 8);
}

/// 10,000 saved videos must stay quick. Run it with
/// `cargo test --release speed -- --ignored --nocapture`.
#[tokio::test]
#[ignore = "a measurement, not a check"]
async fn speed_with_many_videos() {
    let fake = Fake::start().await;
    fake.sql(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000)
         INSERT INTO videos (id, channel_id, title, description, fetched_at)
         SELECT 'v' || i, 'c' || (i % 500), 'Video about roads number ' || i,
                hex(randomblob(400)), '2999-01-01T00:00:00Z' FROM n;
         INSERT INTO saved_items (kind, youtube_id) SELECT 'video', id FROM videos;",
    );
    let ids: Vec<String> = (1..=10_000).map(|i| format!("v{i}")).collect();
    let connection = fake.app.db().unwrap();
    let time = |name: &str, work: &dyn Fn()| {
        let start = std::time::Instant::now();
        work();
        println!("{name}: {:?}", start.elapsed());
    };
    time("list saved items", &|| {
        crate::records::list(&connection, "saved_items", None).unwrap();
    });
    time("load details", &|| {
        let videos = cache::videos(&connection, &ids).unwrap();
        println!(
            "  {} KB",
            serde_json::to_string(&videos).unwrap().len() / 1000
        );
    });
    time("find similar", &|| {
        cache::matching(&connection, "roads number 77", 60).unwrap();
    });
}
