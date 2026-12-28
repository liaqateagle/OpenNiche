//! User settings. Keys and passwords never belong here.

use std::collections::BTreeMap;

use rusqlite::Connection;

use crate::error::{AppError, Result};

/// Every known setting with its allowed values. The first value is the default.
const SETTINGS: &[(&str, &[&str])] = &[
    ("theme", &["system", "light", "dark"]),
    ("language", &["en"]),
];

fn allowed(key: &str) -> Option<&'static [&'static str]> {
    SETTINGS
        .iter()
        .find(|(name, _)| *name == key)
        .map(|(_, values)| *values)
}

/// All settings. Missing or no longer valid values fall back to the default.
pub fn all(connection: &Connection) -> Result<BTreeMap<String, String>> {
    let mut settings: BTreeMap<String, String> = SETTINGS
        .iter()
        .map(|(key, values)| (key.to_string(), values[0].to_string()))
        .collect();
    let mut statement = connection.prepare("SELECT key, value FROM settings")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    for row in rows {
        let (key, value) = row?;
        if allowed(&key).is_some_and(|values| values.contains(&value.as_str())) {
            settings.insert(key, value);
        }
    }
    Ok(settings)
}

pub fn set(connection: &Connection, key: &str, value: &str) -> Result<()> {
    if !allowed(key).is_some_and(|values| values.contains(&value)) {
        // The value is left out on purpose: it could be a key pasted by mistake.
        return Err(AppError::new(
            "invalid_setting",
            "unknown setting or value not allowed",
        ));
    }
    connection.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        (key, value),
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_survive_a_restart() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        {
            let connection = crate::db::open(&path).unwrap();
            assert_eq!(all(&connection).unwrap()["theme"], "system");
            set(&connection, "theme", "light").unwrap();
            set(&connection, "theme", "dark").unwrap();
        }
        let connection = crate::db::open(&path).unwrap();
        assert_eq!(all(&connection).unwrap()["theme"], "dark");
    }

    #[test]
    fn unknown_settings_are_refused_without_repeating_the_value() {
        let folder = tempfile::tempdir().unwrap();
        let connection = crate::db::open(&folder.path().join("openniche.db")).unwrap();
        for (key, value) in [("theme", "AIza-secret"), ("youtube_key", "AIza-secret")] {
            let error = set(&connection, key, value).unwrap_err();
            assert_eq!(error.code, "invalid_setting");
            assert!(!serde_json::to_string(&error).unwrap().contains("AIza"));
        }
    }
}
