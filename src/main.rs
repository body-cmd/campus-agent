mod accounts;
mod directory;
mod preview;

use axum::{
    extract::{Query, State},
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use directory::School;
use serde::Deserialize;
use serde_json::json;
use std::{env, path::Path, sync::Arc};

struct Campus {
    schools: Vec<School>,
    files: preview::Files,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> State<Arc<Campus>> {
        let schools = directory::load().unwrap();
        let files = preview::collect(&schools).unwrap();
        State(Arc::new(Campus { schools, files }))
    }

    #[tokio::test]
    async fn only_public_assets_are_served() {
        let state = fixture();
        for path in [
            "/.env",
            "/.data/campus.sqlite3",
            "/static/../Cargo.toml",
            "/api/account",
        ] {
            assert_eq!(
                asset(state.clone(), path.parse().unwrap()).await.status(),
                StatusCode::NOT_FOUND
            );
        }
        for path in ["/", "/life?school=mit", "/static/life.js", "/schools.json"] {
            assert_eq!(
                asset(state.clone(), path.parse().unwrap()).await.status(),
                StatusCode::OK
            );
        }
    }

    #[tokio::test]
    async fn search_by_city_and_service_and_handle_missing_schools() {
        let state = fixture();
        let query = Filter {
            q: " BeiJing ".into(),
            service: "library".into(),
            ..Default::default()
        };
        let response = find_schools(state.clone(), Query(query)).await;
        let body = axum::body::to_bytes(response.into_body(), 2_000_000)
            .await
            .unwrap();
        let rows: Vec<serde_json::Value> = serde_json::from_slice(&body).unwrap();
        assert_eq!(rows[0]["id"], "tsinghua");
        assert!(rows
            .iter()
            .all(|r| r["area"]["en"] == "Beijing" && r["services"]["library"].is_string()));
        let unknown = Filter {
            school: Some("unknown".into()),
            ..Default::default()
        };
        assert_eq!(
            resources(state, Query(unknown)).await.status(),
            StatusCode::NOT_FOUND
        );
    }
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Filter {
    q: String,
    service: String,
    school: Option<String>,
}

async fn find_schools(State(app): State<Arc<Campus>>, Query(filter): Query<Filter>) -> Response {
    let q = filter.q.trim().to_lowercase();
    let matches: Vec<_> = app
        .schools
        .iter()
        .filter(|s| s.matches(&q, &filter.service))
        .collect();
    Json(matches).into_response()
}

async fn resources(State(app): State<Arc<Campus>>, Query(filter): Query<Filter>) -> Response {
    let id = filter.school.as_deref().unwrap_or("gdut");
    match app.schools.iter().find(|s| s.id == id) {
        Some(school) => Json(&school.resources).into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(json!({"detail":"学校未收录。"})),
        )
            .into_response(),
    }
}

async fn asset(State(app): State<Arc<Campus>>, uri: Uri) -> Response {
    let key = match uri.path() {
        "/" | "/campus" => "index.html",
        "/life" => "life.html",
        "/learn" => "learn.html",
        "/studio" => "studio.html",
        path => path.trim_start_matches('/'),
    };
    match app.files.get(key) {
        Some((mime, data)) => ([(header::CONTENT_TYPE, *mime)], data.clone()).into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

fn public_router(schools: Vec<School>, files: preview::Files) -> Router {
    Router::new()
        .route("/campus/schools", get(find_schools))
        .route("/campus/resources", get(resources))
        .route(
            "/health",
            get(|| async { Json(json!({"status":"ok", "mode":"preview"})) }),
        )
        .fallback(get(asset))
        .with_state(Arc::new(Campus { schools, files }))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<_> = env::args().skip(1).collect();
    if args.first().is_some_and(|s| s == "account") {
        return accounts::serve(args.get(1).map(|p| p.parse()).transpose()?.unwrap_or(8778)).await;
    }
    let schools = directory::load()?;
    let files = preview::collect(&schools)?;
    match args.first().map(String::as_str) {
        Some("build") => {
            preview::write(&files, Path::new("_site"))?;
            println!("Built {} files for {} schools", files.len(), schools.len());
        }
        None | Some("serve") => {
            let port: u16 = args.get(1).map(|p| p.parse()).transpose()?.unwrap_or(8777);
            let router = public_router(schools, files);
            let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
            println!("http://{}", listener.local_addr()?);
            axum::serve(listener, router).await?;
        }
        _ => return Err("Use campus-agent build, serve [port] or account [port]".into()),
    }
    Ok(())
}
