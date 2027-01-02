use std::time::Duration;

#[tauri::command]
async fn ask(webview: tauri::Webview, message: String) -> Result<String, ()> {
    let url = webview.url().map_err(|_| ())?;
    if url.host_str() != Some("tauri.localhost")
        || !matches!(url.path(), "/" | "/index.html")
        || message.trim().is_empty()
        || message.chars().count() > 4000
    {
        return Err(());
    }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|_| ())?;
    client
        .post("https://campus-agent-6z5d.onrender.com/chat")
        .json(&serde_json::json!({"message": message, "school": "gdut", "language": "zh-CN"}))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| ())?
        .text()
        .await
        .map_err(|_| ())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("local-pages")
                .on_navigation(|_, url| {
                    matches!(url.scheme(), "http" | "https")
                        && url.host_str() == Some("tauri.localhost")
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![ask])
        .run(tauri::generate_context!())
        .expect("could not launch 工大口袋");
}
