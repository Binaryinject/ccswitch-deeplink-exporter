use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rusqlite::Connection;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;

#[derive(Serialize)]
pub struct DeeplinkItem {
    id: String,
    item_type: &'static str,
    name: String,
    app: String,
    deeplink: Option<String>,
    unavailable: Option<&'static str>,
    endpoint: String,
    model: String,
    is_current: bool,
    usage_enabled: Option<bool>,
}

struct Provider {
    id: String,
    app: String,
    name: String,
    config: Value,
    meta: Value,
    homepage: Option<String>,
    icon: Option<String>,
    notes: Option<String>,
    is_current: bool,
}

fn get_db_path() -> Result<PathBuf, String> {
    dirs::home_dir()
        .map(|home| home.join(".cc-switch").join("cc-switch.db"))
        .ok_or_else(|| "无法找到用户目录".into())
}

#[tauri::command]
pub fn get_db_path_str() -> Result<String, String> {
    Ok(get_db_path()?.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn load_deeplinks() -> Result<Vec<DeeplinkItem>, String> {
    let path = get_db_path()?;
    if !path.exists() {
        return Err(format!("未找到 CC Switch 数据库：{}", path.display()));
    }
    let db = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|error| format!("打开数据库失败：{error}"))?;
    read_items(&db).map_err(|error| format!("读取 CC Switch 配置失败：{error}"))
}

fn table_columns(db: &Connection, table: &str) -> rusqlite::Result<Vec<String>> {
    let mut stmt = db.prepare("SELECT name FROM pragma_table_info(?)")?;
    let rows = stmt.query_map([table], |row| row.get(0))?;
    rows.collect()
}

fn read_items(db: &Connection) -> rusqlite::Result<Vec<DeeplinkItem>> {
    let columns = table_columns(db, "providers")?;
    let optional = |name: &'static str| if columns.iter().any(|column| column == name) { name } else { "NULL" };
    let mut stmt = db.prepare(&format!(
        "SELECT id, app_type, name, settings_config, {}, website_url, icon, {}, is_current
         FROM providers ORDER BY app_type, name COLLATE NOCASE, id", optional("meta"), optional("notes")
    ))?;
    let providers = stmt.query_map([], |row| {
        let json = |index| -> rusqlite::Result<Value> {
            let raw: Option<String> = row.get(index)?;
            Ok(raw.and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default())
        };
        Ok(Provider {
            id: row.get(0)?, app: row.get(1)?, name: row.get(2)?, config: json(3)?, meta: json(4)?,
            homepage: row.get(5)?, icon: row.get(6)?, notes: row.get(7)?, is_current: row.get(8)?,
        })
    })?;

    let columns = table_columns(db, "provider_endpoints")?;
    let mut endpoints: HashMap<(String, Option<String>), Vec<String>> = HashMap::new();
    if !columns.is_empty() {
        let app = if columns.iter().any(|column| column == "app_type") { "app_type" } else { "NULL" };
        let mut stmt = db.prepare(&format!("SELECT provider_id, {app}, url FROM provider_endpoints ORDER BY rowid"))?;
        for row in stmt.query_map([], |row| Ok(((row.get(0)?, row.get(1)?), row.get(2)?)))? {
            let (key, url) = row?;
            endpoints.entry(key).or_default().push(url);
        }
    }

    let mut items = Vec::new();
    for row in providers {
        let provider = row?;
        let custom = endpoints.get(&(provider.id.clone(), Some(provider.app.clone())))
            .or_else(|| endpoints.get(&(provider.id.clone(), None)));
        items.push(provider_item(&provider, custom.map(Vec::as_slice).unwrap_or_default()));
    }

    let columns = table_columns(db, "skill_repos")?;
    if !columns.is_empty() {
        let host = if columns.iter().any(|column| column == "host") { "host" } else { "'github.com'" };
        let mut stmt = db.prepare(&format!("SELECT owner, name, branch, {host} FROM skill_repos ORDER BY owner, name"))?;
        let skills = stmt.query_map([], |row| {
            let owner: String = row.get(0)?;
            let repo: String = row.get(1)?;
            let branch: String = row.get(2)?;
            let host: String = row.get(3)?;
            let name = format!("{owner}/{repo}");
            let deeplink = (host == "github.com").then(|| link(&[
                ("resource", "skill".into()), ("repo", name.clone()), ("branch", branch.clone()),
            ]));
            Ok(DeeplinkItem {
                id: format!("skill:{host}:{name}"), item_type: "skill", name, app: "skill".into(),
                unavailable: deeplink.is_none().then_some("CC Switch 的 Skill 仓库链接仅支持 GitHub"),
                deeplink, endpoint: String::new(), model: branch, is_current: false, usage_enabled: None,
            })
        })?;
        for skill in skills { items.push(skill?); }
    }
    Ok(items)
}

fn link(params: &[(&str, String)]) -> String {
    let query = params.iter().map(|(key, value)| format!("{key}={}", urlencoding::encode(value)))
        .collect::<Vec<_>>().join("&");
    format!("ccswitch://v1/import?{query}")
}

fn value_at<'a>(value: &'a Value, paths: &[&str]) -> Option<&'a str> {
    paths.iter().find_map(|path| value.pointer(path).and_then(Value::as_str).filter(|text| !text.trim().is_empty()))
}

