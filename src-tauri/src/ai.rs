//! AI providers: who they are, how to sign in, and which models they offer.
//! `chat.rs` sends the prompts.

use reqwest::{Client, RequestBuilder};
use serde::Serialize;
use serde_json::Value;
use url::{Host, Url};

use crate::error::{AppError, Result};
use crate::net::{self, retryable, Response};
use crate::secrets::Key;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Style {
    /// `Authorization: Bearer`, used by OpenAI and compatible services.
    OpenAi,
    /// Claude: `x-api-key` and a version header.
    Anthropic,
}

#[derive(Debug)]
pub struct Provider {
    pub id: &'static str,
    pub base_url: &'static str,
    pub style: Style,
    pub needs_key: bool,
    /// The user can enter the address.
    pub own_address: bool,
    pub free_tier: bool,
}

const fn cloud(id: &'static str, base_url: &'static str, free_tier: bool) -> Provider {
    Provider {
        id,
        base_url,
        style: Style::OpenAi,
        needs_key: true,
        own_address: false,
        free_tier,
    }
}

/// In the order shown to the user: free ways to start come first.
pub const PROVIDERS: &[Provider] = &[
    cloud("groq", "https://api.groq.com/openai/v1", true),
    cloud(
        "gemini",
        "https://generativelanguage.googleapis.com/v1beta/openai",
        true,
    ),
    cloud("deepseek", "https://api.deepseek.com", false),
    cloud("openrouter", "https://openrouter.ai/api/v1", false),
    Provider {
        style: Style::Anthropic,
        ..cloud("claude", "https://api.anthropic.com/v1", false)
    },
    cloud("openai", "https://api.openai.com/v1", false),
    Provider {
        needs_key: false,
        own_address: true,
        ..cloud("ollama", "http://localhost:11434/v1", false)
    },
    Provider {
        needs_key: false,
        own_address: true,
        ..cloud("custom", "", false)
    },
];

pub fn provider(id: &str) -> Result<&'static Provider> {
    PROVIDERS
        .iter()
        .find(|provider| provider.id == id)
        .ok_or_else(|| AppError::new("unknown", "unknown AI provider"))
}

impl Provider {
    pub fn secret_name(&self) -> String {
        format!("ai.{}", self.id)
    }
}

