//! The user's own work: projects, niches, topics, drafts and more. The UI names
//! a table and columns from the list below and never sends SQL.

use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::error::{AppError, Result};

struct Table {
    name: &'static str,
    /// The UI may write these.
    columns: &'static [&'static str],
    /// The UI may only read these.
    fixed: &'static [&'static str],
    /// The column in `evidence` that points here.
    evidence: Option<&'static str>,
    /// How `item_tags` names these items.
    tags: Option<TagKey>,
    /// Saving the same item twice keeps the first one.
    unique: &'static [&'static str],
    insert: bool,
}

#[derive(Clone, Copy)]
enum TagKey {
    /// A fixed kind, and the row number as the item.
    Row(&'static str),
    /// The columns `kind` and `youtube_id`.
    YouTube,
}

const TABLES: &[Table] = &[
    Table {
        name: "projects",
        columns: &["name", "goal", "language", "region", "details"],
        fixed: &["created_at"],
        evidence: None,
        tags: None,
        unique: &[],
        insert: true,
    },
    Table {
        name: "niches",
        columns: &[
            "project_id",
            "name",
            "description",
            "audience",
            "reason",
            "details",
            "source",
            "status",
            "notes",
        ],
        fixed: &["created_at"],
        evidence: Some("niche_id"),
        tags: Some(TagKey::Row("niche")),
        unique: &[],
        insert: true,
    },
    Table {
        name: "topics",
        columns: &[
            "niche_id", "title", "angle", "hook", "outline", "details", "source", "status", "notes",
        ],
        fixed: &["created_at"],
        evidence: Some("topic_id"),
        tags: Some(TagKey::Row("topic")),
        unique: &[],
        insert: true,
    },
    Table {
        name: "drafts",
        columns: &[
            "topic_id",
            "title",
            "description",
            "tags",
            "script",
            "planned_at",
            "published_video_id",
            "details",
            "notes",
        ],
        fixed: &["created_at"],
        evidence: None,
        tags: None,
        unique: &[],
        insert: true,
    },
    Table {
        name: "transcripts",
        columns: &["video_id", "title", "text", "details"],
        fixed: &["created_at"],
        evidence: None,
        tags: None,
        unique: &[],
        insert: true,
    },
    Table {
        name: "saved_items",
        columns: &["kind", "youtube_id", "folder", "note"],
        fixed: &["created_at"],
        evidence: None,
        tags: Some(TagKey::YouTube),
        unique: &["kind", "youtube_id"],
        insert: true,
    },
    Table {
        name: "watchlist",
        columns: &["channel_id", "group_name", "auto_refresh", "note"],
        fixed: &["added_at", "checked_at"],
        evidence: None,
        tags: None,
        unique: &["channel_id"],
        insert: true,
    },
    Table {
        name: "searches",
        columns: &["saved", "watch"],
        fixed: &["query", "filters", "pages", "project_id", "created_at"],
        evidence: None,
        tags: None,
        unique: &[],
        insert: false,
    },
    Table {
        name: "alerts",
        columns: &["is_read"],
        fixed: &[
            "kind",
            "channel_id",
            "video_id",
            "old_title",
            "search_query",
            "fetched_at",
        ],
        evidence: None,
        tags: None,
        unique: &[],
        insert: false,
    },
];

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Row {
    /// Leave out to create a new item.
    pub id: Option<i64>,
    #[serde(default)]
    pub fields: Map<String, Value>,
    /// Video IDs. Leave out to keep them as they are.
    pub evidence: Option<Vec<String>>,
    pub tags: Option<Vec<String>>,
}

fn refused(reason: &str) -> AppError {
    AppError::new("invalid_request", reason)
}

fn table(name: &str) -> Result<&'static Table> {
    TABLES
        .iter()
        .find(|table| table.name == name)
        .ok_or_else(|| refused("unknown table"))
}

