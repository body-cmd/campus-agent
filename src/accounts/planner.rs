use super::*;
use std::collections::{HashMap, HashSet};

const SECTIONS: [&str; 3] = ["timetable", "deadlines", "bookmarks"];

fn text(v: &Value, max: usize) -> bool {
    v.as_str()
        .is_some_and(|s| s.len() <= max && !s.trim().is_empty())
}
fn date(v: &Value) -> bool {
    let Some(s) = v.as_str() else { return false };
    if s.is_empty() {
        return true;
    }
    if s.len() != 10
        || !s.bytes().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                c == b'-'
            } else {
                c.is_ascii_digit()
            }
        })
    {
        return false;
    }
    let year: u32 = s[..4].parse().unwrap();
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let max = match &s[5..7] {
        "02" if leap => 29,
        "02" => 28,
        "04" | "06" | "09" | "11" => 30,
        "01" | "03" | "05" | "07" | "08" | "10" | "12" => 31,
        _ => return false,
    };
    year > 0 && (1..=max).contains(&s[8..].parse::<u32>().unwrap())
}
fn time(s: &str) -> bool {
    matches!(
        s.as_bytes(),
        [b'0'..=b'1', b'0'..=b'9', b':', b'0'..=b'5', b'0'..=b'9']
            | [b'2', b'0'..=b'3', b':', b'0'..=b'5', b'0'..=b'9']
    )
}
fn bookmark(s: &str) -> bool {
    if s.len() > 8192
        || s.chars()
            .any(|c| c.is_whitespace() || c.is_control() || c == '\\')
    {
        return false;
    }
    let Some((scheme, rest)) = s.split_once("://") else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if !scheme.eq_ignore_ascii_case("https") || authority.contains('@') {
        return false;
    }
    let Ok(parsed) = authority.parse::<axum::http::uri::Authority>() else {
        return false;
    };
    let host = parsed.host();
    if host.is_empty()
        || (host.starts_with('[')
            && host
                .trim_matches(['[', ']'])
                .parse::<std::net::Ipv6Addr>()
                .is_err())
    {
        return false;
    }
    authority.len() == host.len() || parsed.port_u16().is_some_and(|p| p != 0)
}
fn valid(section: &str, items: &Value) -> bool {
    let Some(rows) = items.as_array() else {
        return false;
    };
    let mut seen = HashSet::new();
    rows.len() <= 2000
        && rows.iter().all(|row| {
            if section == "bookmarks" {
                return row.as_str().is_some_and(|s| bookmark(s) && seen.insert(s));
            }
            let Some(obj) = row.as_object() else {
                return false;
            };
            if !text(&row["id"], 128) || !seen.insert(row["id"].as_str().unwrap()) {
                return false;
            }
            if section == "timetable" {
                let (Some(start), Some(end)) = (row["start"].as_str(), row["end"].as_str()) else {
                    return false;
                };
                obj.keys().all(|k| {
                    matches!(
                        k.as_str(),
                        "id" | "name" | "weekday" | "start" | "end" | "location"
                    )
                }) && text(&row["name"], 512 * 1024)
                    && matches!(row["weekday"].as_u64(), Some(1..=7))
                    && time(start)
                    && time(end)
                    && start < end
                    && obj
                        .get("location")
                        .is_none_or(|v| v.as_str().is_some_and(|s| s.len() <= 512 * 1024))
            } else {
                obj.keys().all(|k| {
                    matches!(
                        k.as_str(),
                        "id" | "title" | "dueDate" | "category" | "completed" | "reminderLeadDays"
                    )
                }) && text(&row["title"], 16384)
                    && date(&row["dueDate"])
                    && row["completed"].is_boolean()
                    && matches!(
                        row["category"].as_str(),
                        Some("作业" | "考试" | "报名" | "其他")
                    )
                    && (row["reminderLeadDays"].is_null()
                        || matches!(row["reminderLeadDays"].as_u64(), Some(0 | 1 | 3 | 7)))
            }
        })
}

pub(super) fn active(db: &Connection, key: &[u8]) -> Result<(i64, String)> {
    db.query_row("SELECT a.id,a.username FROM accounts a JOIN sessions s ON a.id=s.account_id WHERE s.digest=? AND s.expires_at>?",
        params![key,now()],|r|Ok((r.get(0)?,r.get(1)?))).optional()?.ok_or(GUEST)
}
fn snapshot(scope: &str, section: &str, revision: u64, items: Value) -> Value {
    json!({"scope":scope,"section":section,"revision":revision,"items":items})
}

