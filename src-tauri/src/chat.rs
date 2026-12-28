//! Sends one task to the chosen AI and returns its text. The prompts, and the
//! checks of the answer, are in `src/core/ai/`.

use std::time::{Duration, Instant};

use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::ai::{self, Provider, Style};
use crate::commands::App;
use crate::engine::Run;
use crate::error::{AppError, Result};
use crate::net::{self, retryable, Response};
use crate::secrets::Key;
use crate::settings;

/// More text than any task needs. It protects against a mistake that costs money.
const MAX_INPUT: usize = 400_000;
/// Claude requires a limit, and OpenRouter asks for credit for the whole limit.
const DEFAULT_ANSWER: u32 = 16_000;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Task {
    /// Such as `find_niches`, for the local log.
    name: String,
    prompt_version: String,
    system: String,
    messages: Vec<Message>,
    /// The JSON schema of the answer.
    schema: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Message {
    role: Role,
    content: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    User,
    Assistant,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    pub text: String,
    pub provider: &'static str,
    pub model: String,
    /// `None` when the provider does not say.
    pub input_tokens: Option<i64>,
    pub output_tokens: Option<i64>,
}

struct Target {
    provider: &'static Provider,
    address: String,
    model: String,
    key: Option<Key>,
    timeout: Duration,
    /// Tokens, or 0 for the provider's own limit.
    answer_limit: u32,
}

impl Task {
    fn check(&self) -> Result<()> {
        let name = |text: &str| {
            (1..=40).contains(&text.len())
                && text
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
        };
        let size: usize =
            self.system.len() + self.messages.iter().map(|m| m.content.len()).sum::<usize>();
        if !name(&self.name) || !name(&self.prompt_version) || self.messages.is_empty() {
            return Err(AppError::new("invalid_request", "bad AI task"));
        }
        if size > MAX_INPUT {
            return Err(AppError::new("ai_too_long", "input too long"));
        }
        Ok(())
    }
}

impl App {
    fn ai_target(&self) -> Result<Target> {
        let id = settings::get(&*self.db()?, "ai_provider")?;
        if id == "none" {
            return Err(AppError::new("ai_not_set", "no provider"));
        }
        let provider = ai::provider(&id)?;
        let address = self.address(provider)?;
        let key = self.ai_key(provider)?;
        if provider.needs_key && key.is_none() {
            return Err(AppError::new("ai_not_set", "no key"));
        }
        let connection = self.db()?;
        let model = settings::get(&connection, &format!("ai_model.{id}"))?;
        if model.is_empty() {
            return Err(AppError::new("ai_not_set", "no model"));
        }
        let minutes = settings::number(&connection, "ai_timeout")?;
        Ok(Target {
            provider,
            address,
            model,
            key,
            timeout: Duration::from_secs(u64::from(minutes) * 60),
            answer_limit: settings::number(&connection, "ai_answer_limit")?,
        })
    }

    pub async fn ask_ai(&self, task: &Task, run: &Run<'_>) -> Result<Answer> {
        task.check()?;
        let target = self.ai_target()?;
        let started = Instant::now();
        let result = match run.or_cancel(ask(&self.client, &target, task)).await {
            Ok(result) => result,
            Err(cancelled) => Err(cancelled),
        };
        self.log_run(&target, task, &result, started.elapsed())?;
        result
    }

    /// Notes that a run happened. Never what was sent or answered.
    fn log_run(
        &self,
        target: &Target,
        task: &Task,
        result: &Result<Answer>,
        time: Duration,
    ) -> Result<()> {
        let status = match result {
            Ok(_) => "ok",
            Err(error) if error.code == "cancelled" => "cancelled",
            Err(_) => "failed",
        };
        let answer = result.as_ref().ok();
        self.db()?.execute(
            "INSERT INTO ai_runs (provider, model, task, prompt_version, status,
                 input_tokens, output_tokens, duration_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                target.provider.id,
                target.model,
                task.name,
                task.prompt_version,
                status,
                answer.and_then(|a| a.input_tokens),
                answer.and_then(|a| a.output_tokens),
                i64::try_from(time.as_millis()).unwrap_or(i64::MAX),
            ],
        )?;
        Ok(())
    }
}

async fn ask(client: &reqwest::Client, target: &Target, task: &Task) -> Result<Answer> {
    let mut response = send(client, target, task, true).await?;
    // 400 is also the answer of models that do not know the JSON option. The
    // prompt asks for JSON as well, so a plain request can still work.
    if response.status.as_u16() == 400 {
        response = send(client, target, task, false).await?;
    }
    check(&response)?;
    let body = &response.body;
    let (text, stop, tokens) = match target.provider.style {
        Style::OpenAi => read_openai(body),
        Style::Anthropic => read_claude(body),
    };
    match stop {
        Stop::Done => {}
        Stop::Length => return Err(AppError::new("ai_cut_off", "answer too long")),
        Stop::Refused => return Err(AppError::new("ai_declined", "the model declined")),
    }
    if text.trim().is_empty() {
        return Err(retryable("ai_empty", "no text"));
    }
    Ok(Answer {
        text,
        provider: target.provider.id,
        model: target.model.clone(),
        input_tokens: tokens.0,
        output_tokens: tokens.1,
    })
}

