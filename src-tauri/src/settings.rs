//! User settings. Keys and passwords never belong here.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension};

use crate::ai::PROVIDERS;
use crate::error::{AppError, Result};

enum Rule {
    /// The first value is the default.
    Choice(&'static [&'static str]),
    Number {
        min: u32,
        max: u32,
        default: u32,
    },
    /// A model name. Empty by default.
    Model,
    /// Letters such as `PK` or `zh-Hans`. Empty by default.
    Code,
    /// Set only together with a connection, see `ai_connect`.
    Address,
}

fn rule(key: &str) -> Option<Rule> {
    Some(match key {
        "theme" => Rule::Choice(&["system", "light", "dark"]),
        "language" => Rule::Choice(&["en"]),
        "onboarding" => Rule::Choice(&["pending", "done"]),
        "ai_provider" => Rule::Choice(&[
            "none",
            "groq",
            "gemini",
            "deepseek",
            "openrouter",
            "claude",
            "openai",
            "ollama",
            "custom",
        ]),
        // Google's daily limits. The user can choose lower ones.
        "search_limit" => Rule::Number {
            min: 0,
            max: 100,
            default: 100,
        },
        "unit_limit" => Rule::Number {
            min: 1,
            max: 10_000,
            default: 10_000,
        },
        // Minutes to wait for an answer. Local models can be slow.
        "region" | "content_language" => Rule::Code,
        "analytics" | "mcp" => Rule::Choice(&["off", "on"]),
        "notifications" => Rule::Choice(&["on", "off"]),
        // Hours of the day. The same hour twice means no quiet time.
        // The niche of the creator's channel. 0 means none yet.
        "my_niche" => Rule::Number {
            min: 0,
            max: u32::MAX,
            default: 0,
        },
        "quiet_from" => Rule::Number {
            min: 0,
            max: 23,
            default: 22,
        },
        "quiet_to" => Rule::Number {
            min: 0,
            max: 23,
            default: 8,
        },
        // 0 means any time.
        "search_days" => Rule::Number {
            min: 0,
            max: 36_500,
            default: 0,
        },
        "search_length" => Rule::Choice(&["any", "short", "medium", "long"]),
        "search_pages" => Rule::Number {
            min: 1,
            max: 5,
            default: 1,
        },
        "ai_timeout" => Rule::Number {
            min: 1,
            max: 60,
            default: 5,
        },
        // Tokens. 0 leaves it to the provider.
        "ai_answer_limit" => Rule::Number {
            min: 0,
            max: 128_000,
            default: 0,
        },
        _ => {
            let (kind, provider) = key.split_once('.')?;
            let provider = PROVIDERS.iter().find(|p| p.id == provider)?;
            match kind {
                "ai_model" => Rule::Model,
                // The user has seen what this provider will receive.
                "ai_notice" => Rule::Choice(&["new", "seen"]),
                "ai_address" if provider.own_address => Rule::Address,
                _ => return None,
            }
        }
    })
}

fn names() -> impl Iterator<Item = String> {
    let fixed = [
        "theme",
        "language",
        "onboarding",
        "ai_provider",
        "search_limit",
        "unit_limit",
        "ai_timeout",
        "ai_answer_limit",
        "region",
        "content_language",
        "analytics",
        "mcp",
        "notifications",
        "my_niche",
        "quiet_from",
        "quiet_to",
        "search_days",
        "search_length",
        "search_pages",
    ];
    let models = PROVIDERS.iter().map(|p| format!("ai_model.{}", p.id));
    let notices = PROVIDERS.iter().map(|p| format!("ai_notice.{}", p.id));
    let addresses = PROVIDERS
        .iter()
        .filter(|p| p.own_address)
        .map(|p| format!("ai_address.{}", p.id));
    fixed
        .into_iter()
        .map(String::from)
        .chain(models)
        .chain(notices)
        .chain(addresses)
}

fn default(key: &str) -> String {
    match rule(key) {
        Some(Rule::Choice(values)) => values[0].to_string(),
        Some(Rule::Number { default, .. }) => default.to_string(),
        Some(Rule::Address) => key
            .split_once('.')
            .and_then(|(_, id)| PROVIDERS.iter().find(|p| p.id == id))
            .map_or("", |p| p.base_url)
            .to_string(),
        Some(Rule::Model | Rule::Code) | None => String::new(),
    }
}