/// Checks an address typed by the user. Plain HTTP is allowed only for this
/// computer, because the key and the research travel over it.
pub fn parse_address(text: &str) -> Result<String> {
    let invalid = || AppError::new("ai_address", "address not allowed");
    let url = Url::parse(text.trim()).map_err(|_| invalid())?;
    let local = match url.host() {
        Some(Host::Domain(name)) => name == "localhost",
        Some(Host::Ipv4(ip)) => ip.is_loopback(),
        Some(Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    };
    let safe = url.scheme() == "https" || (url.scheme() == "http" && local);
    // These parts could hide a key, which must not end up in the database.
    let plain = url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none();
    if !safe || !plain {
        return Err(invalid());
    }
    Ok(url.as_str().trim_end_matches('/').to_string())
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Model {
    pub id: String,
    pub name: String,
}

/// Loads the models, which also proves that the key works.
pub async fn models(
    client: &Client,
    provider: &Provider,
    base_url: &str,
    key: Option<&Key>,
) -> Result<Vec<Model>> {
    let get = |path: &str| sign(client.get(format!("{base_url}{path}")), provider, key);

    if provider.id == "openrouter" {
        // Its model list is public, so it says nothing about the key.
        check(&net::send(get("/key")).await?)?;
    }
    let path = match provider.style {
        Style::OpenAi => "/models",
        Style::Anthropic => "/models?limit=1000",
    };
    let response = net::send(get(path)).await?;
    check(&response)?;
    let list = response.body["data"]
        .as_array()
        .ok_or_else(|| AppError::new("ai_not_compatible", "no model list"))?;

    let mut models: Vec<Model> = list.iter().filter_map(model).collect();
    models.sort_by(|a, b| a.id.cmp(&b.id));
    models.dedup_by(|a, b| a.id == b.id);
    Ok(models)
}

pub fn sign(request: RequestBuilder, provider: &Provider, key: Option<&Key>) -> RequestBuilder {
    match (provider.style, key) {
        (Style::OpenAi, Some(key)) => request.bearer_auth(key.expose()),
        (Style::OpenAi, None) => request,
        (Style::Anthropic, key) => request
            .header("x-api-key", key.map_or("", Key::expose))
            .header("anthropic-version", "2026-10-21"),
    }
}

/// Reads one entry. Models that clearly cannot chat are left out; the user can
/// still type any name by hand.
fn model(entry: &Value) -> Option<Model> {
    const OTHER_USES: &[&str] = &[
        "embed",
        "whisper",
        "tts",
        "transcribe",
        "moderation",
        "dall-e",
        "imagen",
        "realtime",
    ];
    let id = entry["id"].as_str()?;
    let id = id.strip_prefix("models/").unwrap_or(id);
    if id.is_empty() || OTHER_USES.iter().any(|word| id.contains(word)) {
        return None;
    }
    let name = entry["display_name"]
        .as_str()
        .or(entry["name"].as_str())
        .unwrap_or(id);
    Some(Model {
        id: id.to_string(),
        name: name.to_string(),
    })
}

/// The provider's own text is never passed on: some repeat part of the key.
pub fn check(response: &Response) -> Result<()> {
    let status = response.status.as_u16();
    if response.status.is_success() {
        return Ok(());
    }
    Err(match status {
        // Gemini answers 400 to a wrong key.
        400 | 401 => AppError::new("ai_key_invalid", format!("status {status}")),
        402 => AppError::new("ai_no_credit", "status 402"),
        403 => AppError::new("ai_refused", "status 403"),
        404 | 405 => AppError::new("ai_not_compatible", format!("status {status}")),
        429 => retryable("rate_limited", "status 429"),
        500.. => retryable("service_down", format!("status {status}")),
        _ => AppError::new("ai_refused", format!("status {status}")),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use httpmock::prelude::*;
    use serde_json::json;

    async fn load(id: &str, server: &MockServer) -> Result<Vec<Model>> {
        let key = Key::parse("SECRET").unwrap();
        models(
            &net::client(),
            provider(id).unwrap(),
            &server.base_url(),
            Some(&key),
        )
        .await
    }

    #[tokio::test]
    async fn lists_chat_models_of_an_openai_style_provider() {
        let server = MockServer::start_async().await;
        server
            .mock_async(|when, then| {
                when.path("/models")
                    .header("authorization", "Bearer SECRET");
                then.status(200).json_body(json!({ "data": [
                    { "id": "models/gemini-b" }, { "id": "a-chat", "name": "A Chat" },
                    { "id": "text-embedding-3" }, { "id": "whisper-large" }, { "object": "broken" },
                ]}));
            })
            .await;
        let found = load("gemini", &server).await.unwrap();
        let ids: Vec<_> = found.iter().map(|m| (&*m.id, &*m.name)).collect();
        assert_eq!(ids, [("a-chat", "A Chat"), ("gemini-b", "gemini-b")]);
    }

    #[tokio::test]
    async fn signs_in_to_claude_its_own_way() {
        let server = MockServer::start_async().await;
        server
            .mock_async(|when, then| {
                when.path("/models")
                    .header("x-api-key", "SECRET")
                    .header_exists("anthropic-version")
                    .header_missing("authorization");
                then.status(200).json_body(json!({ "data": [
                    { "id": "claude-x", "display_name": "Claude X" },
                ]}));
            })
            .await;
        assert_eq!(load("claude", &server).await.unwrap()[0].name, "Claude X");
    }

    #[tokio::test]
    async fn openrouter_key_is_checked_apart_from_its_public_list() {
        let server = MockServer::start_async().await;
        server
            .mock_async(|when, then| {
                when.path("/key");
                then.status(401).json_body(json!({}));
            })
            .await;
        let list = server
            .mock_async(|when, then| {
                when.path("/models");
                then.status(200)
                    .json_body(json!({ "data": [{ "id": "a" }] }));
            })
            .await;
        let error = load("openrouter", &server).await.unwrap_err();
        assert_eq!(error.code, "ai_key_invalid");
        assert_eq!(list.calls_async().await, 0);
    }

    #[tokio::test]
    async fn explains_errors_without_repeating_the_providers_text() {
        for (status, code) in [
            (400, "ai_key_invalid"),
            (401, "ai_key_invalid"),
            (402, "ai_no_credit"),
            (403, "ai_refused"),
            (404, "ai_not_compatible"),
            (429, "rate_limited"),
            (529, "service_down"),
        ] {
            let server = MockServer::start_async().await;
            server
                .mock_async(|when, then| {
                    when.path("/models");
                    then.status(status)
                        .json_body(json!({ "error": { "message": "Bad key SECRET" } }));
                })
                .await;
            let error = load("openai", &server).await.unwrap_err();
            assert_eq!(error.code, code);
            assert!(!error.to_string().contains("SECRET"));
        }
    }

    #[tokio::test]
    async fn a_redirect_does_not_carry_the_key_away() {
        let other = MockServer::start_async().await;
        let stolen = other
            .mock_async(|when, then| {
                when.path("/models");
                then.status(200).json_body(json!({ "data": [] }));
            })
            .await;
        let server = MockServer::start_async().await;
        let target = other.url("/models");
        server
            .mock_async(|when, then| {
                when.path("/models");
                then.status(302).header("location", target);
            })
            .await;
        assert!(load("claude", &server).await.is_err());
        assert_eq!(stolen.calls_async().await, 0);
    }

    #[test]
    fn only_safe_addresses_are_accepted() {
        for (text, clean) in [
            (" https://ai.example.com/v1/ ", "https://ai.example.com/v1"),
            ("http://localhost:11434/v1", "http://localhost:11434/v1"),
            ("http://127.0.0.1:1234/v1", "http://127.0.0.1:1234/v1"),
            ("http://[::1]:1234", "http://[::1]:1234"),
        ] {
            assert_eq!(parse_address(text).unwrap(), clean);
        }
        for text in [
            "",
            "ai.example.com",
            "http://ai.example.com/v1",
            "http://localhost.example.com",
            "https://user:SECRET@example.com",
            "https://example.com/v1?key=SECRET",
            "file:///etc/passwd",
        ] {
            let error = parse_address(text).unwrap_err();
            assert_eq!(error.code, "ai_address");
            assert!(!error.to_string().contains("SECRET"));
        }
    }

    #[test]
    fn built_in_addresses_follow_the_same_rule() {
        for provider in PROVIDERS.iter().filter(|p| !p.base_url.is_empty()) {
            assert_eq!(parse_address(provider.base_url).unwrap(), provider.base_url);
        }
    }
}
