mod planner;
use axum::{
    body::to_bytes,
    extract::{Request, State},
    http::{header, HeaderMap, StatusCode},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::{rngs::OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior::Immediate};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};
use subtle::ConstantTimeEq;
use tokio::sync::Semaphore;

const TTL: i64 = 30 * 86400;
static HASH_SLOTS: Semaphore = Semaphore::const_new(4);

#[derive(Clone)]
struct Config {
    path: PathBuf,
    host: String,
}

#[derive(Debug)]
struct Error(u16, &'static str, Option<i64>);
const INVALID: Error = Error(400, "invalid_input", None);
const INTERNAL: Error = Error(500, "internal_error", None);
const GUEST: Error = Error(401, "unauthenticated", None);

impl From<rusqlite::Error> for Error {
    fn from(_: rusqlite::Error) -> Self {
        INTERNAL
    }
}

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        let mut response = (
            StatusCode::from_u16(self.0).unwrap(),
            Json(json!({"detail":self.1})),
        )
            .into_response();
        if let Some(seconds) = self.2 {
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, seconds.into());
        }
        response
    }
}

type Result<T> = std::result::Result<T, Error>;
fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn open(path: &PathBuf) -> Result<Connection> {
    let db = Connection::open(path)?;
    db.pragma_update(None, "foreign_keys", true)?;
    Ok(db)
}

fn limit(db: &mut Connection) -> Result<()> {
    let tx = db.transaction_with_behavior(Immediate)?;
    let time = now();
    tx.execute("DELETE FROM auth_attempts WHERE expires_at<=?", [time])?;
    let changed = tx.execute(
        "INSERT INTO auth_attempts(peer,count,expires_at) VALUES('127.0.0.1',1,?)
        ON CONFLICT(peer) DO UPDATE SET count=count+1 WHERE count<12",
        [time + 60],
    )?;
    if changed == 0 {
        let until: i64 = tx.query_row(
            "SELECT expires_at FROM auth_attempts WHERE peer='127.0.0.1'",
            [],
            |r| r.get(0),
        )?;
        return Err(Error(429, "rate_limited", Some(until - time)));
    }
    tx.commit()?;
    Ok(())
}

fn digest(headers: &HeaderMap) -> Option<Vec<u8>> {
    let token = headers
        .get(header::COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|part| part.trim().strip_prefix("campus_session="))?;
    if token.len() != 43
        || !token
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
    {
        return None;
    }
    Some(Sha256::digest(token.as_bytes()).to_vec())
}

fn username(body: &Value, fields: usize) -> Result<&str> {
    let name = body["username"].as_str().ok_or(INVALID)?;
    if body.as_object().ok_or(INVALID)?.len() != fields
        || !(3..=32).contains(&name.len())
        || !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-' | b'_'))
    {
        return Err(INVALID);
    }
    Ok(name)
}

fn reply(user: Option<&str>, token: &str) -> Response {
    let age = if token.is_empty() { 0 } else { TTL };
    let cookie = format!("campus_session={token}; Max-Age={age}; HttpOnly; SameSite=Lax; Path=/");
    (
        [(header::SET_COOKIE, cookie)],
        Json(json!({"username":user})),
    )
        .into_response()
}