fn is_valid(key: &str, value: &str) -> bool {
    match rule(key) {
        Some(Rule::Choice(values)) => values.contains(&value),
        Some(Rule::Number { min, max, .. }) => value
            .parse::<u32>()
            .is_ok_and(|number| (min..=max).contains(&number) && number.to_string() == value),
        Some(Rule::Model) => {
            value.len() <= 200
                && value.chars().all(|c| c.is_ascii_graphic())
                && !looks_like_a_key(value)
        }
        Some(Rule::Code) => {
            value.len() <= 10 && value.bytes().all(|b| b.is_ascii_alphabetic() || b == b'-')
        }
        Some(Rule::Address) => crate::ai::parse_address(value).is_ok_and(|clean| clean == value),
        None => false,
    }
}

/// Catches a key pasted into the wrong field.
fn looks_like_a_key(value: &str) -> bool {
    ["sk-", "sk_", "gsk_", "AIza", "AQ."]
        .iter()
        .any(|start| value.starts_with(start))
}

/// All settings. Missing or no longer valid values fall back to the default.
pub fn all(connection: &Connection) -> Result<BTreeMap<String, String>> {
    names()
        .map(|key| get(connection, &key).map(|value| (key, value)))
        .collect()
}

pub fn get(connection: &Connection, key: &str) -> Result<String> {
    let saved: Option<String> = connection
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
            row.get(0)
        })
        .optional()?;
    Ok(saved
        .filter(|value| is_valid(key, value))
        .unwrap_or_else(|| default(key)))
}

pub fn number(connection: &Connection, key: &str) -> Result<u32> {
    get(connection, key)?
        .parse()
        .map_err(|_| AppError::new("invalid_setting", "not a number"))
}

/// Saves a setting chosen in the UI.
pub fn set(connection: &Connection, key: &str, value: &str) -> Result<()> {
    if matches!(rule(key), Some(Rule::Address)) {
        return Err(refused());
    }
    set_any(connection, key, value)
}

/// Saves the address of a provider. The caller must handle the saved key.
pub fn set_address(connection: &Connection, provider: &str, address: &str) -> Result<()> {
    set_any(connection, &format!("ai_address.{provider}"), address)
}

fn set_any(connection: &Connection, key: &str, value: &str) -> Result<()> {
    if !is_valid(key, value) {
        return Err(refused());
    }
    connection.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        (key, value),
    )?;
    Ok(())
}

/// The value is left out on purpose: it could be a key pasted by mistake.
fn refused() -> AppError {
    AppError::new("invalid_setting", "unknown setting or value not allowed")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[test]
    fn settings_survive_a_restart() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        {
            let connection = db::open(&path).unwrap();
            assert_eq!(all(&connection).unwrap()["theme"], "system");
            set(&connection, "theme", "light").unwrap();
            set(&connection, "theme", "dark").unwrap();
        }
        let connection = db::open(&path).unwrap();
        assert_eq!(all(&connection).unwrap()["theme"], "dark");
    }

    #[test]
    fn every_default_is_valid() {
        let connection = db::open_in_memory().unwrap();
        for (key, value) in all(&connection).unwrap() {
            // A custom provider has no address until the user enters one.
            assert!(
                is_valid(&key, &value) || key == "ai_address.custom",
                "{key}"
            );
        }
        assert_eq!(number(&connection, "search_limit").unwrap(), 100);
    }

    #[test]
    fn every_provider_can_be_chosen() {
        let connection = db::open_in_memory().unwrap();
        for provider in PROVIDERS {
            set(&connection, "ai_provider", provider.id).unwrap();
        }
    }

    #[test]
    fn bad_values_are_refused_without_repeating_them() {
        let connection = db::open_in_memory().unwrap();
        for (key, value) in [
            ("theme", "AIza-secret"),
            ("youtube_key", "AIza-secret"),
            ("ai_model.groq", "gsk_secret"),
            ("ai_model.nobody", "llama"),
            ("search_limit", "101"),
            ("search_limit", "-1"),
            ("unit_limit", "007"),
            // Only `ai_connect` may change an address.
            ("ai_address.custom", "https://example.com"),
        ] {
            let error = set(&connection, key, value).unwrap_err();
            assert_eq!(error.code, "invalid_setting");
            assert!(!error.to_string().contains(value));
        }
    }
}
