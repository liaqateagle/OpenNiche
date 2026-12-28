//! The YouTube Data API: which requests exist, what they cost, and how to read
//! the answers. `engine.rs` decides when to send them.

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use url::Url;

use crate::error::{AppError, Result};
use crate::net::{self, retryable, Response};
use crate::quota::Cost;
use crate::secrets::Key;

pub const BASE_URL: &str = "https://www.googleapis.com/youtube/v3";

/// The most IDs or results in one request.
pub const BATCH: usize = 50;

/// The only requests that the app can send. All of them just read public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Endpoint {
    Search,
    Videos,
    Channels,
    PlaylistItems,
    VideoCategories,
    CommentThreads,
}

impl Endpoint {
    fn path(self) -> &'static str {
        match self {
            Endpoint::Search => "search",
            Endpoint::Videos => "videos",
            Endpoint::Channels => "channels",
            Endpoint::PlaylistItems => "playlistItems",
            Endpoint::VideoCategories => "videoCategories",
            Endpoint::CommentThreads => "commentThreads",
        }
    }

    fn parts(self) -> &'static str {
        match self {
            Endpoint::Search | Endpoint::VideoCategories | Endpoint::CommentThreads => "snippet",
            Endpoint::Videos => "snippet,contentDetails,statistics,liveStreamingDetails",
            Endpoint::Channels => "snippet,contentDetails,statistics",
            Endpoint::PlaylistItems => "contentDetails",
        }
    }

    pub fn cost(self) -> Cost {
        match self {
            Endpoint::Search => Cost::Search,
            _ => Cost::Units(1),
        }
    }
}

/// One request, without any retry or quota count.
pub async fn get(
    client: &Client,
    base_url: &str,
    key: &Key,
    endpoint: Endpoint,
    parameters: &[(&str, String)],
) -> Result<Value> {
    let mut url = Url::parse(&format!("{base_url}/{}", endpoint.path()))
        .map_err(|_| AppError::new("unknown", "bad address"))?;
    url.query_pairs_mut()
        .append_pair("part", endpoint.parts())
        .extend_pairs(parameters);
    let request = client.get(url).header("X-Goog-Api-Key", key.expose());
    let response = net::send(request).await?;
    check(&response)?;
    Ok(response.body)
}

/// Turns Google's error into one of ours. Google's own text is never passed on.
fn check(response: &Response) -> Result<()> {
    let status = response.status.as_u16();
    if response.status.is_success() && response.body.is_object() {
        return Ok(());
    }
    let reasons = reasons(&response.body);
    let any = |names: &[&str]| reasons.iter().any(|reason| names.contains(reason));

    Err(
        if any(&[
            "API_KEY_INVALID",
            "API_KEY_EXPIRED",
            "keyInvalid",
            "keyExpired",
        ]) {
            AppError::new("youtube_key_invalid", "key refused")
        } else if any(&["SERVICE_DISABLED", "accessNotConfigured"]) {
            AppError::new("youtube_api_disabled", "API not enabled")
        } else if any(&["API_KEY_SERVICE_BLOCKED"]) {
            AppError::new("youtube_key_other_api", "key limited to other APIs")
        } else if any(&[
            "API_KEY_HTTP_REFERRER_BLOCKED",
            "API_KEY_IP_ADDRESS_BLOCKED",
            "API_KEY_ANDROID_APP_BLOCKED",
            "API_KEY_IOS_APP_BLOCKED",
            "ipRefererBlocked",
        ]) {
            AppError::new("youtube_key_restricted", "key limited to other places")
        } else if any(&["quotaExceeded", "dailyLimitExceeded"]) {
            AppError::new("quota_finished", "daily quota used")
        } else if any(&["commentsDisabled"]) {
            AppError::new("comments_off", "comments are off")
        } else if status == 404 {
            AppError::new("youtube_not_found", "status 404")
        } else if status == 429 || any(&["rateLimitExceeded", "userRateLimitExceeded"]) {
            retryable("rate_limited", "too many requests")
        } else if status >= 500 {
            retryable("service_down", format!("status {status}"))
        } else {
            AppError::new("youtube_refused", format!("status {status}"))
        },
    )
}