fn push(params: &mut Vec<(&'static str, String)>, key: &'static str, value: Option<&str>) {
    if let Some(value) = value.filter(|text| !text.trim().is_empty()) {
        params.push((key, value.to_owned()));
    }
}

fn append_usage(params: &mut Vec<(&'static str, String)>, usage: &Value) {
    if let Some(enabled) = usage["enabled"].as_bool() {
        params.push(("usageEnabled", enabled.to_string()));
    }
    if let Some(code) = value_at(usage, &["/code"]) {
        params.push(("usageScript", URL_SAFE_NO_PAD.encode(code)));
    }
    for (key, paths) in [
        ("usageApiKey", ["/apiKey", "/api_key"]),
        ("usageBaseUrl", ["/baseUrl", "/base_url"]),
        ("usageAccessToken", ["/accessToken", "/access_token"]),
        ("usageUserId", ["/userId", "/user_id"]),
    ] {
        push(params, key, value_at(usage, &paths));
    }
    if let Some(interval) = usage.get("autoQueryInterval").or_else(|| usage.get("auto_query_interval")).and_then(Value::as_u64) {
        params.push(("usageAutoInterval", interval.to_string()));
    }
}

fn provider_item(provider: &Provider, custom: &[String]) -> DeeplinkItem {
    let config = &provider.config;
    let app = provider.app.as_str();
    let toml = config["config"].as_str().and_then(|text| text.parse::<toml::Value>().ok());
    let table = toml.as_ref();
    let selected = table.and_then(|doc| doc.get("model_provider").and_then(toml::Value::as_str)
        .and_then(|name| doc.get("model_providers")?.get(name)));
    let grok = table.and_then(|doc| {
        let models = doc.get("models")?;
        let model = models.get("default")?.as_str()?;
        doc.get("model")?.get(model)
    });
    let toml_value = |key| selected.or(grok).and_then(|entry| entry.get(key))
        .or_else(|| table.and_then(|doc| doc.get(key))).and_then(toml::Value::as_str)
        .filter(|text| !text.trim().is_empty());
    let endpoint = value_at(config, &[
        "/env/ANTHROPIC_BASE_URL", "/env/GOOGLE_GEMINI_BASE_URL", "/env/GEMINI_BASE_URL",
        "/GOOGLE_GEMINI_BASE_URL", "/GEMINI_BASE_URL", "/baseUrl", "/base_url", "/baseURL",
        "/options/baseURL", "/provider/base_url", "/url", "/env/COPILOT_PROVIDER_BASE_URL",
    ]).or_else(|| toml_value("base_url"));
    let mut endpoints: Vec<&str> = endpoint.into_iter().collect();
    for url in custom.iter().map(String::as_str).filter(|url| !url.trim().is_empty()) {
        if !endpoints.contains(&url) { endpoints.push(url); }
    }
    let model = value_at(config, &[
        "/env/ANTHROPIC_MODEL", "/env/GEMINI_MODEL", "/GEMINI_MODEL", "/model", "/models/0/id", "/modelId",
    ]).or_else(|| table.and_then(|doc| doc.get("model")).and_then(toml::Value::as_str))
        .or_else(|| grok.and_then(|entry| entry.get("model"))?.as_str())
        .or_else(|| config["models"].as_object()?.keys().next().map(String::as_str));
    let api_key = value_at(config, &[
        "/env/ANTHROPIC_AUTH_TOKEN", "/env/ANTHROPIC_API_KEY", "/env/GEMINI_API_KEY", "/GEMINI_API_KEY",
        "/auth/OPENAI_API_KEY", "/apiKey", "/api_key", "/options/apiKey", "/provider/api_key",
        "/env/COPILOT_PROVIDER_API_KEY",
    ]).or_else(|| toml_value("experimental_bearer_token")).or_else(|| toml_value("api_key"));
    let usage = provider.meta.get("usage_script").or_else(|| provider.meta.get("usageScript")).unwrap_or(&Value::Null);
    let mut params = vec![("resource", "provider".into()), ("app", app.into()), ("name", provider.name.clone())];
    push(&mut params, "endpoint", Some(&endpoints.join(",")));
    push(&mut params, "model", model);
    push(&mut params, "apiKey", api_key);
    push(&mut params, "homepage", provider.homepage.as_deref());
    push(&mut params, "icon", provider.icon.as_deref());
    push(&mut params, "notes", provider.notes.as_deref());
    if provider.is_current { params.push(("enabled", "true".into())); }

    match app {
        "claude" | "claude-desktop" => {
            for (key, path) in [
                ("haikuModel", "/env/ANTHROPIC_DEFAULT_HAIKU_MODEL"),
                ("sonnetModel", "/env/ANTHROPIC_DEFAULT_SONNET_MODEL"),
                ("opusModel", "/env/ANTHROPIC_DEFAULT_OPUS_MODEL"),
                ("fableModel", "/env/ANTHROPIC_DEFAULT_FABLE_MODEL"),
            ] { push(&mut params, key, value_at(config, &[path])); }
        }
        "codex" | "gemini" | "grokbuild" | "zcode" => {}
        _ if config.is_object() => {
            params.push(("config", URL_SAFE_NO_PAD.encode(config.to_string())));
            params.push(("configFormat", "json".into()));
        }
        _ => {}
    }
    let format = value_at(&provider.meta, &["/apiFormat"]);
    if matches!(app, "claude" | "claude-desktop" | "codex" | "grokbuild") {
        push(&mut params, "apiFormat", format.filter(|format| {
            matches!(*format, "anthropic" | "openai_chat" | "openai_responses")
                || (matches!(app, "claude" | "claude-desktop") && *format == "gemini_native")
        }));
    }
    append_usage(&mut params, usage);

    let unavailable = match app {
        "claude" | "claude-desktop" | "codex" | "gemini" | "grokbuild" | "zcode"
            if api_key.is_none() || endpoints.is_empty() => Some("缺少可通过链接迁移的 API Key 或端点"),
        "pi" | "mcode" | "kimi" | "dsh" | "omp" | "workbuddy" | "zcode" if model.is_none() => Some("缺少导入所需的模型 ID"),
        "agy" | "copilot" | "claude" | "claude-desktop" | "codex" | "gemini" | "grokbuild" | "opencode"
        | "openclaw" | "hermes" | "pi" | "mcode" | "kimi" | "dsh" | "omp" | "workbuddy" | "zcode" => None,
        _ => Some("当前 CC Switch 深链接协议未开放此应用的供应商导入"),
    };
    DeeplinkItem {
        id: format!("{}:{}", provider.app, provider.id), item_type: "provider", name: provider.name.clone(),
        app: provider.app.clone(), deeplink: unavailable.is_none().then(|| link(&params)), unavailable,
        endpoint: endpoints.first().copied().unwrap_or_default().into(), model: model.unwrap_or_default().into(),
        is_current: provider.is_current, usage_enabled: usage["enabled"].as_bool(),
    }
}

