//! Requests to the YouTube Data API. Phase 2 needs only the key test.

use reqwest::Client;
use serde_json::Value;

use crate::error::{AppError, Result};
use crate::net::{self, retryable, Response};
use crate::secrets::Key;

pub const BASE_URL: &str = "https://www.googleapis.com/youtube/v3";

/// The cheapest request that needs a working key: one category, 1 unit.
pub async fn test_key(client: &Client, base_url: &str, key: &Key) -> Result<()> {
    let request = client
        .get(format!("{base_url}/videoCategories?part=snippet&id=1"))
        .header("X-Goog-Api-Key", key.expose());
    check(&net::send(request).await?)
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
        let result = test_key(&net::client(), &server.base_url(), &key).await;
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
        let error = test_key(&net::client(), "http://127.0.0.1:9", &key)
            .await
            .unwrap_err();
        assert_eq!(error.code, "offline");
        assert!(error.retryable);
        assert!(!error.to_string().contains("127.0.0.1"));
    }
}
