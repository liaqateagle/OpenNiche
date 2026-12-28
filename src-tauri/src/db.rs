//! Opens the SQLite database and keeps its schema up to date.

use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::{backup::Backup, Connection, OpenFlags};

use crate::error::{AppError, Result};

/// Migrations in order. The position (starting at 1) is the schema version.
/// Never edit a migration that has been released; add a new one.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/0001_initial.sql"),
    include_str!("../migrations/0002_search_complete.sql"),
    include_str!("../migrations/0003_planner_and_alerts.sql"),
];

/// Tables that fall under the 30-day rule. Each has a `fetched_at` column.
pub const YOUTUBE_TABLES: [&str; 6] = [
    "videos",
    "channels",
    "search_results",
    "comments_cache",
    "alerts",
    "stats_history",
];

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
    let current = version(&connection)?;
    migrate(&mut connection, path, migrations, current)?;
    Ok(connection)
}

pub fn version(connection: &Connection) -> Result<usize> {
    let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    usize::try_from(version).map_err(|_| AppError::new("database", "invalid schema version"))
}

/// `saved` is the version worth copying first; 0 means there is nothing to lose.
fn migrate(
    connection: &mut Connection,
    path: &Path,
    migrations: &[&str],
    saved: usize,
) -> Result<()> {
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
    if saved > 0 {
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

/// The automatic copy made before a risky change, such as
/// `openniche.v1.backup.db` next to the database.
fn backup(connection: &Connection, path: &Path, version: usize) -> Result<()> {
    save_copy(connection, &automatic_copy(path, &format!("v{version}")))
}

fn automatic_copy(path: &Path, label: &str) -> PathBuf {
    path.with_extension(format!("{label}.backup.db"))
}

/// Writes a copy of the user's work as one plain file. YouTube data is left
/// out: a file on disk cannot follow the 30-day rule.
pub fn save_copy(connection: &Connection, target: &Path) -> Result<()> {
    // Written under another name first, so a failure cannot damage a good file.
    let mut name = target.as_os_str().to_owned();
    name.push(".part");
    let part = PathBuf::from(name);
    if part.exists() {
        std::fs::remove_file(&part)?;
    }
    {
        let mut copy = Connection::open(&part)?;
        copy_all(connection, &mut copy)?;
        delete_youtube_data(&mut copy)?;
        // Without WAL there are no extra files next to the copy.
        copy.pragma_update(None, "journal_mode", "DELETE")?;
    }
    std::fs::rename(&part, target)?;
    Ok(())
}

fn copy_all(from: &Connection, to: &mut Connection) -> Result<()> {
    Backup::new(from, to)?.run_to_completion(1000, Duration::from_millis(5), None)?;
    Ok(())
}

fn migrated_in_memory(migrations: &[&str]) -> Result<Connection> {
    let mut connection = Connection::open_in_memory()?;
    connection.pragma_update(None, "foreign_keys", true)?;
    migrate(&mut connection, Path::new(""), migrations, 0)?;
    Ok(connection)
}

/// Replaces everything with the contents of a backup file. The file is
/// untrusted: it must have exactly the tables and triggers that we create.
pub fn restore(connection: &mut Connection, path: &Path, file: &Path) -> Result<()> {
    let invalid = |_| AppError::new("backup_invalid", "not an OpenNiche backup");
    let source =
        Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(invalid)?;
    source
        .pragma_update(None, "trusted_schema", false)
        .map_err(invalid)?;
    let found = version(&source).map_err(|_| AppError::new("backup_invalid", "no version"))?;
    if found > MIGRATIONS.len() {
        return Err(AppError::new("backup_too_new", "made by a newer app"));
    }
    let expected = schema(&migrated_in_memory(&MIGRATIONS[..found])?)?;
    let healthy: String = source
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(invalid)?;
    if found == 0 || healthy != "ok" || schema(&source)? != expected {
        return Err(AppError::new("backup_invalid", "unexpected contents"));
    }

    save_copy(connection, &automatic_copy(path, "before-restore"))?;
    replace(connection, &source)?;
    // The copy above is enough, so `saved` is 0.
    migrate(connection, path, MIGRATIONS, 0)
}

/// Every table, index and trigger with the text that created it.
fn schema(connection: &Connection) -> Result<Vec<(String, String, Option<String>)>> {
    let mut statement =
        connection.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name")?;
    let rows = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn replace(connection: &mut Connection, source: &Connection) -> Result<()> {
    copy_all(source, connection)?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "foreign_keys", true)?;
    // Otherwise old contents could stay behind in the log file.
    connection.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
    Ok(())
}

/// Deletes all data and the automatic copies. Backups that the user saved
/// elsewhere are left alone.
pub fn erase(connection: &mut Connection, path: &Path) -> Result<()> {
    replace(connection, &migrated_in_memory(MIGRATIONS)?)?;
    let labels = (1..=MIGRATIONS.len())
        .map(|version| format!("v{version}"))
        .chain(["before-restore".to_string()]);
    for label in labels {
        let copy = automatic_copy(path, &label);
        if copy.exists() {
            std::fs::remove_file(copy)?;
        }
    }
    Ok(())
}

/// Deletes everything that came from YouTube and keeps the user's own work.
pub fn clear_youtube(connection: &mut Connection) -> Result<()> {
    delete_youtube_data(connection)?;
    connection.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
    Ok(())
}

fn delete_youtube_data(connection: &mut Connection) -> Result<()> {
    let transaction = connection.transaction()?;
    for table in YOUTUBE_TABLES {
        if transaction.table_exists(None, table)? {
            transaction.execute(&format!("DELETE FROM {table}"), [])?;
        }
    }
    transaction.commit()?;
    // Removes the deleted text from the file itself.
    connection.execute_batch("VACUUM")?;
    Ok(())
}

pub fn size_in_bytes(connection: &Connection) -> Result<i64> {
    Ok(connection.query_row(
        "SELECT page_count * page_size FROM pragma_page_count, pragma_page_size",
        [],
        |row| row.get(0),
    )?)
}

#[cfg(test)]
pub fn open_in_memory() -> Result<Connection> {
    migrated_in_memory(MIGRATIONS)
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

    fn projects(connection: &Connection) -> i64 {
        count(connection, "SELECT count(*) FROM projects")
    }

    #[test]
    fn backup_and_restore_bring_work_back() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        let file = folder.path().join("my backup.db");
        let mut connection = open(&path).unwrap();
        connection
            .execute("INSERT INTO projects (name) VALUES ('History')", [])
            .unwrap();
        save_copy(&connection, &file).unwrap();
        save_copy(&connection, &file).unwrap(); // replacing an older backup works
        connection.execute("DELETE FROM projects", []).unwrap();

        restore(&mut connection, &path, &file).unwrap();
        assert_eq!(projects(&connection), 1);
        assert_eq!(count(&connection, "PRAGMA foreign_keys"), 1);

        // The state before restoring was kept too, and it survives a restart.
        let before = Connection::open(automatic_copy(&path, "before-restore")).unwrap();
        assert_eq!(projects(&before), 0);
        drop(connection);
        assert_eq!(projects(&open(&path).unwrap()), 1);
    }

    #[test]
    fn restore_refuses_other_files_and_changes_nothing() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        let mut connection = open(&path).unwrap();
        connection
            .execute("INSERT INTO projects (name) VALUES ('History')", [])
            .unwrap();

        let text = folder.path().join("text.db");
        std::fs::write(&text, "this is not a database, just some longer text").unwrap();
        let empty = folder.path().join("empty.db");
        std::fs::write(&empty, "").unwrap();
        let changed = folder.path().join("changed.db");
        save_copy(&connection, &changed).unwrap();
        Connection::open(&changed)
            .unwrap()
            .execute_batch(
                "CREATE TRIGGER evil AFTER INSERT ON niches BEGIN DELETE FROM projects; END;",
            )
            .unwrap();
        let newer = folder.path().join("newer.db");
        save_copy(&connection, &newer).unwrap();
        Connection::open(&newer)
            .unwrap()
            .pragma_update(None, "user_version", 999)
            .unwrap();

        for (file, code) in [
            (text, "backup_invalid"),
            (empty, "backup_invalid"),
            (changed, "backup_invalid"),
            (newer, "backup_too_new"),
            (folder.path().join("missing.db"), "backup_invalid"),
        ] {
            let error = restore(&mut connection, &path, &file).unwrap_err();
            assert_eq!(error.code, code, "{}", file.display());
        }
        assert_eq!(projects(&connection), 1);
    }

    #[test]
    fn erase_leaves_no_trace_on_disk() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("openniche.db");
        let mut connection = open(&path).unwrap();
        connection
            .execute("INSERT INTO projects (name) VALUES ('PRIVATE-WORK')", [])
            .unwrap();
        save_copy(&connection, &automatic_copy(&path, "v1")).unwrap();

        erase(&mut connection, &path).unwrap();

        assert_eq!(projects(&connection), 0);
        assert_eq!(version(&connection).unwrap(), MIGRATIONS.len());
        for file in std::fs::read_dir(folder.path()).unwrap() {
            let bytes = std::fs::read(file.unwrap().path()).unwrap();
            assert!(!bytes.windows(12).any(|part| part == b"PRIVATE-WORK"));
        }
        connection
            .execute("INSERT INTO projects (name) VALUES ('New')", [])
            .unwrap();
    }

    #[test]
    fn clearing_youtube_data_keeps_the_users_work() {
        let mut connection = open_in_memory().unwrap();
        connection
            .execute_batch(
                "INSERT INTO videos (id, channel_id, title, fetched_at)
                     VALUES ('v1', 'c1', 'Roads', '2026-01-01T00:00:00Z');
                 INSERT INTO searches (id, query) VALUES (1, 'roads');
                 INSERT INTO search_results VALUES (1, 1, 'v1', '2026-01-01T00:00:00Z');
                 INSERT INTO saved_items (kind, youtube_id) VALUES ('video', 'v1');",
            )
            .unwrap();
        clear_youtube(&mut connection).unwrap();
        for (table, left) in [
            ("videos", 0),
            ("search_results", 0),
            ("searches", 1),
            ("saved_items", 1),
        ] {
            let sql = format!("SELECT count(*) FROM {table}");
            assert_eq!(count(&connection, &sql), left, "{table}");
        }
        assert!(size_in_bytes(&connection).unwrap() > 0);
    }
}
