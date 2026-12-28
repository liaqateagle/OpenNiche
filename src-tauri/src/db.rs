//! Opens the SQLite database and keeps its schema up to date.

use std::path::Path;
use std::time::Duration;

use rusqlite::Connection;

use crate::error::{AppError, Result};

/// Migrations in order. The position (starting at 1) is the schema version.
/// Never edit a migration that has been released; add a new one.
const MIGRATIONS: &[&str] = &[include_str!("../migrations/0001_initial.sql")];

pub fn open(path: &Path) -> Result<Connection> {
    open_with(path, MIGRATIONS)
}

fn open_with(path: &Path, migrations: &[&str]) -> Result<Connection> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let mut connection = Connection::open(path)?;
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "foreign_keys", true)?;
    migrate(&mut connection, path, migrations)?;
    Ok(connection)
}

pub fn version(connection: &Connection) -> Result<usize> {
    let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    usize::try_from(version).map_err(|_| AppError::new("database", "invalid schema version"))
}

fn migrate(connection: &mut Connection, path: &Path, migrations: &[&str]) -> Result<()> {
    let current = version(connection)?;
    if current > migrations.len() {
        return Err(AppError::new(
            "database_too_new",
            format!(
                "schema version {current}, this app supports {}",
                migrations.len()
            ),
        ));
    }
    if current == migrations.len() {
        return Ok(());
    }
    // A new database has nothing to back up.
    if current > 0 {
        backup(connection, path, current)?;
    }
    for (index, sql) in migrations.iter().enumerate().skip(current) {
        // The version changes in the same transaction, so a failed migration
        // leaves the database exactly as it was.
        let transaction = connection.transaction()?;
        transaction.execute_batch(sql)?;
        transaction.pragma_update(None, "user_version", (index + 1) as i64)?;
        transaction.commit()?;
    }
    Ok(())
}

/// Saves a copy next to the database, such as `openniche.v1.backup.db`.
fn backup(connection: &Connection, path: &Path, version: usize) -> Result<()> {
    let target = path.with_extension(format!("v{version}.backup.db"));
    connection.backup("main", target, None::<fn(rusqlite::backup::Progress)>)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn count(connection: &Connection, sql: &str) -> i64 {
        connection.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    #[test]
    fn new_install_reaches_the_latest_version() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("new").join("openniche.db");
        let connection = open(&path).unwrap();

        assert_eq!(version(&connection).unwrap(), MIGRATIONS.len());
        assert_eq!(count(&connection, "PRAGMA foreign_keys"), 1);
        let mode: String = connection
            .pragma_query_value(None, "journal_mode", |row| row.get(0))
            .unwrap();
        assert_eq!(mode, "wal");
    }

    #[test]
    fn opening_again_keeps_data() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        open(&path)
            .unwrap()
            .execute("INSERT INTO projects (name) VALUES ('History')", [])
            .unwrap();

        let connection = open(&path).unwrap();
        assert_eq!(count(&connection, "SELECT count(*) FROM projects"), 1);
    }

    #[test]
    fn upgrade_keeps_data_and_makes_a_backup() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        let first = "CREATE TABLE a (x INTEGER); INSERT INTO a VALUES (7);";
        drop(open_with(&path, &[first]).unwrap());

        let connection = open_with(&path, &[first, "ALTER TABLE a ADD COLUMN y INTEGER;"]).unwrap();
        assert_eq!(version(&connection).unwrap(), 2);
        assert_eq!(count(&connection, "SELECT x FROM a WHERE y IS NULL"), 7);

        let saved = Connection::open(folder.path().join("openniche.v1.backup.db")).unwrap();
        assert_eq!(version(&saved).unwrap(), 1);
        assert_eq!(count(&saved, "SELECT x FROM a"), 7);
    }

    #[test]
    fn failed_upgrade_changes_nothing() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        let first = "CREATE TABLE a (x INTEGER);";
        drop(open_with(&path, &[first]).unwrap());

        assert!(open_with(&path, &[first, "CREATE TABLE b (x); BROKEN;"]).is_err());

        let connection = open_with(&path, &[first]).unwrap();
        assert_eq!(version(&connection).unwrap(), 1);
        assert_eq!(
            count(
                &connection,
                "SELECT count(*) FROM sqlite_master WHERE name = 'b'"
            ),
            0
        );
    }

    #[test]
    fn database_from_a_newer_app_is_refused() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        open(&path)
            .unwrap()
            .pragma_update(None, "user_version", 999)
            .unwrap();

        assert_eq!(open(&path).unwrap_err().code, "database_too_new");
    }

    #[test]
    fn deleting_youtube_data_keeps_user_work_and_clears_search_text() {
        let folder = tempfile::tempdir().unwrap();
        let connection = open(&folder.path().join("openniche.db")).unwrap();
        connection
            .execute_batch(
                "INSERT INTO videos (id, channel_id, title, fetched_at)
                     VALUES ('v1', 'c1', 'Roman roads', '2026-01-01T00:00:00Z');
                 INSERT INTO projects (id, name) VALUES (1, 'History');
                 INSERT INTO niches (id, project_id, name) VALUES (1, 1, 'Rome');
                 INSERT INTO evidence (niche_id, video_id) VALUES (1, 'v1');
                 INSERT INTO saved_items (kind, youtube_id, note) VALUES ('video', 'v1', 'good');",
            )
            .unwrap();
        let matches = "SELECT count(*) FROM videos_fts WHERE videos_fts MATCH 'roman'";
        assert_eq!(count(&connection, matches), 1);

        connection.execute("DELETE FROM videos", []).unwrap();

        assert_eq!(count(&connection, matches), 0);
        assert_eq!(count(&connection, "SELECT count(*) FROM evidence"), 1);
        assert_eq!(count(&connection, "SELECT count(*) FROM saved_items"), 1);
    }

    #[test]
    fn unknown_counts_stay_unknown() {
        let folder = tempfile::tempdir().unwrap();
        let connection = open(&folder.path().join("openniche.db")).unwrap();
        connection
            .execute(
                "INSERT INTO videos (id, channel_id, title, fetched_at)
                 VALUES ('v1', 'c1', 'Hidden likes', '2026-01-01T00:00:00Z')",
                [],
            )
            .unwrap();
        assert_eq!(
            count(
                &connection,
                "SELECT count(*) FROM videos WHERE likes IS NULL"
            ),
            1
        );
    }
}