/// Google puts the reason in `errors[].reason`, `details[].reason`, or both.
fn reasons(body: &Value) -> Vec<&str> {
    ["errors", "details"]
        .iter()
        .filter_map(|list| body["error"][list].as_array())
        .flatten()
        .filter_map(|item| item["reason"].as_str())
        .collect()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    pub id: String,
    pub channel_id: String,
    pub title: String,
    pub description: String,
    pub tags: Vec<String>,
    pub thumbnail_url: Option<String>,
    pub published_at: Option<String>,
    pub duration_seconds: Option<i64>,
    pub language: Option<String>,
    /// `live`, `upcoming`, or `ended` for a finished live stream or premiere.
    pub live_status: Option<String>,
    /// Counts are `None` when YouTube does not show them. That is not zero.
    pub views: Option<i64>,
    pub likes: Option<i64>,
    pub comments: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Channel {
    pub id: String,
    pub handle: Option<String>,
    pub title: String,
    pub description: String,
    pub thumbnail_url: Option<String>,
    pub country: Option<String>,
    pub created_at: Option<String>,
    /// `None` when the channel hides it.
    pub subscribers: Option<i64>,
    pub views: Option<i64>,
    pub video_count: Option<i64>,
    #[serde(skip)]
    pub uploads_playlist: Option<String>,
}

fn items(body: &Value) -> impl Iterator<Item = &Value> {
    body["items"].as_array().into_iter().flatten()
}

fn text(value: &Value) -> Option<String> {
    value.as_str().filter(|t| !t.is_empty()).map(String::from)
}

/// YouTube sends counts as text.
fn count(value: &Value) -> Option<i64> {
    value.as_str()?.parse().ok().filter(|n| *n >= 0)
}

fn thumbnail(snippet: &Value) -> Option<String> {
    ["medium", "high", "default"]
        .iter()
        .find_map(|size| text(&snippet["thumbnails"][size]["url"]))
        .filter(|url| url.starts_with("https://"))
}

pub fn next_page(body: &Value) -> Option<String> {
    text(&body["nextPageToken"])
}

pub fn read_search(body: &Value) -> Vec<String> {
    items(body)
        .filter_map(|item| text(&item["id"]["videoId"]))
        .collect()
}

pub fn read_playlist(body: &Value) -> Vec<String> {
    items(body)
        .filter_map(|item| text(&item["contentDetails"]["videoId"]))
        .collect()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Comment {
    pub id: String,
    pub video_id: String,
    pub text: String,
    pub likes: Option<i64>,
}

/// The author is left out: nobody needs it here.
pub fn read_comments(body: &Value, video: &str) -> Vec<Comment> {
    items(body)
        .filter_map(|item| {
            let snippet = &item["snippet"]["topLevelComment"]["snippet"];
            Some(Comment {
                id: text(&item["id"])?,
                video_id: video.to_string(),
                text: text(&snippet["textOriginal"]).or_else(|| text(&snippet["textDisplay"]))?,
                likes: snippet["likeCount"].as_i64(),
            })
        })
        .collect()
}

/// Items without an ID, channel or title are unusable and left out.
pub fn read_videos(body: &Value) -> Vec<Video> {
    items(body)
        .filter_map(|item| {
            let snippet = &item["snippet"];
            let counts = &item["statistics"];
            let live_status = match snippet["liveBroadcastContent"].as_str() {
                Some(status @ ("live" | "upcoming")) => Some(status.to_string()),
                _ if item["liveStreamingDetails"].is_object() => Some("ended".to_string()),
                _ => None,
            };
            Some(Video {
                id: text(&item["id"])?,
                channel_id: text(&snippet["channelId"])?,
                title: text(&snippet["title"])?,
                description: text(&snippet["description"]).unwrap_or_default(),
                tags: snippet["tags"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(text)
                    .collect(),
                thumbnail_url: thumbnail(snippet),
                published_at: text(&snippet["publishedAt"]),
                duration_seconds: item["contentDetails"]["duration"]
                    .as_str()
                    .and_then(seconds)
                    // A running or planned stream has a length of 0.
                    .filter(|seconds| *seconds > 0),
                language: text(&snippet["defaultAudioLanguage"])
                    .or_else(|| text(&snippet["defaultLanguage"])),
                live_status,
                views: count(&counts["viewCount"]),
                likes: count(&counts["likeCount"]),
                comments: count(&counts["commentCount"]),
            })
        })
        .collect()
}

pub fn read_channels(body: &Value) -> Vec<Channel> {
    items(body)
        .filter_map(|item| {
            let snippet = &item["snippet"];
            let counts = &item["statistics"];
            let hidden = counts["hiddenSubscriberCount"].as_bool() == Some(true);
            Some(Channel {
                id: text(&item["id"])?,
                handle: text(&snippet["customUrl"]),
                title: text(&snippet["title"])?,
                description: text(&snippet["description"]).unwrap_or_default(),
                thumbnail_url: thumbnail(snippet),
                country: text(&snippet["country"]),
                created_at: text(&snippet["publishedAt"]),
                subscribers: count(&counts["subscriberCount"]).filter(|_| !hidden),
                views: count(&counts["viewCount"]),
                video_count: count(&counts["videoCount"]),
                uploads_playlist: text(&item["contentDetails"]["relatedPlaylists"]["uploads"]),
            })
        })
        .collect()
}

/// Reads a length such as `PT1H2M3S` or `P1DT2H`.
fn seconds(text: &str) -> Option<i64> {
    let mut total = 0;
    let mut number = String::new();
    for c in text.strip_prefix('P')?.chars() {
        let unit = match c {
            '0'..='9' => {
                number.push(c);
                continue;
            }
            'T' => continue,
            'W' => 604_800,
            'D' => 86_400,
            'H' => 3_600,
            'M' => 60,
            'S' => 1,
            _ => return None,
        };
        let amount: i64 = std::mem::take(&mut number).parse().ok()?;
        total += amount.checked_mul(unit)?;
    }
    number.is_empty().then_some(total)
}

/// What to search for. Also the key for using a search again, so relative
/// dates stay relative here.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SearchFilters {
    #[serde(default)]
    pub order: Order,
    #[serde(default)]
    pub length: Length,
    /// Published in the last days.
    pub within_days: Option<u32>,
    /// Dates such as `2026-01-31`, used when `within_days` is not set.
    pub after: Option<chrono::NaiveDate>,
    pub before: Option<chrono::NaiveDate>,
    /// Two letters, such as `PK`.
    pub region: Option<String>,
    /// Such as `ur` or `zh-Hans`.
    pub language: Option<String>,
    pub pages: u32,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Order {
    #[default]
    Relevance,
    Date,
    Views,
}

/// YouTube's own groups: under 4 minutes, 4 to 20, and over 20.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Length {
    #[default]
    Any,
    Short,
    Medium,
    Long,
}

pub const MAX_PAGES: u32 = 5;

impl SearchFilters {
    pub fn check(&self) -> Result<()> {
        let letters = |text: &str| text.bytes().all(|b| b.is_ascii_alphabetic() || b == b'-');
        let region = self
            .region
            .as_ref()
            .is_none_or(|r| r.len() == 2 && letters(r));
        let language = self
            .language
            .as_ref()
            .is_none_or(|l| (2..=10).contains(&l.len()) && letters(l));
        let days = self.within_days.is_none_or(|d| (1..=36_500).contains(&d));
        let dates = match (self.after, self.before) {
            (Some(after), Some(before)) => after < before,
            _ => true,
        };
        if region && language && days && dates && (1..=MAX_PAGES).contains(&self.pages) {
            Ok(())
        } else {
            Err(AppError::new("invalid_request", "filter not allowed"))
        }
    }

    pub fn parameters(
        &self,
        query: &str,
        now: chrono::DateTime<chrono::Utc>,
    ) -> Vec<(&'static str, String)> {
        let midnight = |date: chrono::NaiveDate| format!("{date}T00:00:00Z");
        let after = match self.within_days {
            Some(days) => Some(crate::cache::stamp(
                now - chrono::Duration::days(i64::from(days)),
            )),
            None => self.after.map(midnight),
        };
        let before = self
            .before
            .filter(|_| self.within_days.is_none())
            .map(midnight);
        let order = match self.order {
            Order::Relevance => "relevance",
            Order::Date => "date",
            Order::Views => "viewCount",
        };
        let length = match self.length {
            Length::Any => None,
            Length::Short => Some("short"),
            Length::Medium => Some("medium"),
            Length::Long => Some("long"),
        };
        let mut parameters = vec![
            ("q", query.to_string()),
            ("type", "video".to_string()),
            ("maxResults", BATCH.to_string()),
            ("order", order.to_string()),
        ];
        parameters.extend(
            [
                ("publishedAfter", after),
                ("publishedBefore", before),
                ("videoDuration", length.map(String::from)),
                ("regionCode", self.region.clone()),
                ("relevanceLanguage", self.language.clone()),
            ]
            .into_iter()
            .filter_map(|(name, value)| Some((name, value?))),
        );
        parameters
    }
}

/// How the user named a channel.
#[derive(Debug, PartialEq, Eq)]
pub enum ChannelName {
    Id(String),
    Handle(String),
    /// Old addresses such as youtube.com/user/name.
    User(String),
}

impl ChannelName {
    pub fn parse(input: &str) -> Result<Self> {
        let error = || AppError::new("channel_name", "not a channel");
        let input = input.trim();
        if let Some(name) = Self::simple(input) {
            return Ok(name);
        }
        let address = if input.contains("://") {
            input.to_string()
        } else {
            format!("https://{input}")
        };
        let url = Url::parse(&address).map_err(|_| error())?;
        let host = url.host_str().unwrap_or_default();
        if host != "youtube.com" && !host.ends_with(".youtube.com") {
            return Err(error());
        }
        // Handles can hold letters of any language, which addresses encode.
        let parts: Vec<String> = url
            .path_segments()
            .into_iter()
            .flatten()
            .map(|part| {
                url::form_urlencoded::parse(part.replace('+', "%2B").as_bytes())
                    .map(|(name, _)| name.into_owned())
                    .collect()
            })
            .collect();
        match parts.iter().map(String::as_str).collect::<Vec<_>>()[..] {
            ["channel", id, ..] => Self::simple(id).filter(|n| matches!(n, Self::Id(_))),
            ["user", name, ..] if !name.is_empty() => Some(Self::User(name.to_string())),
            [handle, ..] if handle.starts_with('@') => Self::simple(handle),
            _ => None,
        }
        .ok_or_else(error)
    }

    fn simple(text: &str) -> Option<Self> {
        if let Some(handle) = text.strip_prefix('@') {
            let valid = (1..=100).contains(&handle.chars().count())
                && !handle.contains(|c: char| c.is_whitespace() || "/?#&@".contains(c));
            return valid.then(|| Self::Handle(text.to_string()));
        }
        let valid = text.len() == 24
            && text.starts_with("UC")
            && text
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
        valid.then(|| Self::Id(text.to_string()))
    }

    pub fn parameter(&self) -> (&'static str, String) {
        match self {
            Self::Id(id) => ("id", id.clone()),
            Self::Handle(handle) => ("forHandle", handle.clone()),
            Self::User(name) => ("forUsername", name.clone()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use httpmock::prelude::*;
    use serde_json::json;

    async fn test_with(status: u16, body: Value) -> Result<()> {
        let server = MockServer::start_async().await;
        let mock = server
            .mock_async(|when, then| {
                when.method(GET)
                    .path("/videoCategories")
                    .header("x-goog-api-key", "SECRET");
                then.status(status).json_body(body);
            })
            .await;
        let key = Key::parse("SECRET").unwrap();
        let result = get(
            &net::client(),
            &server.base_url(),
            &key,
            Endpoint::VideoCategories,
            &[("id", "1".into())],
        )
        .await
        .map(|_| ());
        mock.assert_async().await;
        result
    }

    #[tokio::test]
    async fn accepts_a_working_key() {
        test_with(200, json!({ "items": [] })).await.unwrap();
    }

    #[tokio::test]
    async fn explains_each_refusal_without_repeating_googles_text() {
        for (status, old, new, code) in [
            (400, "badRequest", "API_KEY_INVALID", "youtube_key_invalid"),
            (
                403,
                "accessNotConfigured",
                "SERVICE_DISABLED",
                "youtube_api_disabled",
            ),
            (
                403,
                "forbidden",
                "API_KEY_SERVICE_BLOCKED",
                "youtube_key_other_api",
            ),
            (
                403,
                "forbidden",
                "API_KEY_IP_ADDRESS_BLOCKED",
                "youtube_key_restricted",
            ),
            (403, "quotaExceeded", "OTHER", "quota_finished"),
            (403, "rateLimitExceeded", "OTHER", "rate_limited"),
            (403, "forbidden", "ACCESS_DENIED", "youtube_refused"),
            (404, "playlistNotFound", "OTHER", "youtube_not_found"),
            (503, "backendError", "OTHER", "service_down"),
        ] {
            let body = json!({ "error": {
                "message": "Problem with key SECRET",
                "errors": [{ "reason": old }],
                "details": [{ "reason": new }, { "locale": "en-US" }],
            }});
            let error = test_with(status, body).await.unwrap_err();
            assert_eq!(error.code, code);
            assert!(!error.to_string().contains("SECRET"));
        }
    }

    #[tokio::test]
    async fn a_page_that_is_not_the_api_is_not_a_success() {
        // Such as the sign-in page of a hotel network.
        let error = test_with(200, Value::Null).await.unwrap_err();
        assert_eq!(error.code, "youtube_refused");
    }

    #[tokio::test]
    async fn no_connection_is_reported_as_offline() {
        let key = Key::parse("SECRET").unwrap();
        let error = get(
            &net::client(),
            "http://127.0.0.1:9",
            &key,
            Endpoint::Videos,
            &[],
        )
        .await
        .unwrap_err();
        assert_eq!(error.code, "offline");
        assert!(error.retryable);
        assert!(!error.to_string().contains("127.0.0.1"));
    }

    #[test]
    fn reads_videos_with_missing_parts() {
        let body = json!({ "items": [
            {
                "id": "full",
                "snippet": {
                    "channelId": "c", "title": "Roads", "tags": ["rome", 5],
                    "publishedAt": "2026-01-01T00:00:00Z", "liveBroadcastContent": "none",
                    "thumbnails": { "medium": { "url": "https://i.ytimg.com/a.jpg" } },
                },
                "contentDetails": { "duration": "PT1H2M3S" },
                "statistics": { "viewCount": "3000000000", "likeCount": "0" },
            },
            {
                "id": "bare",
                "snippet": { "channelId": "c", "title": "Bare",
                    "thumbnails": { "default": { "url": "javascript:alert(1)" } } },
            },
            {
                "id": "live",
                "snippet": { "channelId": "c", "title": "Now", "liveBroadcastContent": "live" },
                "contentDetails": { "duration": "P0D" },
                "liveStreamingDetails": {},
            },
            {
                "id": "ended",
                "snippet": { "channelId": "c", "title": "Was live" },
                "liveStreamingDetails": { "actualEndTime": "2026-01-01T00:00:00Z" },
            },
            { "id": "unusable" }, null,
        ]});
        let videos = read_videos(&body);
        assert_eq!(videos.len(), 4);
        let full = &videos[0];
        assert_eq!(full.duration_seconds, Some(3723));
        assert_eq!((full.views, full.likes), (Some(3_000_000_000), Some(0)));
        assert_eq!((full.comments, &full.live_status), (None, &None));
        assert_eq!(full.tags, ["rome"]);
        let bare = &videos[1];
        assert_eq!((bare.views, bare.duration_seconds), (None, None));
        assert_eq!(bare.thumbnail_url, None);
        assert_eq!(videos[2].live_status.as_deref(), Some("live"));
        assert_eq!(videos[2].duration_seconds, None);
        assert_eq!(videos[3].live_status.as_deref(), Some("ended"));
        assert!(read_videos(&json!({})).is_empty());
    }

    #[test]
    fn hidden_subscribers_are_unknown() {
        let body = json!({ "items": [{
            "id": "c", "snippet": { "title": "Quiet", "customUrl": "@quiet" },
            "statistics": { "hiddenSubscriberCount": true, "subscriberCount": "0",
                "videoCount": "7" },
            "contentDetails": { "relatedPlaylists": { "uploads": "" } },
        }]});
        let channel = &read_channels(&body)[0];
        assert_eq!(channel.subscribers, None);
        assert_eq!(channel.video_count, Some(7));
        assert_eq!(channel.uploads_playlist, None);
    }

    #[test]
    fn reads_lengths() {
        for (text, expected) in [
            ("PT45S", Some(45)),
            ("P1DT2H", Some(93_600)),
            ("P0D", Some(0)),
            ("PT5", None),
            ("5M", None),
            ("PTXS", None),
        ] {
            assert_eq!(seconds(text), expected, "{text}");
        }
    }

    #[test]
    fn understands_how_people_name_channels() {
        let id = "UC_x5XG1OV2P6uZZ5FSM9Ttw";
        let handle = |name: &str| ChannelName::Handle(name.into());
        for (text, expected) in [
            (id.to_string(), ChannelName::Id(id.into())),
            (
                format!("https://www.youtube.com/channel/{id}/videos?x=1"),
                ChannelName::Id(id.into()),
            ),
            (" @Google ".into(), handle("@Google")),
            ("youtube.com/@Google/shorts".into(), handle("@Google")),
            (
                "https://m.youtube.com/@%D8%A7%D8%B1%D8%AF%D9%88".into(),
                handle("@اردو"),
            ),
            (
                "https://youtube.com/user/oldname".into(),
                ChannelName::User("oldname".into()),
            ),
        ] {
            assert_eq!(ChannelName::parse(&text).unwrap(), expected);
        }
        for text in [
            "",
            "@",
            "Google",
            "two words",
            "https://youtube.com/c/custom",
            "https://youtube.com/channel/short",
            "https://notyoutube.com/@Google",
            "https://youtube.com.evil.example/@Google",
        ] {
            let error = ChannelName::parse(text).unwrap_err();
            assert_eq!(error.code, "channel_name", "{text}");
        }
    }

    #[test]
    fn builds_search_parameters() {
        let filters: SearchFilters = serde_json::from_value(json!({
            "order": "views", "length": "medium", "withinDays": 7, "region": "PK", "pages": 1,
        }))
        .unwrap();
        filters.check().unwrap();
        let parameters = filters.parameters("a & b", "2026-12-28T12:00:00Z".parse().unwrap());
        for expected in [
            ("q", "a & b"),
            ("order", "viewCount"),
            ("videoDuration", "medium"),
            ("publishedAfter", "2026-12-21T12:00:00Z"),
            ("regionCode", "PK"),
        ] {
            assert!(parameters.contains(&(expected.0, expected.1.to_string())));
        }
        assert!(!parameters
            .iter()
            .any(|(name, _)| *name == "relevanceLanguage"));

        for bad in [
            json!({ "pages": 0 }),
            json!({ "pages": 6 }),
            json!({ "pages": 1, "region": "Pakistan" }),
            json!({ "pages": 1, "withinDays": 0 }),
            json!({ "pages": 1, "after": "2026-02-01", "before": "2026-01-01" }),
        ] {
            let filters: SearchFilters = serde_json::from_value(bad).unwrap();
            assert_eq!(filters.check().unwrap_err().code, "invalid_request");
        }
    }
}
