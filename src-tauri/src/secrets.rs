//! API keys. They live in the operating system's keychain, or only in memory
//! when the user chooses "this session only". Nothing here returns a key to the
//! UI, and no key is ever part of an error.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};

use keyring_core::{CredentialStore, Entry, Error as KeychainError};
use serde::Serialize;
use zeroize::Zeroizing;

use crate::error::{AppError, Result};

const SERVICE: &str = "io.github.openniche";
const MAX_KEY_LENGTH: usize = 1024;

/// A key in memory. It is wiped when dropped and has no `Debug` or `Serialize`.
pub struct Key(Zeroizing<String>);

impl Key {
    /// Cleans pasted text and refuses text that cannot be a key.
    pub fn parse(text: &str) -> Result<Self> {
        let text = text.trim();
        let valid = !text.is_empty()
            && text.len() <= MAX_KEY_LENGTH
            && text.chars().all(|c| c.is_ascii_graphic());
        if !valid {
            return Err(AppError::new("key_format", "not a key"));
        }
        Ok(Self(Zeroizing::new(text.to_string())))
    }

    pub fn expose(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum KeyStatus {
    None,
    Saved,
    Session,
}

pub struct Secrets {
    store: Option<Arc<CredentialStore>>,
    session: Mutex<HashMap<String, Zeroizing<String>>>,
}

impl Secrets {
    /// Connects to the keychain. Without one, keys can still be used for this
    /// session.
    pub fn open() -> Self {
        Self::with_store(native_store())
    }

    fn with_store(store: Option<Arc<CredentialStore>>) -> Self {
        Self {
            store,
            session: Mutex::default(),
        }
    }

    pub fn has_keychain(&self) -> bool {
        self.store.is_some()
    }

    fn session(&self) -> Result<MutexGuard<'_, HashMap<String, Zeroizing<String>>>> {
        self.session
            .lock()
            .map_err(|_| AppError::new("unknown", "an earlier operation failed"))
    }

    fn entry(&self, name: &str) -> Result<Entry> {
        let store = self.store.as_ref().ok_or_else(no_keychain)?;
        Entry::new_in_store(store, SERVICE, name).map_err(|error| keychain_error(&error))
    }

    pub fn save(&self, name: &str, key: &Key, session_only: bool) -> Result<()> {
        if session_only {
            // An older saved key must not come back after a restart.
            // A keychain that refuses access must not stop a session key.
            if self.has_keychain() {
                let _ = self.delete_saved(name);
            }
            self.session()?.insert(name.to_string(), key.0.clone());
        } else {
            self.entry(name)?
                .set_password(key.expose())
                .map_err(|error| keychain_error(&error))?;
            self.session()?.remove(name);
        }
        Ok(())
    }

    /// The key, or the error `key_missing`.
    pub fn get(&self, name: &str) -> Result<Key> {
        self.find(name)?
            .map(|(key, _)| key)
            .ok_or_else(|| AppError::new("key_missing", "no key is set"))
    }

    pub fn status(&self, name: &str) -> Result<KeyStatus> {
        Ok(self
            .find(name)?
            .map_or(KeyStatus::None, |(_, status)| status))
    }

    fn find(&self, name: &str) -> Result<Option<(Key, KeyStatus)>> {
        if let Some(key) = self.session()?.get(name) {
            return Ok(Some((Key(key.clone()), KeyStatus::Session)));
        }
        if !self.has_keychain() {
            return Ok(None);
        }
        match self.entry(name)?.get_password() {
            Ok(key) => Ok(Some((Key(Zeroizing::new(key)), KeyStatus::Saved))),
            Err(KeychainError::NoEntry) => Ok(None),
            Err(error) => Err(keychain_error(&error)),
        }
    }

    pub fn delete(&self, name: &str) -> Result<()> {
        self.session()?.remove(name);
        if self.has_keychain() {
            self.delete_saved(name)?;
        }
        Ok(())
    }

    fn delete_saved(&self, name: &str) -> Result<()> {
        match self.entry(name)?.delete_credential() {
            Ok(()) | Err(KeychainError::NoEntry) => Ok(()),
            Err(error) => Err(keychain_error(&error)),
        }
    }
}

fn no_keychain() -> AppError {
    AppError::new("keychain_unavailable", "no keychain service")
}

/// Only the kind of error is kept: some keychain errors carry the stored bytes.
fn keychain_error(error: &KeychainError) -> AppError {
    let detail = match error {
        KeychainError::NoStorageAccess(_) => "access was refused",
        KeychainError::PlatformFailure(_) => "the system reported a failure",
        KeychainError::TooLong(..) => "the key is too long for this system",
        _ => "the entry could not be used",
    };
    AppError::new("keychain_unavailable", detail)
}

#[cfg(target_os = "windows")]
fn native_store() -> Option<Arc<CredentialStore>> {
    windows_native_keyring_store::Store::new()
        .ok()
        .map(|store| store as Arc<CredentialStore>)
}

#[cfg(target_os = "macos")]
fn native_store() -> Option<Arc<CredentialStore>> {
    apple_native_keyring_store::keychain::Store::new()
        .ok()
        .map(|store| store as Arc<CredentialStore>)
}

#[cfg(target_os = "linux")]
fn native_store() -> Option<Arc<CredentialStore>> {
    zbus_secret_service_keyring_store::Store::new()
        .ok()
        .map(|store| store as Arc<CredentialStore>)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn with_test_keychain() -> Secrets {
        let store = keyring_core::mock::Store::new().unwrap();
        Secrets::with_store(Some(store as Arc<CredentialStore>))
    }

    #[test]
    fn saves_replaces_and_deletes() {
        let secrets = with_test_keychain();
        assert_eq!(secrets.status("youtube").unwrap(), KeyStatus::None);
        assert_eq!(secrets.get("youtube").err().unwrap().code, "key_missing");

        for text in ["first", "second"] {
            secrets
                .save("youtube", &Key::parse(text).unwrap(), false)
                .unwrap();
            assert_eq!(secrets.get("youtube").unwrap().expose(), text);
        }
        assert_eq!(secrets.status("youtube").unwrap(), KeyStatus::Saved);
        assert_eq!(secrets.status("ai.groq").unwrap(), KeyStatus::None);

        secrets.delete("youtube").unwrap();
        secrets.delete("youtube").unwrap();
        assert_eq!(secrets.status("youtube").unwrap(), KeyStatus::None);
    }

    #[test]
    fn session_key_replaces_the_saved_one() {
        let secrets = with_test_keychain();
        secrets
            .save("youtube", &Key::parse("old").unwrap(), false)
            .unwrap();
        secrets
            .save("youtube", &Key::parse("temporary").unwrap(), true)
            .unwrap();
        assert_eq!(secrets.status("youtube").unwrap(), KeyStatus::Session);
        assert_eq!(secrets.get("youtube").unwrap().expose(), "temporary");

        // What a restart does.
        secrets.session().unwrap().clear();
        assert_eq!(secrets.status("youtube").unwrap(), KeyStatus::None);
    }

    #[test]
    fn works_for_one_session_without_a_keychain() {
        let secrets = Secrets::with_store(None);
        let key = Key::parse("secret-key").unwrap();
        let error = secrets.save("youtube", &key, false).unwrap_err();
        assert_eq!(error.code, "keychain_unavailable");

        secrets.save("youtube", &key, true).unwrap();
        assert_eq!(secrets.status("youtube").unwrap(), KeyStatus::Session);
        secrets.delete("youtube").unwrap();
        assert_eq!(secrets.status("youtube").unwrap(), KeyStatus::None);
    }

    #[test]
    fn cleans_pasted_text_and_never_repeats_it() {
        assert_eq!(Key::parse("  abc-123\r\n").unwrap().expose(), "abc-123");
        for text in [
            "",
            "   ",
            "two words",
            "key\nother",
            "clé",
            &"x".repeat(2000),
        ] {
            let error = Key::parse(text).err().unwrap();
            assert_eq!(error.code, "key_format");
            assert_eq!(error.message, "not a key");
        }
    }

    /// Uses the real keychain, so it runs only when asked:
    /// `cargo test real_keychain -- --ignored`
    #[test]
    #[ignore = "writes to the real keychain"]
    fn real_keychain_round_trip() {
        let name = "test.round-trip";
        let secrets = Secrets::open();
        secrets
            .save(name, &Key::parse("not-a-real-key").unwrap(), false)
            .unwrap();
        let after_restart = Secrets::open();
        let found = after_restart
            .get(name)
            .map(|key| key.expose() == "not-a-real-key");
        after_restart.delete(name).unwrap();
        assert!(found.unwrap());
        assert_eq!(secrets.status(name).unwrap(), KeyStatus::None);
    }
}
