use crate::auth::{require_session_user, AuthUser};
use crate::db::{hash_password, hash_value, insert_audit_log, AppState};
use chrono::{Duration, Utc};
use rand::Rng;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tauri::State;
use tokio_postgres::Client;
use uuid::Uuid;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminUserRow {
    pub id: String,
    pub name: String,
    pub email: String,
    pub role: String,
    pub banned: bool,
    pub must_change_password: bool,
    pub two_factor_enabled: bool,
    pub daily_introspection_limit: i64,
    pub created_at: String,
    pub active_sessions: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminAuditEntry {
    pub id: String,
    pub created_at: String,
    pub actor_user_id: Option<String>,
    pub actor_email: Option<String>,
    pub action: String,
    pub target_user_id: Option<String>,
    pub metadata: serde_json::Value,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminAuditPage {
    pub entries: Vec<AdminAuditEntry>,
    pub login_failures_count: i64,
    pub login_lockouts_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageDayBucket {
    pub date: String,
    pub total: i64,
    pub success: i64,
    pub error: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageUserCount {
    pub user_id: String,
    pub email: String,
    pub total: i64,
    pub success: i64,
    pub error: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageErrorBreakdown {
    pub error_code: String,
    pub count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageRecentEvent {
    pub id: String,
    pub created_at: String,
    pub user_email: String,
    pub engine: String,
    pub host_hash_prefix: String,
    pub status: String,
    pub error_code: Option<String>,
    pub duration_ms: i64,
    pub object_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSplit {
    pub pg: i64,
    pub mongo: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageSummary {
    pub total_runs: i64,
    pub success_runs: i64,
    pub error_runs: i64,
    pub engine_split: EngineSplit,
    pub daily: Vec<UsageDayBucket>,
    pub per_user: Vec<UsageUserCount>,
    pub error_codes: Vec<UsageErrorBreakdown>,
    pub recent_events: Vec<UsageRecentEvent>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockedHostEntry {
    pub host_hash_prefix: String,
    pub host_hash: String,
    pub created_at: String,
    pub created_by: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminControlsState {
    pub kill_switch_enabled: bool,
    pub default_daily_quota: i64,
    pub allow_private_hosts: bool,
    pub blocked_hosts: Vec<BlockedHostEntry>,
    pub allowed_pg_suffixes: Vec<String>,
    pub allowed_mongo_suffixes: Vec<String>,
    pub allowed_pg_ports: Vec<u16>,
    pub allowed_mongo_ports: Vec<u16>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSessionRow {
    pub id: String,
    pub device_name: String,
    pub created_at: String,
    pub expires_at: String,
    pub is_current: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateUserResponse {
    pub user_id: String,
    pub email: String,
    pub temp_password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditFilterInput {
    pub q: Option<String>,
    pub category: Option<String>,
    pub engine: Option<String>,
    pub status: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
}

async fn require_super_admin(state: &State<'_, AppState>) -> Result<(String, AuthUser, Client), String> {
    let (sid, user, client) = require_session_user(state).await?;
    if user.role != "super_admin" {
        return Err("FORBIDDEN".to_string());
    }
    Ok((sid, user, client))
}

fn generate_temp_password() -> String {
    let mut rng = rand::thread_rng();
    let chars: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    (0..16)
        .map(|_| chars[rng.gen_range(0..chars.len())] as char)
        .collect()
}

#[tauri::command]
pub async fn admin_list_users(state: State<'_, AppState>) -> Result<Vec<AdminUserRow>, String> {
    let (_sid, _admin, client) = require_super_admin(&state).await?;
    let rows = client
        .query(
            "SELECT u.id, u.name, u.email, COALESCE(u.role, 'user') AS role,
                    COALESCE(u.banned, false) AS banned, u.must_change_password,
                    COALESCE(u.two_factor_enabled, false) AS two_factor_enabled,
                    u.daily_introspection_limit::bigint AS daily_introspection_limit,
                    u.created_at,
                    (SELECT COUNT(*)::bigint FROM \"session\" s WHERE s.user_id = u.id) AS active_sessions
             FROM \"user\" u ORDER BY u.created_at DESC",
            &[],
        )
        .await
        .map_err(|e| format!("Query failed: {e}"))?;

    Ok(rows
        .into_iter()
        .map(|r| {
            let created_at: chrono::NaiveDateTime = r.get("created_at");
            AdminUserRow {
                id: r.get("id"),
                name: r.get("name"),
                email: r.get("email"),
                role: r.get("role"),
                banned: r.get("banned"),
                must_change_password: r.get("must_change_password"),
                two_factor_enabled: r.get("two_factor_enabled"),
                daily_introspection_limit: r.get("daily_introspection_limit"),
                created_at: created_at.and_utc().to_rfc3339(),
                active_sessions: r.get("active_sessions"),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn admin_create_user(
    state: State<'_, AppState>,
    name: String,
    email: String,
    daily_introspection_limit: i64,
) -> Result<CreateUserResponse, String> {
    let (_sid, admin, client) = require_super_admin(&state).await?;
    let clean_name = name.trim().to_string();
    let clean_email = email.trim().to_lowercase();
    if clean_name.is_empty() || !clean_email.contains('@') {
        return Err("Provide a valid name and email address.".to_string());
    }

    let temp_password = generate_temp_password();
    let hash = hash_password(&temp_password)?;
    let user_id = Uuid::new_v4().to_string();
    let account_id = Uuid::new_v4().to_string();
    let now = Utc::now().naive_utc();
    let quota = daily_introspection_limit.clamp(1, 10000) as i32;

    client
        .execute(
            "INSERT INTO \"user\" (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password, daily_introspection_limit)
             VALUES ($1, $2, $3, true, $4, $4, 'user', false, false, true, $5)",
            &[&user_id, &clean_name, &clean_email, &now, &quota],
        )
        .await
        .map_err(|e| format!("Unable to create user (email may already exist): {e}"))?;

    client
        .execute(
            "INSERT INTO \"account\" (id, account_id, provider_id, user_id, password, created_at, updated_at)
             VALUES ($1, $2, 'credential', $2, $3, $4, $4)",
            &[&account_id, &user_id, &hash, &now],
        )
        .await
        .map_err(|e| format!("Unable to create credential account: {e}"))?;

    insert_audit_log(&client, Some(&admin.id), "admin.user.created", Some(&user_id), serde_json::json!({ "quota": quota }), None).await;

    Ok(CreateUserResponse {
        user_id,
        email: clean_email,
        temp_password,
    })
}

#[tauri::command]
pub async fn admin_user_action(
    state: State<'_, AppState>,
    action: String,
    user_id: String,
    name: Option<String>,
    daily_introspection_limit: Option<i64>,
) -> Result<Option<CreateUserResponse>, String> {
    let (_sid, admin, client) = require_super_admin(&state).await?;
    if user_id == admin.id && (action == "suspend" || action == "delete") {
        return Err("Cannot suspend or delete your own super admin account.".to_string());
    }

    let target_row = client
        .query_one("SELECT email FROM \"user\" WHERE id = $1", &[&user_id])
        .await
        .map_err(|_| "Target user not found.".to_string())?;
    let target_email: String = target_row.get("email");
    let now = Utc::now().naive_utc();

    match action.as_str() {
        "update" => {
            if let Some(n) = name {
                let _ = client.execute("UPDATE \"user\" SET name = $1, updated_at = $2 WHERE id = $3", &[&n.trim(), &now, &user_id]).await;
            }
            if let Some(q) = daily_introspection_limit {
                let qi = q.clamp(1, 10000) as i32;
                let _ = client.execute("UPDATE \"user\" SET daily_introspection_limit = $1, updated_at = $2 WHERE id = $3", &[&qi, &now, &user_id]).await;
            }
            insert_audit_log(&client, Some(&admin.id), "admin.user.updated", Some(&user_id), serde_json::json!({}), None).await;
            Ok(None)
        }
        "set_quota" => {
            let qi = daily_introspection_limit.unwrap_or(50).clamp(1, 10000) as i32;
            let _ = client.execute("UPDATE \"user\" SET daily_introspection_limit = $1, updated_at = $2 WHERE id = $3", &[&qi, &now, &user_id]).await;
            insert_audit_log(&client, Some(&admin.id), "admin.user.quota_updated", Some(&user_id), serde_json::json!({ "quota": qi }), None).await;
            Ok(None)
        }
        "suspend" => {
            let _ = client.execute("UPDATE \"user\" SET banned = true, updated_at = $1 WHERE id = $2", &[&now, &user_id]).await;
            let _ = client.execute("DELETE FROM \"session\" WHERE user_id = $1", &[&user_id]).await;
            insert_audit_log(&client, Some(&admin.id), "admin.user.suspended", Some(&user_id), serde_json::json!({}), None).await;
            Ok(None)
        }
        "unsuspend" => {
            let _ = client.execute("UPDATE \"user\" SET banned = false, updated_at = $1 WHERE id = $2", &[&now, &user_id]).await;
            insert_audit_log(&client, Some(&admin.id), "admin.user.unsuspended", Some(&user_id), serde_json::json!({}), None).await;
            Ok(None)
        }
        "reset_password" => {
            let temp_password = generate_temp_password();
            let hash = hash_password(&temp_password)?;
            let _ = client
                .execute(
                    "UPDATE \"account\" SET password = $1, updated_at = $2 WHERE user_id = $3 AND provider_id = 'credential'",
                    &[&hash, &now, &user_id],
                )
                .await;
            let _ = client
                .execute(
                    "UPDATE \"user\" SET must_change_password = true, updated_at = $1 WHERE id = $2",
                    &[&now, &user_id],
                )
                .await;
            let _ = client.execute("DELETE FROM \"session\" WHERE user_id = $1", &[&user_id]).await;
            insert_audit_log(&client, Some(&admin.id), "admin.user.password_reset", Some(&user_id), serde_json::json!({}), None).await;
            Ok(Some(CreateUserResponse {
                user_id,
                email: target_email,
                temp_password,
            }))
        }
        "reset_2fa" => {
            let _ = client.execute("DELETE FROM \"two_factor\" WHERE user_id = $1", &[&user_id]).await;
            let _ = client.execute("UPDATE \"user\" SET two_factor_enabled = false, updated_at = $1 WHERE id = $2", &[&now, &user_id]).await;
            insert_audit_log(&client, Some(&admin.id), "admin.user.2fa_reset", Some(&user_id), serde_json::json!({}), None).await;
            Ok(None)
        }
        "revoke_sessions" => {
            let _ = client.execute("DELETE FROM \"session\" WHERE user_id = $1", &[&user_id]).await;
            insert_audit_log(&client, Some(&admin.id), "admin.user.sessions_revoked", Some(&user_id), serde_json::json!({}), None).await;
            Ok(None)
        }
        "delete" => {
            let _ = client.execute("DELETE FROM \"user\" WHERE id = $1", &[&user_id]).await;
            insert_audit_log(&client, Some(&admin.id), "admin.user.deleted", Some(&user_id), serde_json::json!({}), None).await;
            Ok(None)
        }
        _ => Err("Unsupported user action.".to_string()),
    }
}

#[tauri::command]
pub async fn admin_list_audit_logs(
    state: State<'_, AppState>,
    filters: Option<AuditFilterInput>,
) -> Result<AdminAuditPage, String> {
    let (_sid, _admin, client) = require_super_admin(&state).await?;
    let rows = client
        .query(
            "SELECT a.id::text, a.created_at, a.actor_user_id, u.email AS actor_email, a.action, a.target_user_id, a.metadata
             FROM audit_log a
             LEFT JOIN \"user\" u ON u.id = a.actor_user_id
             ORDER BY a.created_at DESC
             LIMIT 300",
            &[],
        )
        .await
        .map_err(|e| format!("Query failed: {e}"))?;

    let mut entries: Vec<AdminAuditEntry> = rows
        .into_iter()
        .map(|r| {
            let created_at: chrono::DateTime<Utc> = r.get("created_at");
            AdminAuditEntry {
                id: r.get("id"),
                created_at: created_at.to_rfc3339(),
                actor_user_id: r.get("actor_user_id"),
                actor_email: r.get("actor_email"),
                action: r.get("action"),
                target_user_id: r.get("target_user_id"),
                metadata: r.get("metadata"),
            }
        })
        .collect();

    let login_failures_count = entries.iter().filter(|e| e.action == "auth.login.failed").count() as i64;
    let login_lockouts_count = entries.iter().filter(|e| e.action == "auth.login.locked").count() as i64;

    if let Some(f) = filters {
        if let Some(q) = f.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let ql = q.to_lowercase();
            entries.retain(|e| {
                e.action.to_lowercase().contains(&ql)
                    || e.actor_email.as_deref().unwrap_or("").to_lowercase().contains(&ql)
            });
        }
        if let Some(cat) = f.category.as_deref().filter(|s| !s.is_empty()) {
            entries.retain(|e| e.action.starts_with(&format!("{cat}.")));
        }
        if let Some(eng) = f.engine.as_deref().filter(|s| !s.is_empty()) {
            let target = if eng == "postgres" { "pg" } else { eng };
            entries.retain(|e| {
                e.metadata.get("engine").and_then(|v| v.as_str()) == Some(target)
                    || e.action.contains(eng)
            });
        }
        if let Some(st) = f.status.as_deref().filter(|s| !s.is_empty()) {
            entries.retain(|e| {
                if st == "failed" {
                    e.action.contains("failed") || e.action.contains("locked")
                } else {
                    !e.action.contains("failed") && !e.action.contains("locked")
                }
            });
        }
        if let Some(from) = f.from.as_deref().filter(|s| !s.is_empty()) {
            entries.retain(|e| e.created_at.as_str() >= from);
        }
        if let Some(to) = f.to.as_deref().filter(|s| !s.is_empty()) {
            let to_end = format!("{to}T23:59:59Z");
            entries.retain(|e| e.created_at <= to_end);
        }
    }

    Ok(AdminAuditPage {
        entries,
        login_failures_count,
        login_lockouts_count,
    })
}

#[tauri::command]
pub async fn admin_get_usage_summary(state: State<'_, AppState>) -> Result<UsageSummary, String> {
    let (_sid, _admin, client) = require_super_admin(&state).await?;
    let cutoff = Utc::now() - Duration::days(14);

    let rows = client
        .query(
            "SELECT ie.id::text, ie.created_at, ie.user_id, COALESCE(u.email, 'unknown') AS user_email,
                    ie.engine::text AS engine, ie.host_hash, ie.status::text AS status, ie.error_code,
                    ie.duration_ms::bigint AS duration_ms, ie.object_count::bigint AS object_count
             FROM introspection_event ie
             LEFT JOIN \"user\" u ON u.id = ie.user_id
             WHERE ie.created_at >= $1
             ORDER BY ie.created_at DESC
             LIMIT 500",
            &[&cutoff],
        )
        .await
        .map_err(|e| format!("Query failed: {e}"))?;

    struct RawEv {
        id: String,
        created_at: String,
        user_id: String,
        user_email: String,
        engine: String,
        host_hash: String,
        status: String,
        error_code: Option<String>,
        duration_ms: i64,
        object_count: i64,
    }

    let events: Vec<RawEv> = rows
        .into_iter()
        .map(|r| {
            let dt: chrono::DateTime<Utc> = r.get("created_at");
            RawEv {
                id: r.get("id"),
                created_at: dt.to_rfc3339(),
                user_id: r.get("user_id"),
                user_email: r.get("user_email"),
                engine: r.get("engine"),
                host_hash: r.get("host_hash"),
                status: r.get("status"),
                error_code: r.get("error_code"),
                duration_ms: r.get("duration_ms"),
                object_count: r.get("object_count"),
            }
        })
        .collect();

    let total_runs = events.len() as i64;
    let success_runs = events.iter().filter(|e| e.status == "success").count() as i64;
    let error_runs = total_runs - success_runs;
    let pg = events.iter().filter(|e| e.engine == "pg").count() as i64;
    let mongo = events.iter().filter(|e| e.engine == "mongo").count() as i64;

    let mut daily_map: BTreeMap<String, (i64, i64, i64)> = BTreeMap::new();
    let mut user_map: BTreeMap<String, (String, i64, i64, i64)> = BTreeMap::new();
    let mut err_map: BTreeMap<String, i64> = BTreeMap::new();

    for ev in &events {
        let day = ev.created_at.chars().take(10).collect::<String>();
        let d_entry = daily_map.entry(day).or_insert((0, 0, 0));
        d_entry.0 += 1;
        if ev.status == "success" {
            d_entry.1 += 1;
        } else {
            d_entry.2 += 1;
        }

        let u_entry = user_map.entry(ev.user_id.clone()).or_insert((ev.user_email.clone(), 0, 0, 0));
        u_entry.1 += 1;
        if ev.status == "success" {
            u_entry.2 += 1;
        } else {
            u_entry.3 += 1;
        }

        if let Some(code) = &ev.error_code {
            *err_map.entry(code.clone()).or_insert(0) += 1;
        }
    }

    let daily = daily_map
        .into_iter()
        .map(|(date, (total, success, error))| UsageDayBucket { date, total, success, error })
        .collect();
    let per_user = user_map
        .into_iter()
        .map(|(user_id, (email, total, success, error))| UsageUserCount { user_id, email, total, success, error })
        .collect();
    let error_codes = err_map
        .into_iter()
        .map(|(error_code, count)| UsageErrorBreakdown { error_code, count })
        .collect();
    let recent_events = events
        .into_iter()
        .take(50)
        .map(|ev| UsageRecentEvent {
            id: ev.id,
            created_at: ev.created_at,
            user_email: ev.user_email,
            engine: ev.engine,
            host_hash_prefix: ev.host_hash.chars().take(8).collect(),
            status: ev.status,
            error_code: ev.error_code,
            duration_ms: ev.duration_ms,
            object_count: ev.object_count,
        })
        .collect();

    Ok(UsageSummary {
        total_runs,
        success_runs,
        error_runs,
        engine_split: EngineSplit { pg, mongo },
        daily,
        per_user,
        error_codes,
        recent_events,
    })
}

#[tauri::command]
pub async fn admin_get_controls(state: State<'_, AppState>) -> Result<AdminControlsState, String> {
    let (_sid, _admin, client) = require_super_admin(&state).await?;

    let kill_switch_enabled = client
        .query_opt("SELECT value FROM app_setting WHERE key = 'kill_switch'", &[])
        .await
        .ok()
        .flatten()
        .and_then(|r| r.get::<_, serde_json::Value>("value").get("enabled")?.as_bool())
        .unwrap_or(false);

    let default_daily_quota = client
        .query_opt("SELECT value FROM app_setting WHERE key = 'default_daily_quota'", &[])
        .await
        .ok()
        .flatten()
        .and_then(|r| r.get::<_, serde_json::Value>("value").get("limit")?.as_i64())
        .unwrap_or(50);

    let rows = client
        .query("SELECT host_hash, created_at, created_by FROM host_blocklist ORDER BY created_at DESC", &[])
        .await
        .unwrap_or_default();

    let blocked_hosts = rows
        .into_iter()
        .map(|r| {
            let h: String = r.get("host_hash");
            let dt: chrono::DateTime<Utc> = r.get("created_at");
            BlockedHostEntry {
                host_hash_prefix: h.chars().take(12).collect(),
                host_hash: h,
                created_at: dt.to_rfc3339(),
                created_by: r.get("created_by"),
            }
        })
        .collect();

    Ok(AdminControlsState {
        kill_switch_enabled,
        default_daily_quota,
        allow_private_hosts: true,
        blocked_hosts,
        allowed_pg_suffixes: vec![".neon.tech".into(), ".supabase.co".into(), ".pooler.supabase.com".into()],
        allowed_mongo_suffixes: vec![".mongodb.net".into()],
        allowed_pg_ports: vec![5432, 6543],
        allowed_mongo_ports: vec![27017],
    })
}

#[tauri::command]
pub async fn admin_update_controls(
    state: State<'_, AppState>,
    action: String,
    enabled: Option<bool>,
    default_daily_quota: Option<i64>,
    hostname: Option<String>,
    host_hash: Option<String>,
) -> Result<(), String> {
    let (_sid, admin, client) = require_super_admin(&state).await?;
    let now = Utc::now();
    let pepper = state.audit_hash_pepper.as_deref();

    match action.as_str() {
        "set_kill_switch" => {
            let val = enabled.unwrap_or(false);
            let json = serde_json::json!({ "enabled": val });
            client
                .execute(
                    "INSERT INTO app_setting (key, value, updated_at) VALUES ('kill_switch', $1, $2)
                     ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = $2",
                    &[&json, &now],
                )
                .await
                .map_err(|e| format!("Update failed: {e}"))?;
            insert_audit_log(&client, Some(&admin.id), "admin.controls.kill_switch", None, serde_json::json!({ "enabled": val }), None).await;
        }
        "set_default_quota" => {
            let limit = default_daily_quota.unwrap_or(50).clamp(1, 10000);
            let json = serde_json::json!({ "limit": limit });
            client
                .execute(
                    "INSERT INTO app_setting (key, value, updated_at) VALUES ('default_daily_quota', $1, $2)
                     ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = $2",
                    &[&json, &now],
                )
                .await
                .map_err(|e| format!("Update failed: {e}"))?;
            insert_audit_log(&client, Some(&admin.id), "admin.controls.default_quota", None, serde_json::json!({ "limit": limit }), None).await;
        }
        "add_blocked_host" => {
            let host = hostname.unwrap_or_default().trim().to_lowercase();
            if host.is_empty() {
                return Err("Hostname is required.".to_string());
            }
            let h = hash_value(pepper, "host", &host);
            client
                .execute(
                    "INSERT INTO host_blocklist (host_hash, created_at, created_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
                    &[&h, &now, &admin.email],
                )
                .await
                .map_err(|e| format!("Insert failed: {e}"))?;
            insert_audit_log(&client, Some(&admin.id), "admin.controls.host_blocked", None, serde_json::json!({ "hostHashPrefix": &h[..8] }), None).await;
        }
        "remove_blocked_host" => {
            let h = host_hash.unwrap_or_default();
            client
                .execute("DELETE FROM host_blocklist WHERE host_hash = $1", &[&h])
                .await
                .map_err(|e| format!("Delete failed: {e}"))?;
            insert_audit_log(&client, Some(&admin.id), "admin.controls.host_unblocked", None, serde_json::json!({}), None).await;
        }
        _ => return Err("Unsupported control action.".to_string()),
    }
    Ok(())
}

#[tauri::command]
pub async fn admin_list_own_sessions(state: State<'_, AppState>) -> Result<Vec<ActiveSessionRow>, String> {
    let (current_sid, admin, client) = require_super_admin(&state).await?;
    let rows = client
        .query(
            "SELECT id, COALESCE(user_agent, 'Unknown device') AS device_name, created_at, expires_at
             FROM \"session\" WHERE user_id = $1 ORDER BY created_at DESC",
            &[&admin.id],
        )
        .await
        .map_err(|e| format!("Query failed: {e}"))?;

    Ok(rows
        .into_iter()
        .map(|r| {
            let id: String = r.get("id");
            let c: chrono::NaiveDateTime = r.get("created_at");
            let e: chrono::NaiveDateTime = r.get("expires_at");
            ActiveSessionRow {
                is_current: id == current_sid,
                id,
                device_name: r.get("device_name"),
                created_at: c.and_utc().to_rfc3339(),
                expires_at: e.and_utc().to_rfc3339(),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn admin_revoke_session(state: State<'_, AppState>, session_id: String) -> Result<(), String> {
    let (current_sid, admin, client) = require_super_admin(&state).await?;
    if session_id == current_sid {
        return Err("Cannot revoke the active desktop session from here.".to_string());
    }
    client
        .execute("DELETE FROM \"session\" WHERE id = $1 AND user_id = $2", &[&session_id, &admin.id])
        .await
        .map_err(|e| format!("Revoke failed: {e}"))?;
    insert_audit_log(&client, Some(&admin.id), "admin.security.session_revoked", Some(&admin.id), serde_json::json!({}), None).await;
    Ok(())
}

#[tauri::command]
pub async fn audit_report_activity(
    state: State<'_, AppState>,
    event: String,
    engine: Option<String>,
    reason: Option<String>,
    format: Option<String>,
) -> Result<(), String> {
    if let Ok((_sid, user, client)) = require_session_user(&state).await {
        insert_audit_log(
            &client,
            Some(&user.id),
            &event,
            Some(&user.id),
            serde_json::json!({
                "engine": engine,
                "reason": reason,
                "format": format,
            }),
            None,
        )
        .await;
    }
    Ok(())
}