/// Rows with an exact value in one column, or all rows. Newest first.
pub fn list(
    connection: &Connection,
    name: &str,
    filter: Option<(&str, &Value)>,
) -> Result<Vec<Value>> {
    let table = table(name)?;
    let columns: Vec<&str> = table.columns.iter().chain(table.fixed).copied().collect();
    let mut sql = format!("SELECT rowid, {} FROM {name}", columns.join(", "));
    let mut values = Vec::new();
    if let Some((column, value)) = filter {
        if !columns.contains(&column) {
            return Err(refused("unknown column"));
        }
        sql.push_str(&format!(" WHERE {column} = ?1"));
        values.push(to_sql(value)?);
    }
    sql.push_str(" ORDER BY rowid DESC");

    let mut statement = connection.prepare(&sql)?;
    let mut rows = statement.query(params_from_iter(values))?;
    let mut found = Vec::new();
    while let Some(row) = rows.next()? {
        let mut item = Map::new();
        item.insert("id".into(), json!(row.get::<_, i64>(0)?));
        for (index, column) in columns.iter().enumerate() {
            item.insert((*column).into(), to_json(row.get_ref(index + 1)?));
        }
        found.push(item);
    }
    for item in &mut found {
        let id = item["id"].as_i64().unwrap_or_default();
        if let Some(column) = table.evidence {
            let sql = format!("SELECT video_id FROM evidence WHERE {column} = ?1 ORDER BY id");
            item.insert(
                "evidence".into(),
                json!(texts(connection, &sql, params![id])?),
            );
        }
        if let Some((kind, key)) = tag_key(table, connection, id)? {
            let sql = "SELECT name FROM item_tags JOIN tags ON tags.id = tag_id
                       WHERE kind = ?1 AND item_id = ?2 ORDER BY name";
            item.insert(
                // `drafts` has a column called tags, so this one has its own name.
                "labels".into(),
                json!(texts(connection, sql, params![kind, key])?),
            );
        }
    }
    Ok(found.into_iter().map(Value::Object).collect())
}

