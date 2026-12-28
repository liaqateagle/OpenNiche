use httpmock::prelude::*;
use tempfile::TempDir;
use tokio_util::sync::CancellationToken;

use super::*;
use crate::secrets::tests::with_test_keychain;

fn task() -> Task {
    serde_json::from_value(json!({
        "name": "find_niches", "promptVersion": "1", "system": "SYSTEM",
        "messages": [{ "role": "user", "content": "PRIVATE-INPUT" }],
        "schema": { "type": "object" },
    }))
    .unwrap()
}

fn target(provider: &str, server: &MockServer) -> Target {
    Target {
        provider: ai::provider(provider).unwrap(),
        address: server.base_url(),
        model: "the-model".into(),
        key: Some(Key::parse("SECRET").unwrap()),
        timeout: Duration::from_secs(5),
        answer_limit: 0,
    }
}

async fn ask_with(provider: &str, server: &MockServer) -> Result<Answer> {
    ask(&net::client(), &target(provider, server), &task()).await
}

fn openai_answer(text: &str, finish: &str) -> Value {
    json!({
        "choices": [{ "message": { "content": text }, "finish_reason": finish }],
        "usage": { "prompt_tokens": 12, "completion_tokens": 3 },
    })
}

#[tokio::test]
async fn asks_openai_style_providers() {
    let server = MockServer::start_async().await;
    server
        .mock_async(|when, then| {
            when.method(POST)
                .path("/chat/completions")
                .header("authorization", "Bearer SECRET")
                .json_body(json!({
                    "model": "the-model", "stream": false,
                    "response_format": { "type": "json_object" },
                    "messages": [
                        { "role": "system", "content": "SYSTEM" },
                        { "role": "user", "content": "PRIVATE-INPUT" },
                    ],
                }));
            then.status(200).json_body(openai_answer("{}", "stop"));
        })
        .await;
    let answer = ask_with("groq", &server).await.unwrap();
    assert_eq!(answer.text, "{}");
    assert_eq!(
        (answer.input_tokens, answer.output_tokens),
        (Some(12), Some(3))
    );
}

#[tokio::test]
async fn asks_claude_in_its_own_format() {
    let server = MockServer::start_async().await;
    server
        .mock_async(|when, then| {
            when.method(POST)
                .path("/messages")
                .header("x-api-key", "SECRET")
                .json_body(json!({
                    "model": "the-model", "max_tokens": 16000, "system": "SYSTEM",
                    "messages": [{ "role": "user", "content": "PRIVATE-INPUT" }],
                    "output_config": { "format": {
                        "type": "json_schema", "schema": { "type": "object" },
                    }},
                }));
            then.status(200).json_body(json!({
                "content": [
                    { "type": "thinking", "thinking": "hidden" },
                    { "type": "text", "text": "{\"a\":" }, { "type": "text", "text": "1}" },
                ],
                "stop_reason": "end_turn",
                "usage": { "input_tokens": 5, "output_tokens": 6 },
            }));
        })
        .await;
    let answer = ask_with("claude", &server).await.unwrap();
    assert_eq!(answer.text, "{\"a\":1}");
    assert_eq!(answer.output_tokens, Some(6));
}

#[tokio::test]
async fn works_with_models_that_do_not_know_the_json_option() {
    let server = MockServer::start_async().await;
    server
        .mock_async(|when, then| {
            when.path("/chat/completions")
                .body_includes("response_format");
            then.status(400)
                .json_body(json!({ "error": { "message": "unsupported" } }));
        })
        .await;
    server
        .mock_async(|when, then| {
            when.path("/chat/completions")
                .body_excludes("response_format");
            then.status(200).json_body(openai_answer("{}", "stop"));
        })
        .await;
    assert!(ask_with("custom", &server).await.is_ok());
}

#[tokio::test]
async fn explains_each_problem_without_repeating_the_providers_text() {
    for (status, message, code) in [
        (401, "bad key SECRET", "ai_key_invalid"),
        (400, "Please pass a valid API key", "ai_key_invalid"),
        (400, "context_length_exceeded", "ai_too_long"),
        (413, "Request too large", "ai_too_long"),
        (404, "model_not_found", "ai_model_missing"),
        (400, "x is not a valid model ID", "ai_model_missing"),
        (402, "", "ai_no_credit"),
        (429, "insufficient_quota", "ai_no_credit"),
        (429, "slow down", "ai_rate_limited"),
        (400, "something else", "ai_refused_input"),
        (529, "overloaded", "service_down"),
    ] {
        let server = MockServer::start_async().await;
        server
            .mock_async(|when, then| {
                when.path("/chat/completions");
                then.status(status)
                    .header("retry-after", "6.2")
                    .json_body(json!({ "error": { "message": format!("{message} SECRET") } }));
            })
            .await;
        let error = ask_with("openai", &server).await.unwrap_err();
        assert_eq!(error.code, code, "{status} {message}");
        assert!(!serde_json::to_string(&error).unwrap().contains("SECRET"));
        let wait = (code == "ai_rate_limited").then_some(7);
        assert_eq!(error.retry_after, wait);
    }
}

