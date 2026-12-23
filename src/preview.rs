use crate::directory::School;
use axum::body::Bytes;
use std::{collections::BTreeMap, fs, path::Path};

pub type Files = BTreeMap<String, (&'static str, Bytes)>;

fn page(source: &str) -> String {
    source
        .replace("<body>", "<body data-demo>")
        .replace("\"/static/", "\"./static/")
        .replace("<script src=\"./static/oneko-toggle.js\" data-oneko-src=\"./static/vendor/oneko/oneko.js\" data-cat=\"./static/vendor/oneko/oneko.gif\" defer></script>\n", "")
        .replace("href=\"/\"", "href=\"./index.html\"")
        .replace("href=\"/campus\"", "href=\"./index.html\"")
        .replace("href=\"/learn\"", "href=\"./learn.html\"")
        .replace("href=\"/life\"", "href=\"./life.html\"")
        .replace("href=\"/studio\"", "href=\"./studio.html\"")
        .replace(r#"<a href="./index.html" data-en="Campus chat">校园问答</a>"#, "")
        .replace(r#"<a href="/planner" data-en="Student planner">学生工作台</a>"#,
            r#"<a href="https://github.com/body-cmd/campus-agent/issues/1" target="_blank" rel="noopener" data-en="Feedback ↗">意见反馈 ↗</a>"#)
        .replace(r#"<a href="/degree" data-en="Credits">学分追踪</a>"#, "")
        .replace(r#"<a href="/books" data-en="Books">找书</a>"#, "")
        .replace(r#"<main class="workspace">"#, r#"<main class="workspace">
          <p class="demo-info" data-en="Preview · Sample events and discussions only. Notes stay in your browser.">公开体验版 · 活动与讨论为虚构示例。学习笔记仅保存在本机，请勿录入敏感信息。</p>"#)
}

pub fn collect(schools: &[School]) -> Result<Files, Box<dyn std::error::Error>> {
    let mut files = Files::new();
    for name in include_str!("../demo-assets.txt").split_whitespace() {
        if name.contains(['/', '\\', ':']) {
            return Err("Invalid asset name".into());
        }
        let mime = match name.rsplit('.').next() {
            Some("js") => "text/javascript; charset=utf-8",
            Some("css") => "text/css; charset=utf-8",
            Some("svg") => "image/svg+xml",
            _ => return Err("Unexpected asset type".into()),
        };
        let file = format!("static/{name}");
        let data = fs::read(&file)?;
        files.insert(file, (mime, data.into()));
    }
    for (source, target) in [
        ("campus", "index"),
        ("life", "life"),
        ("learn", "learn"),
        ("studio", "studio"),
    ] {
        let data = page(&fs::read_to_string(format!("static/{source}.html"))?);
        if !data.contains("<body data-demo>")
            || data.contains("href=\"/planner\"")
            || data.contains("href=\"/degree\"")
            || data.contains("href=\"/books\"")
        {
            return Err(format!("Check demo markup: {source}").into());
        }
        files.insert(
            format!("{target}.html"),
            ("text/html; charset=utf-8", data.into()),
        );
    }
    files.insert(
        "schools.json".into(),
        ("application/json", serde_json::to_vec(schools)?.into()),
    );
    Ok(files)
}

pub fn write(files: &Files, output: &Path) -> std::io::Result<()> {
    fs::create_dir_all(output.join("static"))?;
    for (name, (_, bytes)) in files {
        fs::write(output.join(name), bytes)?;
    }
    Ok(())
}