fn texts(connection: &Connection, sql: &str, values: impl rusqlite::Params) -> Result<Vec<String>> {
    let mut statement = connection.prepare_cached(sql)?;
    let rows = statement.query_map(values, |row| row.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Saves and removes rows in one transaction. Gives the IDs of the saved rows.
pub fn change(
    connection: &mut Connection,
    name: &str,
    save: &[Row],
    remove: &[i64],
) -> Result<Vec<i64>> {
    let table = table(name)?;
    let transaction = connection.transaction()?;
    let ids = save
        .iter()
        .map(|row| save_row(&transaction, table, row))
        .collect::<Result<Vec<_>>>()?;
    for id in remove {
        if let Some((kind, key)) = tag_key(table, &transaction, *id)? {
            transaction.execute(
                "DELETE FROM item_tags WHERE kind = ?1 AND item_id = ?2",
                params![kind, key],
            )?;
        }
        transaction.execute(&format!("DELETE FROM {name} WHERE rowid = ?1"), [id])?;
    }
    transaction.execute(
        "DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM item_tags)",
        [],
    )?;
    transaction.commit()?;
    Ok(ids)
}

fn save_row(connection: &Connection, table: &Table, row: &Row) -> Result<i64> {
    let name = table.name;
    let mut values = Vec::new();
    for (column, value) in &row.fields {
        if !table.columns.contains(&column.as_str()) {
            return Err(refused("unknown column"));
        }
        values.push(to_sql(value)?);
    }
    let columns: Vec<&str> = row.fields.keys().map(String::as_str).collect();

    let id = match row.id {
        Some(id) => {
            if !columns.is_empty() {
                let changes: Vec<String> = columns
                    .iter()
                    .enumerate()
                    .map(|(index, column)| format!("{column} = ?{}", index + 1))
                    .collect();
                values.push(SqlValue::Integer(id));
                let sql = format!(
                    "UPDATE {name} SET {} WHERE rowid = ?{}",
                    changes.join(", "),
                    values.len()
                );
                if connection.execute(&sql, params_from_iter(values))? == 0 {
                    return Err(AppError::new("not_found", "the item no longer exists"));
                }
            }
            id
        }
        None if !table.insert || columns.is_empty() => return Err(refused("cannot be created")),
        None => match existing(connection, table, row)? {
            Some(id) => id,
            None => {
                let marks = vec!["?"; columns.len()].join(", ");
                let sql = format!(
                    "INSERT INTO {name} ({}) VALUES ({marks})",
                    columns.join(", ")
                );
                connection.execute(&sql, params_from_iter(values))?;
                connection.last_insert_rowid()
            }
        },
    };

    if let Some(videos) = &row.evidence {
        let column = table.evidence.ok_or_else(|| refused("no evidence here"))?;
        crate::cache::check_ids(videos)?;
        connection.execute(&format!("DELETE FROM evidence WHERE {column} = ?1"), [id])?;
        let sql = format!("INSERT OR IGNORE INTO evidence ({column}, video_id) VALUES (?1, ?2)");
        for video in videos {
            connection.execute(&sql, params![id, video])?;
        }
    }
    if let Some(labels) = &row.tags {
        let (kind, key) =
            tag_key(table, connection, id)?.ok_or_else(|| refused("no labels here"))?;
        connection.execute(
            "DELETE FROM item_tags WHERE kind = ?1 AND item_id = ?2",
            params![kind, key],
        )?;
        for label in labels.iter().map(|label| label.trim()) {
            if label.is_empty() || label.chars().count() > 50 {
                return Err(refused("label empty or too long"));
            }
            connection.execute("INSERT OR IGNORE INTO tags (name) VALUES (?1)", [label])?;
            connection.execute(
                "INSERT OR IGNORE INTO item_tags (tag_id, kind, item_id)
                 SELECT id, ?2, ?3 FROM tags WHERE name = ?1",
                params![label, kind, key],
            )?;
        }
    }
    Ok(id)
}

fn existing(connection: &Connection, table: &Table, row: &Row) -> Result<Option<i64>> {
    if table.unique.is_empty() {
        return Ok(None);
    }
    let mut values = Vec::new();
    let mut tests = Vec::new();
    for (index, column) in table.unique.iter().enumerate() {
        let value = row.fields.get(*column).ok_or_else(|| refused("missing"))?;
        values.push(to_sql(value)?);
        tests.push(format!("{column} = ?{}", index + 1));
    }
    let sql = format!(
        "SELECT rowid FROM {} WHERE {}",
        table.name,
        tests.join(" AND ")
    );
    Ok(connection
        .query_row(&sql, params_from_iter(values), |row| row.get(0))
        .optional()?)
}

fn tag_key(table: &Table, connection: &Connection, id: i64) -> Result<Option<(String, String)>> {
    match table.tags {
        None => Ok(None),
        Some(TagKey::Row(kind)) => Ok(Some((kind.to_string(), id.to_string()))),
        Some(TagKey::YouTube) => Ok(connection
            .prepare_cached("SELECT kind, youtube_id FROM saved_items WHERE rowid = ?1")?
            .query_row([id], |row| Ok((row.get(0)?, row.get(1)?)))
            .optional()?),
    }
}

fn to_sql(value: &Value) -> Result<SqlValue> {
    Ok(match value {
        Value::Null => SqlValue::Null,
        Value::Bool(value) => SqlValue::Integer(i64::from(*value)),
        Value::String(text) => SqlValue::Text(text.clone()),
        Value::Number(number) => SqlValue::Integer(
            number
                .as_i64()
                .ok_or_else(|| refused("not a whole number"))?,
        ),
        _ => return Err(refused("not a simple value")),
    })
}

fn to_json(value: ValueRef) -> Value {
    match value {
        ValueRef::Integer(number) => json!(number),
        ValueRef::Real(number) => json!(number),
        ValueRef::Text(text) => json!(String::from_utf8_lossy(text)),
        ValueRef::Null | ValueRef::Blob(_) => Value::Null,
    }
}

/// A shared project: everything is saved, or nothing.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Import {
    project: Row,
    niches: Vec<ImportedNiche>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ImportedNiche {
    niche: Row,
    topics: Vec<Row>,
}

pub fn import(connection: &mut Connection, file: Import) -> Result<i64> {
    let transaction = connection.transaction()?;
    let new = |mut row: Row, parent: Option<(&str, i64)>| {
        // IDs from another computer mean nothing here.
        row.id = None;
        if let Some((column, id)) = parent {
            row.fields.insert(column.into(), json!(id));
        }
        row
    };
    let project = save_row(&transaction, table("projects")?, &new(file.project, None))?;
    for item in file.niches {
        let niche = new(item.niche, Some(("project_id", project)));
        let niche = save_row(&transaction, table("niches")?, &niche)?;
        for topic in item.topics {
            let topic = new(topic, Some(("niche_id", niche)));
            save_row(&transaction, table("topics")?, &topic)?;
        }
    }
    transaction.commit()?;
    Ok(project)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn row(value: Value) -> Row {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn saves_lists_changes_and_removes() {
        let mut db = open_in_memory().unwrap();
        let project = change(
            &mut db,
            "projects",
            &[row(json!({ "fields": { "name": "History" } }))],
            &[],
        )
        .unwrap()[0];
        let new = json!({ "fields": { "project_id": project, "name": "Food" },
            "evidence": ["b", "a", "b"], "tags": ["Fun", "fun", "easy"] });
        let id = change(&mut db, "niches", &[row(new)], &[]).unwrap()[0];

        let found = list(&db, "niches", Some(("project_id", &json!(project)))).unwrap();
        assert_eq!(found[0]["evidence"], json!(["b", "a"]));
        assert_eq!(found[0]["labels"], json!(["easy", "Fun"]));
        assert_eq!(found[0]["status"], "new");

        // Evidence and labels stay when they are not mentioned.
        let edit = json!({ "id": id, "fields": { "status": "shortlisted" } });
        change(&mut db, "niches", &[row(edit)], &[]).unwrap();
        let found = list(&db, "niches", None).unwrap();
        assert_eq!(found[0]["status"], "shortlisted");
        assert_eq!(found[0]["evidence"], json!(["b", "a"]));

        change(&mut db, "niches", &[], &[id]).unwrap();
        for table in ["niches", "evidence", "tags", "item_tags"] {
            let sql = format!("SELECT count(*) FROM {table}");
            let left: i64 = db.query_row(&sql, [], |row| row.get(0)).unwrap();
            assert_eq!(left, 0, "{table}");
        }
    }

    #[test]
    fn saving_the_same_video_twice_keeps_the_note() {
        let mut db = open_in_memory().unwrap();
        let item = |note: &str| {
            row(
                json!({ "fields": { "kind": "video", "youtube_id": "v1", "note": note },
                "tags": ["x"] }),
            )
        };
        let first = change(&mut db, "saved_items", &[item("mine")], &[]).unwrap();
        let second = change(&mut db, "saved_items", &[item("")], &[]).unwrap();
        assert_eq!(first, second);
        let found = list(&db, "saved_items", None).unwrap();
        assert_eq!((found.len(), &found[0]["note"]), (1, &json!("mine")));
        assert_eq!(found[0]["labels"], json!(["x"]));
    }

    #[test]
    fn one_bad_row_saves_nothing_and_names_are_checked() {
        let mut db = open_in_memory().unwrap();
        let good = json!({ "fields": { "name": "A" } });
        for bad in [
            json!({ "fields": { "name": null } }),
            json!({ "fields": { "created_at": "x" } }),
            json!({ "fields": { "name = '' --": "x" } }),
            json!({ "fields": { "name": ["x"] } }),
            json!({ "fields": {} }),
            json!({ "id": 999, "fields": { "name": "x" } }),
        ] {
            let rows = [row(good.clone()), row(bad)];
            assert!(change(&mut db, "projects", &rows, &[]).is_err());
        }
        assert!(list(&db, "projects", None).unwrap().is_empty());
        for name in ["settings", "videos", "projects; DROP TABLE topics"] {
            assert!(list(&db, name, None).is_err());
        }
        assert!(list(&db, "projects", Some(("1=1 --", &json!(1)))).is_err());
        let search = row(json!({ "fields": { "saved": 1 } }));
        assert!(change(&mut db, "searches", &[search], &[]).is_err());
    }

    #[test]
    fn imports_a_project_completely_or_not_at_all() {
        let mut db = open_in_memory().unwrap();
        let file = |topic: Value| -> Import {
            serde_json::from_value(json!({
                "project": { "id": 77, "fields": { "name": "Shared" } },
                "niches": [{
                    "niche": { "fields": { "name": "Food" }, "evidence": ["v1"] },
                    "topics": [{ "fields": topic }],
                }],
            }))
            .unwrap()
        };
        assert!(import(&mut db, file(json!({ "title": "T", "status": "bad" }))).is_err());
        assert!(list(&db, "projects", None).unwrap().is_empty());

        import(&mut db, file(json!({ "title": "T" }))).unwrap();
        let niche = &list(&db, "niches", None).unwrap()[0];
        let topic = &list(&db, "topics", None).unwrap()[0];
        assert_eq!(topic["niche_id"], niche["id"]);
    }
}
