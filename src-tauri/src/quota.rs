//! Counts what this app uses of the daily YouTube quota.

use chrono::{DateTime, Utc};
use chrono_tz::America::Los_Angeles;
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;

use crate::error::{AppError, Result};
use crate::settings;

/// `search.list` has its own daily limit. Everything else shares the units.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Cost {
    #[allow(dead_code, reason = "used by search in phase 3")]
    Search,
    Units(u32),
}

/// What was reserved, so that it can be given back.
#[must_use]
pub struct Reservation {
    date: String,
    cost: Cost,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    pub searches: u32,
    pub search_limit: u32,
    pub units: u32,
    pub unit_limit: u32,
}

/// Google resets the quota at midnight Pacific time.
fn pacific_date(now: DateTime<Utc>) -> String {
    now.with_timezone(&Los_Angeles)
        .format("%Y-%m-%d")
        .to_string()
}

pub fn usage(connection: &Connection, now: DateTime<Utc>) -> Result<Usage> {
    let used: Option<(u32, u32)> = connection
        .query_row(
            "SELECT searches, units FROM quota_log WHERE pacific_date = ?1",
            [pacific_date(now)],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let (searches, units) = used.unwrap_or_default();
    Ok(Usage {
        searches,
        search_limit: settings::number(connection, "search_limit")?,
        units,
        unit_limit: settings::number(connection, "unit_limit")?,
    })
}

/// Counts a request before it is sent, or refuses it at the user's limit.
pub fn reserve(connection: &mut Connection, now: DateTime<Utc>, cost: Cost) -> Result<Reservation> {
    let transaction = connection.transaction()?;
    let used = usage(&transaction, now)?;
    let over = match cost {
        Cost::Search => used.searches + 1 > used.search_limit,
        Cost::Units(units) => used.units + units > used.unit_limit,
    };
    if over {
        return Err(AppError::new("quota_own_limit", "daily limit reached"));
    }
    let reservation = Reservation {
        date: pacific_date(now),
        cost,
    };
    add(&transaction, &reservation, 1)?;
    transaction.commit()?;
    Ok(reservation)
}

/// Gives back a reservation. Only for requests that never reached Google.
pub fn refund(connection: &Connection, reservation: Reservation) -> Result<()> {
    add(connection, &reservation, -1)
}

fn add(connection: &Connection, reservation: &Reservation, sign: i64) -> Result<()> {
    let (searches, units) = match reservation.cost {
        Cost::Search => (sign, 0),
        Cost::Units(units) => (0, sign * i64::from(units)),
    };
    connection.execute(
        "INSERT INTO quota_log (pacific_date, searches, units)
         VALUES (?1, max(0, ?2), max(0, ?3))
         ON CONFLICT (pacific_date) DO UPDATE SET
             searches = max(0, searches + ?2), units = max(0, units + ?3)",
        (&reservation.date, searches, units),
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn at(text: &str) -> DateTime<Utc> {
        text.parse().unwrap()
    }

    #[test]
    fn the_day_changes_at_midnight_pacific_time() {
        // Winter: UTC-8. Summer: UTC-7.
        assert_eq!(pacific_date(at("2026-12-28T07:59:59Z")), "2026-12-27");
        assert_eq!(pacific_date(at("2026-12-28T08:00:00Z")), "2026-12-28");
        assert_eq!(pacific_date(at("2026-07-01T06:59:59Z")), "2026-06-30");
        assert_eq!(pacific_date(at("2026-07-01T07:00:00Z")), "2026-07-01");
    }

    #[test]
    fn counts_searches_and_units_apart_and_resets_daily() {
        let mut connection = db::open_in_memory().unwrap();
        let today = at("2026-12-28T12:00:00Z");
        let _ = reserve(&mut connection, today, Cost::Search).unwrap();
        let units = reserve(&mut connection, today, Cost::Units(3)).unwrap();
        let used = usage(&connection, today).unwrap();
        assert_eq!((used.searches, used.units), (1, 3));

        refund(&connection, units).unwrap();
        let used = usage(&connection, today).unwrap();
        assert_eq!((used.searches, used.units), (1, 0));

        let tomorrow = usage(&connection, at("2026-12-29T12:00:00Z")).unwrap();
        assert_eq!((tomorrow.searches, tomorrow.units), (0, 0));
    }

    #[test]
    fn stops_at_the_users_limit() {
        let mut connection = db::open_in_memory().unwrap();
        settings::set(&connection, "search_limit", "1").unwrap();
        let now = at("2026-12-28T12:00:00Z");
        let _ = reserve(&mut connection, now, Cost::Search).unwrap();
        let error = reserve(&mut connection, now, Cost::Search).err().unwrap();
        assert_eq!(error.code, "quota_own_limit");
        assert_eq!(usage(&connection, now).unwrap().searches, 1);
        let _ = reserve(&mut connection, now, Cost::Units(1)).unwrap();
    }
}