#[tokio::test]
async fn an_unusable_answer_is_an_error() {
    for (body, code) in [
        (openai_answer("{\"half", "length"), "ai_cut_off"),
        (openai_answer("", "content_filter"), "ai_declined"),
        (openai_answer("  ", "stop"), "ai_empty"),
        (json!({}), "ai_empty"),
        (json!({ "error": { "code": 502 } }), "service_down"),
    ] {
        let server = MockServer::start_async().await;
        server
            .mock_async(|when, then| {
                when.path("/chat/completions");
                then.status(200).json_body(body);
            })
            .await;
        assert_eq!(ask_with("groq", &server).await.unwrap_err().code, code);
    }
    let refused = json!({ "content": [], "stop_reason": "refusal" });
    assert!(matches!(read_claude(&refused).1, Stop::Refused));
}

#[test]
fn answer_limits_use_the_name_each_provider_knows() {
    let server = MockServer::start();
    for (provider, limit, name, expected) in [
        ("openai", 900, "max_completion_tokens", 900),
        ("deepseek", 900, "max_tokens", 900),
        ("openrouter", 0, "max_tokens", 16_000),
    ] {
        let mut target = target(provider, &server);
        target.answer_limit = limit;
        assert_eq!(openai_body(&target, &task(), true)[name], expected);
    }
    let body = openai_body(&target("groq", &server), &task(), true);
    assert!(body.get("max_completion_tokens").is_none());
}

fn app(server: &MockServer) -> (App, TempDir) {
    let folder = tempfile::tempdir().unwrap();
    let app = App::with_secrets(folder.path().to_path_buf(), with_test_keychain());
    {
        let connection = app.db().unwrap();
        settings::set_address(&connection, "ollama", &server.base_url()).unwrap();
    }
    (app, folder)
}

fn runs(app: &App) -> Vec<(String, String)> {
    let connection = app.db().unwrap();
    let mut statement = connection
        .prepare("SELECT model, status FROM ai_runs ORDER BY id")
        .unwrap();
    let rows = statement
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .unwrap();
    rows.map(std::result::Result::unwrap).collect()
}

#[tokio::test]
async fn needs_a_provider_and_a_model_and_logs_no_text() {
    let server = MockServer::start_async().await;
    let answer = server
        .mock_async(|when, then| {
            when.path("/chat/completions");
            then.status(200)
                .json_body(openai_answer("PRIVATE-ANSWER", "stop"));
        })
        .await;
    let (app, folder) = app(&server);
    let token = CancellationToken::new();
    let run = Run::new(&token, &|_| ());

    let missing = |result: Result<Answer>| result.unwrap_err().code;
    assert_eq!(missing(app.ask_ai(&task(), &run).await), "ai_not_set");
    settings::set(&app.db().unwrap(), "ai_provider", "ollama").unwrap();
    assert_eq!(missing(app.ask_ai(&task(), &run).await), "ai_not_set");
    settings::set(&app.db().unwrap(), "ai_model.ollama", "tiny").unwrap();
    app.ask_ai(&task(), &run).await.unwrap();

    answer.delete_async().await;
    assert!(app.ask_ai(&task(), &run).await.is_err());
    token.cancel();
    assert_eq!(missing(app.ask_ai(&task(), &run).await), "cancelled");

    let expected = ["ok", "failed", "cancelled"].map(|s| ("tiny".to_string(), s.to_string()));
    assert_eq!(runs(&app), expected);
    for file in std::fs::read_dir(folder.path()).unwrap() {
        let bytes = std::fs::read(file.unwrap().path()).unwrap();
        assert!(!bytes.windows(8).any(|part| part == b"PRIVATE-"));
    }
}

#[test]
fn strange_tasks_are_refused() {
    let mut long = task();
    long.system = "x".repeat(MAX_INPUT);
    assert_eq!(long.check().unwrap_err().code, "ai_too_long");
    let mut unnamed = task();
    unnamed.name = "my secret words".into();
    assert_eq!(unnamed.check().unwrap_err().code, "invalid_request");
}