async fn send(
    client: &reqwest::Client,
    target: &Target,
    task: &Task,
    json_mode: bool,
) -> Result<Response> {
    let (path, body) = match target.provider.style {
        Style::OpenAi => ("/chat/completions", openai_body(target, task, json_mode)),
        Style::Anthropic => ("/messages", claude_body(target, task, json_mode)),
    };
    let request = client
        .post(format!("{}{path}", target.address))
        .timeout(target.timeout)
        .json(&body);
    let request = ai::sign(request, target.provider, target.key.as_ref());
    net::send(request).await.map_err(|error| match error.code {
        "offline" if target.provider.own_address => retryable("ai_offline", error.message),
        "timeout" => retryable("ai_timeout", error.message),
        _ => error,
    })
}

// No temperature in either body: several current models refuse it.

fn openai_body(target: &Target, task: &Task, json_mode: bool) -> Value {
    let mut messages = vec![json!({ "role": "system", "content": task.system })];
    messages.extend(task.messages.iter().map(|message| json!(message)));
    let mut body = json!({ "model": target.model, "messages": messages, "stream": false });
    if json_mode {
        body["response_format"] = json!({ "type": "json_object" });
    }
    let limit = match (target.answer_limit, target.provider.id) {
        (0, "openrouter") => DEFAULT_ANSWER,
        (limit, _) => limit,
    };
    if limit > 0 {
        // Newer OpenAI models refuse the old name.
        let name = match target.provider.id {
            "openai" | "groq" => "max_completion_tokens",
            _ => "max_tokens",
        };
        body[name] = json!(limit);
    }
    body
}

fn claude_body(target: &Target, task: &Task, json_mode: bool) -> Value {
    let limit = match target.answer_limit {
        0 => DEFAULT_ANSWER,
        limit => limit,
    };
    let mut body = json!({
        "model": target.model,
        "max_tokens": limit,
        "system": task.system,
        "messages": task.messages,
    });
    if json_mode {
        body["output_config"] =
            json!({ "format": { "type": "json_schema", "schema": task.schema } });
    }
    body
}

enum Stop {
    Done,
    Length,
    Refused,
}

type Tokens = (Option<i64>, Option<i64>);

fn read_openai(body: &Value) -> (String, Stop, Tokens) {
    let choice = &body["choices"][0];
    let stop = match choice["finish_reason"].as_str() {
        Some("length") => Stop::Length,
        Some("content_filter") => Stop::Refused,
        _ if choice["message"]["refusal"].is_string() => Stop::Refused,
        _ => Stop::Done,
    };
    let text = choice["message"]["content"].as_str().unwrap_or_default();
    let usage = &body["usage"];
    let tokens = (
        usage["prompt_tokens"].as_i64(),
        usage["completion_tokens"].as_i64(),
    );
    (text.to_string(), stop, tokens)
}

fn read_claude(body: &Value) -> (String, Stop, Tokens) {
    let stop = match body["stop_reason"].as_str() {
        Some("max_tokens" | "model_context_window_exceeded") => Stop::Length,
        Some("refusal") => Stop::Refused,
        // `schema_enforcement_failed` also ends here: our own check of the
        // answer finds the problem and asks once more.
        _ => Stop::Done,
    };
    // Other blocks, such as thinking, are not part of the answer.
    let text = body["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|block| block["type"] == "text")
        .filter_map(|block| block["text"].as_str())
        .collect();
    let usage = &body["usage"];
    let tokens = (
        usage["input_tokens"].as_i64(),
        usage["output_tokens"].as_i64(),
    );
    (text, stop, tokens)
}

/// Finds out what went wrong. The provider's text is searched for known words
/// but never passed on, because it can repeat part of the key.
fn check(response: &Response) -> Result<()> {
    let status = response.status.as_u16();
    if response.status.is_success() {
        // Some services report a problem inside a normal answer.
        if response.body["error"].is_object() {
            return Err(retryable("service_down", "error in the answer"));
        }
        return Ok(());
    }
    let details = response.body.to_string().to_lowercase();
    let mentions = |words: &[&str]| words.iter().any(|word| details.contains(word));

    let too_long = status == 413
        || mentions(&[
            "context_length",
            "context length",
            "context window",
            "prompt is too long",
            "maximum context",
            "request too large",
        ]);
    Err(match status {
        400 | 404 | 413 | 422 | 429 if too_long => {
            AppError::new("ai_too_long", format!("status {status}"))
        }
        400 | 404 | 422
            if mentions(&[
                "model_not_found",
                "not_found_error",
                "model not found",
                "does not exist",
                "not a valid model",
                "decommissioned",
                "no endpoints found",
            ]) =>
        {
            AppError::new("ai_model_missing", format!("status {status}"))
        }
        429 if mentions(&["insufficient_quota"]) => AppError::new("ai_no_credit", "status 429"),
        400 if mentions(&["credit balance"]) => AppError::new("ai_no_credit", "status 400"),
        429 => AppError {
            retry_after: response.retry_after,
            ..retryable("ai_rate_limited", "status 429")
        },
        400 if mentions(&["api key", "api_key"]) => AppError::new("ai_key_invalid", "status 400"),
        400 | 422 => AppError::new("ai_refused_input", format!("status {status}")),
        _ => return ai::check(response),
    })
}

#[cfg(test)]
mod tests;