fn authenticate(
    db: &mut Connection,
    body: &Value,
    old: Option<Vec<u8>>,
    register: bool,
) -> Result<Response> {
    let name = username(body, 2)?.to_ascii_lowercase();
    let password = body["password"].as_str().ok_or(INVALID)?;
    if !(12..=128).contains(&password.chars().count()) {
        return Err(INVALID);
    }
    let _slot = HASH_SLOTS
        .try_acquire()
        .map_err(|_| Error(429, "rate_limited", Some(1)))?;
    let mut salt = vec![0; 16];
    let mut stored = Vec::new();
    let mut id = 0i64;
    if register {
        OsRng.fill_bytes(&mut salt);
    } else if let Some(record) = db
        .query_row(
            "SELECT id,salt,verifier FROM accounts WHERE username=?",
            [&name],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
    {
        (id, salt, stored) = record;
    }
    let mut hash = [0u8; 32];
    let settings = scrypt::Params::new(15, 8, 3, 32).map_err(|_| INTERNAL)?;
    scrypt::scrypt(password.as_bytes(), &salt, &settings, &mut hash).map_err(|_| INTERNAL)?;
    if !register && !bool::from(hash.as_slice().ct_eq(&stored)) {
        return Err(Error(401, "invalid_credentials", None));
    }
    let tx = db.transaction_with_behavior(Immediate)?;
    if register {
        if tx.execute("INSERT INTO accounts(username,salt,verifier) VALUES(?,?,?) ON CONFLICT(username) DO NOTHING",
            params![name,salt,hash])? == 0 { return Err(Error(409,"username_taken",None)); }
        id = tx.last_insert_rowid();
    }
    let mut random = [0; 32];
    OsRng.fill_bytes(&mut random);
    let token = URL_SAFE_NO_PAD.encode(random);
    let key = Sha256::digest(token.as_bytes()).to_vec();
    tx.execute(
        "DELETE FROM sessions WHERE digest=? OR expires_at<=?",
        params![old, now()],
    )?;
    tx.execute(
        "INSERT INTO sessions(digest,account_id,expires_at) VALUES(?,?,?)",
        params![key, id, now() + TTL],
    )?;
    tx.commit()?;
    Ok(reply(Some(&name), &token))
}

fn session(
    db: &mut Connection,
    action: &str,
    digest: Option<Vec<u8>>,
    body: Option<Value>,
) -> Result<Response> {
    let expected = body.as_ref().map(|b| username(b, 1)).transpose()?;
    if expected.is_some_and(|s| s != s.to_ascii_lowercase()) {
        return Err(INVALID);
    }
    let tx = db.transaction_with_behavior(if expected.is_some() {
        Immediate
    } else {
        rusqlite::TransactionBehavior::Deferred
    })?;
    let active: Option<(i64,String)> = tx.query_row(
        "SELECT a.id,a.username FROM accounts a JOIN sessions s ON a.id=s.account_id WHERE s.digest=? AND s.expires_at>?",
        params![digest,now()],|r|Ok((r.get(0)?,r.get(1)?))).optional()?;
    let Some((id, name)) = active else {
        return match action {
            "account" | "logout" => Ok(Json(json!({"username":null})).into_response()),
            _ => Err(GUEST),
        };
    };
    if expected.is_some_and(|s| s != name) {
        return Err(Error(409, "account_changed", None));
    }
    let result = match action {
        "logout" => {
            tx.execute("DELETE FROM sessions WHERE digest=?", [digest])?;
            reply(None, "")
        }
        "sessions" | "logout-others" => {
            if action == "logout-others" {
                tx.execute(
                    "DELETE FROM sessions WHERE account_id=? AND digest!=?",
                    params![id, digest],
                )?;
            }
            let count: i64 = tx.query_row(
                "SELECT count(*) FROM sessions WHERE account_id=? AND digest!=? AND expires_at>?",
                params![id, digest, now()],
                |r| r.get(0),
            )?;
            Json(json!({"username":name,"others":count})).into_response()
        }
        _ => Json(json!({"username":name})).into_response(),
    };
    tx.commit()?;
    Ok(result)
}

async fn dispatch(config: Config, request: Request) -> Result<Response> {
    let headers = request.headers();
    let write = matches!(
        *request.method(),
        axum::http::Method::POST | axum::http::Method::PUT
    );
    let exact = |key: header::HeaderName, value: &str| {
        let mut values = headers.get_all(key).iter();
        values.next().is_some_and(|v| v == value) && values.next().is_none()
    };
    if !exact(header::HOST, &config.host)
        || (write && !exact(header::ORIGIN, &format!("http://{}", config.host)))
    {
        return Err(Error(403, "forbidden", None));
    }
    let action = request.uri().path().rsplit('/').next().unwrap().to_owned();
    let key = digest(headers);
    let plan = request
        .uri()
        .path()
        .strip_prefix("/api/planner")
        .map(|s| s.trim_start_matches('/').to_owned());
    if plan.is_some() && write {
        let path = config.path.clone();
        let token = key.clone().ok_or(GUEST)?;
        tokio::task::spawn_blocking(move || planner::active(&open(&path)?, &token))
            .await
            .map_err(|_| INTERNAL)??;
    }
    let auth = plan.is_none() && matches!(action.as_str(), "login" | "register");
    if auth {
        let path = config.path.clone();
        tokio::task::spawn_blocking(move || limit(&mut open(&path)?))
            .await
            .map_err(|_| INTERNAL)??;
    }
    let body = if write {
        let mime = headers
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !mime
            .split(';')
            .next()
            .unwrap()
            .trim()
            .eq_ignore_ascii_case("application/json")
        {
            return Err(INVALID);
        }
        let bytes = to_bytes(
            request.into_body(),
            if plan.is_some() {
                8 * 1024 * 1024
            } else {
                8192
            },
        )
        .await
        .map_err(|_| Error(413, "payload_too_large", None))?;
        Some(bytes)
    } else {
        None
    };
    tokio::task::spawn_blocking(move || {
        let mut db = open(&config.path)?;
        let body = body
            .map(|bytes| serde_json::from_slice(&bytes).map_err(|_| INVALID))
            .transpose()?;
        if let Some(path) = plan {
            let token = key.ok_or(GUEST)?;
            return if write {
                planner::save(&mut db, &token, &path, body.ok_or(INVALID)?)
            } else {
                planner::read(&db, &token)
            };
        }
        if auth {
            authenticate(&mut db, &body.ok_or(INVALID)?, key, action == "register")
        } else {
            session(&mut db, &action, key, body)
        }
    })
    .await
    .map_err(|_| INTERNAL)?
}

async fn api(State(config): State<Config>, request: Request) -> Response {
    let mut response = dispatch(config, request).await.into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    response
}

pub async fn serve(port: u16) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
    let host = listener.local_addr()?.to_string();
    let path = env::var_os("CAMPUS_DB_PATH")
        .filter(|p| !p.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(".data/campus.sqlite3"));
    if let Some(parent) = path.parent() {
        let mut dirs = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            dirs.mode(0o700);
        }
        dirs.recursive(true).create(parent)?;
    }
    let mut options = fs::OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options
        .write(true)
        .create(true)
        .truncate(false)
        .open(&path)?;
    Connection::open(&path)?.execute_batch(include_str!("../app/schema.sql"))?;
    let page = fs::read_to_string("static/account.html")?;
    let script = fs::read_to_string("static/account.js")?;
    let schools = crate::directory::load()?;
    let mut files = crate::preview::collect(&schools)?;
    for name in [
        "planner",
        "planner-copy",
        "planner-store",
        "course-model",
        "planner-account",
        "planner-sync",
        "planner-draft",
        "account-copy",
        "agenda",
        "timetable",
        "timetable-copy",
        "timetable-import",
        "deadlines",
        "deadline-copy",
        "deadline-reminders",
    ] {
        let file = format!("static/{name}.js");
        let content = fs::read(&file)?;
        files.insert(file, ("text/javascript; charset=utf-8", content.into()));
    }
    let planner = fs::read_to_string("static/planner.html")?
        .replace(r#"<a href="/" data-copy="chat">校园问答</a>"#, "")
        .replace("/#directory", "/campus");
    let router = Router::new()
        .route("/planner", get(move || async move { Html(planner) }))
        .route("/api/planner", get(api))
        .route("/api/planner/{scope}/{section}", axum::routing::put(api))
        .route("/account", get(move || async move { Html(page) }))
        .route(
            "/static/account.js",
            get(move || async move { ([(header::CONTENT_TYPE, "text/javascript")], script) }),
        )
        .route("/api/account", get(api))
        .route("/api/account/sessions", get(api))
        .route("/api/account/register", post(api))
        .route("/api/account/login", post(api))
        .route("/api/account/logout", post(api))
        .route("/api/account/logout-others", post(api));
    println!("http://{host}/account");
    axum::serve(
        listener,
        router
            .with_state(Config { path, host })
            .merge(crate::public_router(schools, files)),
    )
    .await?;
    Ok(())
}