pub(super) fn read(db: &Connection, key: &[u8]) -> Result<Response> {
    let tx = db.unchecked_transaction()?;
    let (id, name) = active(&tx, key)?;
    let mut stmt =
        tx.prepare("SELECT scope,section,revision,items FROM planner_sections WHERE account_id=?")?;
    let mut rows = stmt.query([id])?;
    let mut saved = HashMap::new();
    while let Some(row) = rows.next()? {
        let scope: String = row.get(0)?;
        let section: String = row.get(1)?;
        let items = serde_json::from_slice(&row.get::<_, Vec<u8>>(3)?).map_err(|_| INTERNAL)?;
        let value = snapshot(&scope, &section, row.get(2)?, items);
        saved.insert((scope, section), value);
    }
    let mut sections = Vec::new();
    for scope in scopes() {
        for section in SECTIONS {
            sections.push(
                saved
                    .remove(&(scope.to_owned(), section.to_owned()))
                    .unwrap_or_else(|| snapshot(scope, section, 0, json!([]))),
            );
        }
    }
    Ok(Json(json!({"username":name,"sections":sections})).into_response())
}

fn scopes() -> impl Iterator<Item = &'static str> {
    std::iter::once("personal").chain(include_str!("../../app/school_order.txt").split_whitespace())
}

pub(super) fn save(
    db: &mut Connection,
    key: &[u8],
    path: &str,
    mut body: Value,
) -> Result<Response> {
    let (scope, section) = path.split_once('/').ok_or(INVALID)?;
    if !scopes().any(|s| s == scope) || !SECTIONS.contains(&section) {
        return Err(Error(404, "invalid_input", None));
    }
    let name = username(&body, 3)?;
    if name != name.to_ascii_lowercase() {
        return Err(INVALID);
    }
    let rev = body["revision"]
        .as_u64()
        .filter(|r| *r < (1 << 53) - 1)
        .ok_or(INVALID)?;
    let items = &body["items"];
    if !valid(section, items) {
        return Err(INVALID);
    }
    let bytes = serde_json::to_vec(items).map_err(|_| INVALID)?;
    let tx = db.transaction_with_behavior(Immediate)?;
    let (id, user) = active(&tx, key)?;
    if user != name {
        return Err(Error(409, "account_changed", None));
    }
    let stored:Option<(u64,Vec<u8>)>=tx.query_row("SELECT revision,items FROM planner_sections WHERE account_id=? AND scope=? AND section=?",
        params![id,scope,section],|r|Ok((r.get(0)?,r.get(1)?))).optional()?;
    let (current, raw) = stored.unwrap_or_else(|| (0, b"[]".to_vec()));
    if rev != current {
        let latest = snapshot(
            scope,
            section,
            current,
            serde_json::from_slice(&raw).map_err(|_| INTERNAL)?,
        );
        return Ok((
            StatusCode::CONFLICT,
            Json(json!({"detail":"revision_conflict","current":latest})),
        )
            .into_response());
    }
    let used:usize=tx.query_row("SELECT COALESCE(SUM(length(items)),0) FROM planner_sections WHERE account_id=? AND NOT(scope=? AND section=?)",
        params![id,scope,section],|r|r.get(0))?;
    if bytes.len() + used > 16 * 1024 * 1024 {
        return Err(Error(413, "payload_too_large", None));
    }
    tx.execute("INSERT INTO planner_sections(account_id,scope,section,revision,items) VALUES(?,?,?,?,?)
        ON CONFLICT(account_id,scope,section) DO UPDATE SET revision=excluded.revision,items=excluded.items",
        params![id,scope,section,rev+1,bytes])?;
    tx.commit()?;
    Ok(Json(snapshot(scope, section, rev + 1, body["items"].take())).into_response())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_invalid_schedule_and_duplicate_entries() {
        assert!(time("23:59"));
        assert!(!time("24:00"));
        assert!(!time("09:60"));
        assert!(date(&json!("2000-02-29")));
        assert!(!date(&json!("2100-02-29")));
        assert!(!date(&json!("2027-04-31")));
        let task = json!({"id":"abc","title":"Quiz","dueDate":"","category":"考试","completed":false,"reminderLeadDays":3});
        assert!(valid("deadlines", &json!([task])));
        assert!(!valid("deadlines", &json!([task, task])));
    }
    #[test]
    fn only_https_bookmarks_without_credentials() {
        assert!(bookmark("https://library.mit.edu:443/?s=中文"));
        for url in [
            "http://example.org",
            "https://user@example.org",
            "https://example.org:65536",
            "https://example.org:0",
            "https://",
            "https://a\\b",
            "javascript:alert(0)",
        ] {
            assert!(!bookmark(url), "{url}");
        }
    }
}
