use crate::auth::require_session_user;
use crate::db::{hash_value, insert_audit_log, make_rustls_connector, sanitize_pg_uri_for_rustls, AppState};
use chrono::Utc;
use rustls::pki_types::ServerName;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};
use std::time::{Duration, Instant};
use tauri::State;
use tokio_postgres::{Client, Config, NoTls};
use url::Url;
use uuid::Uuid;

const MAX_TABLES: usize = 500;
const MAX_COLUMNS: usize = 10_000;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgColumn {
    pub name: String,
    pub ordinal: i32,
    pub data_type: String,
    pub nullable: bool,
    pub default_value: Option<String>,
    pub identity: Option<String>,
    pub generated: Option<String>,
    pub collation: Option<String>,
    pub comment: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgConstraint {
    pub name: String,
    #[serde(rename = "type")]
    pub constraint_type: String,
    pub columns: Vec<String>,
    pub definition: String,
    pub foreign_table_schema: Option<String>,
    pub foreign_table_name: Option<String>,
    pub foreign_columns: Vec<String>,
    pub on_update: Option<String>,
    pub on_delete: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgIndex {
    pub name: String,
    pub method: String,
    pub columns: Vec<String>,
    pub is_unique: bool,
    pub is_primary: bool,
    pub predicate: Option<String>,
    pub size_bytes: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgTrigger {
    pub name: String,
    pub timing: String,
    pub events: Vec<String>,
    pub function_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgPolicy {
    pub name: String,
    pub command: String,
    pub permissive: bool,
    pub roles: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgTable {
    pub schema: String,
    pub name: String,
    pub kind: String,
    pub comment: Option<String>,
    pub row_estimate: i64,
    pub table_bytes: i64,
    pub index_bytes: i64,
    pub total_bytes: i64,
    pub rls_enabled: bool,
    pub columns: Vec<PgColumn>,
    pub constraints: Vec<PgConstraint>,
    pub indexes: Vec<PgIndex>,
    pub triggers: Vec<PgTrigger>,
    pub policies: Vec<PgPolicy>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgRelation {
    pub id: String,
    pub constraint_name: String,
    pub from_schema: String,
    pub from_table: String,
    pub from_columns: Vec<String>,
    pub to_schema: String,
    pub to_table: String,
    pub to_columns: Vec<String>,
    pub on_update: Option<String>,
    pub on_delete: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgSchemaInfo {
    pub name: String,
    pub comment: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgEnum {
    pub schema: String,
    pub name: String,
    pub values: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgDomain {
    pub schema: String,
    pub name: String,
    pub data_type: String,
    pub nullable: bool,
    pub default_value: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgExtension {
    pub schema: String,
    pub name: String,
    pub version: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgSequence {
    pub schema: String,
    pub name: String,
    pub data_type: String,
    pub owned_by_table: Option<String>,
    pub owned_by_column: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgCaps {
    pub max_tables: usize,
    pub max_columns: usize,
    pub table_count: usize,
    pub column_count: usize,
    pub truncated: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgSnapshot {
    pub engine: String,
    pub database: String,
    pub schemas: Vec<PgSchemaInfo>,
    pub tables: Vec<PgTable>,
    pub relations: Vec<PgRelation>,
    pub enums: Vec<PgEnum>,
    pub domains: Vec<PgDomain>,
    pub extensions: Vec<PgExtension>,
    pub sequences: Vec<PgSequence>,
    pub caps: PgCaps,
    pub warnings: Vec<String>,
    pub duration_ms: u64,
}

fn fk_action_label(code: Option<&str>) -> Option<String> {
    match code {
        Some("a") => Some("NO ACTION".to_string()),
        Some("r") => Some("RESTRICT".to_string()),
        Some("c") => Some("CASCADE".to_string()),
        Some("n") => Some("SET NULL".to_string()),
        Some("d") => Some("SET DEFAULT".to_string()),
        _ => None,
    }
}

fn decode_tgtype(tgtype: i32) -> (String, Vec<String>) {
    let timing = if tgtype & 2 != 0 {
        "BEFORE"
    } else if tgtype & 64 != 0 {
        "INSTEAD OF"
    } else {
        "AFTER"
    }
    .to_string();

    let mut events = Vec::new();
    if tgtype & 4 != 0 {
        events.push("INSERT".to_string());
    }
    if tgtype & 8 != 0 {
        events.push("DELETE".to_string());
    }
    if tgtype & 16 != 0 {
        events.push("UPDATE".to_string());
    }
    if tgtype & 32 != 0 {
        events.push("TRUNCATE".to_string());
    }
    (timing, events)
}

fn policy_cmd_label(code: &str) -> String {
    match code {
        "r" => "SELECT".to_string(),
        "a" => "INSERT".to_string(),
        "w" => "UPDATE".to_string(),
        "d" => "DELETE".to_string(),
        "*" => "ALL".to_string(),
        other => other.to_string(),
    }
}

pub async fn check_controls_and_quota(
    app_client: &Client,
    pepper: Option<&str>,
    user_id: &str,
    user_limit: i64,
    host: &str,
) -> Result<String, String> {
    let kill_enabled = app_client
        .query_opt("SELECT value FROM app_setting WHERE key = 'kill_switch'", &[])
        .await
        .ok()
        .flatten()
        .and_then(|r| r.get::<_, serde_json::Value>("value").get("enabled")?.as_bool())
        .unwrap_or(false);
    if kill_enabled {
        return Err("KILL_SWITCH".to_string());
    }

    let host_hash = hash_value(pepper, "host", host);
    let blocked: i64 = app_client
        .query_one(
            "SELECT COUNT(*)::bigint FROM host_blocklist WHERE host_hash = $1",
            &[&host_hash],
        )
        .await
        .map(|r| r.get(0))
        .unwrap_or(0);
    if blocked > 0 {
        return Err("HOST_NOT_ALLOWED".to_string());
    }

    let start_of_day = Utc::now().date_naive().and_hms_opt(0, 0, 0).unwrap().and_utc();
    let today_count: i64 = app_client
        .query_one(
            "SELECT COUNT(*)::bigint FROM introspection_event WHERE user_id = $1 AND created_at >= $2",
            &[&user_id, &start_of_day],
        )
        .await
        .map(|r| r.get(0))
        .unwrap_or(0);
    if today_count >= user_limit {
        return Err("QUOTA_EXCEEDED".to_string());
    }

    Ok(host_hash)
}

pub async fn record_introspection_event(
    app_client: &Client,
    user_id: &str,
    engine: &str,
    host_hash: &str,
    status: &str,
    error_code: Option<&str>,
    duration_ms: u64,
    object_count: usize,
) {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now();
    let dur = duration_ms as i32;
    let obj = object_count as i32;
    let _ = app_client
        .execute(
            "INSERT INTO introspection_event (id, created_at, user_id, engine, host_hash, status, error_code, duration_ms, object_count)
             VALUES ($1::uuid, $2, $3, $4::text::engine_type, $5, $6::text::introspection_status, $7, $8, $9)",
            &[&id, &now, &user_id, &engine, &host_hash, &status, &error_code, &dur, &obj],
        )
        .await;
    insert_audit_log(
        app_client,
        Some(user_id),
        if engine == "pg" { "inspector.postgres.run" } else { "inspector.mongo.overview" },
        None,
        serde_json::json!({
            "engine": engine,
            "status": status,
            "errorCode": error_code,
            "durationMs": duration_ms,
            "objectCount": object_count,
        }),
        None,
    )
    .await;
}

#[tauri::command]
pub async fn inspect_postgres(state: State<'_, AppState>, uri: String) -> Result<PgSnapshot, String> {
    let (_sid, user, app_client) = require_session_user(&state).await?;
    let started = Instant::now();

    let parsed_url = Url::parse(uri.trim()).map_err(|_| "INVALID_URI".to_string())?;
    let scheme = parsed_url.scheme();
    if scheme != "postgres" && scheme != "postgresql" {
        return Err("INVALID_URI".to_string());
    }
    let host = parsed_url.host_str().ok_or_else(|| "INVALID_URI".to_string())?.to_string();
    let database = parsed_url.path().trim_start_matches('/').to_string();
    let database = if database.is_empty() { "postgres".to_string() } else { database };

    let host_hash = check_controls_and_quota(
        &app_client,
        state.audit_hash_pepper.as_deref(),
        &user.id,
        user.daily_introspection_limit,
        &host,
    )
    .await?;

    let sslmode = parsed_url
        .query_pairs()
        .find(|(k, _)| k == "sslmode")
        .map(|(_, v)| v.to_string())
        .unwrap_or_else(|| "require".to_string());

    let (clean_uri, _) = sanitize_pg_uri_for_rustls(&uri)?;
    let pg_config: Config = clean_uri.parse().map_err(|_| "INVALID_URI".to_string())?;

    let client = if sslmode == "disable" {
        let res = tokio::time::timeout(Duration::from_secs(12), pg_config.connect(NoTls)).await;
        match res {
            Err(_) => {
                record_introspection_event(&app_client, &user.id, "pg", &host_hash, "error", Some("PG_TIMEOUT"), started.elapsed().as_millis() as u64, 0).await;
                return Err("PG_TIMEOUT".to_string());
            }
            Ok(Err(e)) => {
                let code = if e.to_string().contains("password") || e.to_string().contains("auth") { "PG_AUTH_FAILED" } else { "PG_CONNECT_FAILED" };
                record_introspection_event(&app_client, &user.id, "pg", &host_hash, "error", Some(code), started.elapsed().as_millis() as u64, 0).await;
                return Err(code.to_string());
            }
            Ok(Ok((client, connection))) => {
                tokio::spawn(async move { let _ = connection.await; });
                client
            }
        }
    } else {
        let tls = make_rustls_connector()?;
        let _ = ServerName::try_from(host.clone());
        let res = tokio::time::timeout(Duration::from_secs(15), pg_config.connect(tls)).await;
        match res {
            Err(_) => {
                record_introspection_event(&app_client, &user.id, "pg", &host_hash, "error", Some("PG_TIMEOUT"), started.elapsed().as_millis() as u64, 0).await;
                return Err("PG_TIMEOUT".to_string());
            }
            Ok(Err(e)) => {
                let msg = e.to_string().to_lowercase();
                let code = if msg.contains("password") || msg.contains("auth") {
                    "PG_AUTH_FAILED"
                } else if msg.contains("tls") || msg.contains("ssl") || msg.contains("cert") {
                    "PG_TLS_FAILED"
                } else {
                    "PG_CONNECT_FAILED"
                };
                record_introspection_event(&app_client, &user.id, "pg", &host_hash, "error", Some(code), started.elapsed().as_millis() as u64, 0).await;
                return Err(code.to_string());
            }
            Ok(Ok((client, connection))) => {
                tokio::spawn(async move { let _ = connection.await; });
                client
            }
        }
    };

    // Enforce read-only transaction and statement timeout on the session
    let _ = client.batch_execute("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY; SET statement_timeout = '10000';").await;

    let mut warnings = Vec::new();

    // 1. Schemas
    let schema_rows = client
        .query(
            "SELECT n.nspname AS name, pg_catalog.obj_description(n.oid, 'pg_namespace') AS comment
             FROM pg_catalog.pg_namespace n
             WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
               AND n.nspname NOT LIKE 'pg_temp_%'
               AND n.nspname NOT LIKE 'pg_toast_temp_%'
             ORDER BY n.nspname",
            &[],
        )
        .await
        .map_err(|_| "PG_QUERY_FAILED".to_string())?;

    let schemas: Vec<PgSchemaInfo> = schema_rows
        .into_iter()
        .map(|r| PgSchemaInfo {
            name: r.get("name"),
            comment: r.get("comment"),
        })
        .collect();

    // 2. Tables
    let table_rows = client
        .query(
            "SELECT n.nspname AS schema_name, c.relname AS table_name,
                    CASE c.relkind WHEN 'r' THEN 'table' WHEN 'p' THEN 'partitioned_table' WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized_view' END AS kind,
                    pg_catalog.obj_description(c.oid, 'pg_class') AS comment,
                    GREATEST(c.reltuples, 0)::bigint AS row_estimate,
                    pg_catalog.pg_table_size(c.oid)::bigint AS table_bytes,
                    pg_catalog.pg_indexes_size(c.oid)::bigint AS index_bytes,
                    pg_catalog.pg_total_relation_size(c.oid)::bigint AS total_bytes,
                    c.relrowsecurity AS rls_enabled
             FROM pg_catalog.pg_class c
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             WHERE c.relkind IN ('r', 'p', 'v', 'm')
               AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
               AND n.nspname NOT LIKE 'pg_temp_%'
               AND n.nspname NOT LIKE 'pg_toast_temp_%'
             ORDER BY n.nspname, c.relname
             LIMIT $1",
            &[&(MAX_TABLES as i64 + 1)],
        )
        .await
        .map_err(|_| "PG_QUERY_FAILED".to_string())?;

    let mut truncated = false;
    let mut table_map: BTreeMap<(String, String), PgTable> = BTreeMap::new();
    for (idx, r) in table_rows.into_iter().enumerate() {
        if idx >= MAX_TABLES {
            truncated = true;
            warnings.push(format!("Table list truncated at {MAX_TABLES} objects."));
            break;
        }
        let schema: String = r.get("schema_name");
        let name: String = r.get("table_name");
        table_map.insert(
            (schema.clone(), name.clone()),
            PgTable {
                schema,
                name,
                kind: r.get("kind"),
                comment: r.get("comment"),
                row_estimate: r.get("row_estimate"),
                table_bytes: r.get("table_bytes"),
                index_bytes: r.get("index_bytes"),
                total_bytes: r.get("total_bytes"),
                rls_enabled: r.get("rls_enabled"),
                columns: Vec::new(),
                constraints: Vec::new(),
                indexes: Vec::new(),
                triggers: Vec::new(),
                policies: Vec::new(),
            },
        );
    }

    // 3. Columns
    let col_rows = client
        .query(
            "SELECT n.nspname AS schema_name, c.relname AS table_name, a.attname AS column_name,
                    a.attnum::int AS ordinal, pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
                    NOT a.attnotnull AS nullable, pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS default_value,
                    CASE a.attidentity WHEN 'a' THEN 'always' WHEN 'd' THEN 'by_default' ELSE NULL END AS identity,
                    CASE a.attgenerated WHEN 's' THEN 'stored' ELSE NULL END AS generated,
                    col.collname AS collation, pg_catalog.col_description(c.oid, a.attnum) AS comment
             FROM pg_catalog.pg_attribute a
             JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
             LEFT JOIN pg_catalog.pg_collation col ON col.oid = a.attcollation AND a.attcollation <> 0
             WHERE a.attnum > 0 AND NOT a.attisdropped AND c.relkind IN ('r', 'p', 'v', 'm')
               AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
               AND n.nspname NOT LIKE 'pg_temp_%'
               AND n.nspname NOT LIKE 'pg_toast_temp_%'
             ORDER BY n.nspname, c.relname, a.attnum
             LIMIT $1",
            &[&(MAX_COLUMNS as i64 + 1)],
        )
        .await
        .map_err(|_| "PG_QUERY_FAILED".to_string())?;

    let mut column_count = 0usize;
    for (idx, r) in col_rows.into_iter().enumerate() {
        if idx >= MAX_COLUMNS {
            truncated = true;
            warnings.push(format!("Column list truncated at {MAX_COLUMNS} columns."));
            break;
        }
        let key = (r.get::<_, String>("schema_name"), r.get::<_, String>("table_name"));
        if let Some(tbl) = table_map.get_mut(&key) {
            column_count += 1;
            tbl.columns.push(PgColumn {
                name: r.get("column_name"),
                ordinal: r.get("ordinal"),
                data_type: r.get("data_type"),
                nullable: r.get("nullable"),
                default_value: r.get("default_value"),
                identity: r.get("identity"),
                generated: r.get("generated"),
                collation: r.get("collation"),
                comment: r.get("comment"),
            });
        }
    }

    // 4. Constraints & Relations
    let mut relations = Vec::new();
    if let Ok(con_rows) = client
        .query(
            "SELECT n.nspname AS schema_name, c.relname AS table_name, con.conname AS constraint_name,
                    CASE con.contype WHEN 'p' THEN 'PRIMARY KEY' WHEN 'f' THEN 'FOREIGN KEY' WHEN 'u' THEN 'UNIQUE' WHEN 'c' THEN 'CHECK' WHEN 'x' THEN 'EXCLUSION' END AS constraint_type,
                    pg_catalog.pg_get_constraintdef(con.oid, true) AS definition,
                    COALESCE(ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord) JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum ORDER BY k.ord), ARRAY[]::text[]) AS columns,
                    fn.nspname AS foreign_schema_name, fc.relname AS foreign_table_name,
                    COALESCE(ARRAY(SELECT fa.attname::text FROM unnest(con.confkey) WITH ORDINALITY AS fk(attnum, ord) JOIN pg_catalog.pg_attribute fa ON fa.attrelid = con.confrelid AND fa.attnum = fk.attnum ORDER BY fk.ord), ARRAY[]::text[]) AS foreign_columns,
                    con.confupdtype::text AS on_update, con.confdeltype::text AS on_delete
             FROM pg_catalog.pg_constraint con
             JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             LEFT JOIN pg_catalog.pg_class fc ON fc.oid = con.confrelid
             LEFT JOIN pg_catalog.pg_namespace fn ON fn.oid = fc.relnamespace
             WHERE con.contype IN ('p', 'f', 'u', 'c', 'x')
               AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
               AND n.nspname NOT LIKE 'pg_temp_%'
               AND n.nspname NOT LIKE 'pg_toast_temp_%'
             ORDER BY n.nspname, c.relname, con.conname",
            &[],
        )
        .await
    {
        for r in con_rows {
            let schema: String = r.get("schema_name");
            let table: String = r.get("table_name");
            let cname: String = r.get("constraint_name");
            let ctype: String = r.get("constraint_type");
            let cols: Vec<String> = r.get("columns");
            let f_schema: Option<String> = r.get("foreign_schema_name");
            let f_table: Option<String> = r.get("foreign_table_name");
            let f_cols: Vec<String> = r.get("foreign_columns");
            let on_upd = fk_action_label(r.get::<_, Option<String>>("on_update").as_deref());
            let on_del = fk_action_label(r.get::<_, Option<String>>("on_delete").as_deref());

            if ctype == "FOREIGN KEY" {
                if let (Some(ts), Some(tt)) = (&f_schema, &f_table) {
                    relations.push(PgRelation {
                        id: format!("{schema}.{table}.{cname}"),
                        constraint_name: cname.clone(),
                        from_schema: schema.clone(),
                        from_table: table.clone(),
                        from_columns: cols.clone(),
                        to_schema: ts.clone(),
                        to_table: tt.clone(),
                        to_columns: f_cols.clone(),
                        on_update: on_upd.clone(),
                        on_delete: on_del.clone(),
                    });
                }
            }

            if let Some(tbl) = table_map.get_mut(&(schema, table)) {
                tbl.constraints.push(PgConstraint {
                    name: cname,
                    constraint_type: ctype,
                    columns: cols,
                    definition: r.get("definition"),
                    foreign_table_schema: f_schema,
                    foreign_table_name: f_table,
                    foreign_columns: f_cols,
                    on_update: on_upd,
                    on_delete: on_del,
                });
            }
        }
    }

    // 5. Indexes
    if let Ok(idx_rows) = client
        .query(
            "SELECT n.nspname AS schema_name, t.relname AS table_name, i.relname AS index_name,
                    am.amname AS method, idx.indisunique AS is_unique, idx.indisprimary AS is_primary,
                    pg_catalog.pg_get_expr(idx.indpred, idx.indrelid) AS predicate,
                    pg_catalog.pg_relation_size(i.oid)::bigint AS size_bytes,
                    COALESCE(ARRAY(SELECT COALESCE(a.attname::text, '(expr)') FROM unnest(idx.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord) LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum ORDER BY k.ord), ARRAY[]::text[]) AS columns
             FROM pg_catalog.pg_index idx
             JOIN pg_catalog.pg_class i ON i.oid = idx.indexrelid
             JOIN pg_catalog.pg_class t ON t.oid = idx.indrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
             JOIN pg_catalog.pg_am am ON am.oid = i.relam
             WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
               AND n.nspname NOT LIKE 'pg_temp_%'
               AND n.nspname NOT LIKE 'pg_toast_temp_%'
             ORDER BY n.nspname, t.relname, i.relname",
            &[],
        )
        .await
    {
        for r in idx_rows {
            let key = (r.get::<_, String>("schema_name"), r.get::<_, String>("table_name"));
            if let Some(tbl) = table_map.get_mut(&key) {
                tbl.indexes.push(PgIndex {
                    name: r.get("index_name"),
                    method: r.get("method"),
                    columns: r.get("columns"),
                    is_unique: r.get("is_unique"),
                    is_primary: r.get("is_primary"),
                    predicate: r.get("predicate"),
                    size_bytes: r.get("size_bytes"),
                });
            }
        }
    }

    // 6. Triggers
    if let Ok(trg_rows) = client
        .query(
            "SELECT n.nspname AS schema_name, c.relname AS table_name, tg.tgname AS trigger_name, tg.tgtype::int AS tgtype, p.proname AS function_name
             FROM pg_catalog.pg_trigger tg
             JOIN pg_catalog.pg_class c ON c.oid = tg.tgrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             JOIN pg_catalog.pg_proc p ON p.oid = tg.tgfoid
             WHERE NOT tg.tgisinternal
               AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
               AND n.nspname NOT LIKE 'pg_temp_%'
               AND n.nspname NOT LIKE 'pg_toast_temp_%'
             ORDER BY n.nspname, c.relname, tg.tgname",
            &[],
        )
        .await
    {
        for r in trg_rows {
            let key = (r.get::<_, String>("schema_name"), r.get::<_, String>("table_name"));
            if let Some(tbl) = table_map.get_mut(&key) {
                let (timing, events) = decode_tgtype(r.get("tgtype"));
                tbl.triggers.push(PgTrigger {
                    name: r.get("trigger_name"),
                    timing,
                    events,
                    function_name: r.get("function_name"),
                });
            }
        }
    }

    // 7. Policies
    if let Ok(pol_rows) = client
        .query(
            "SELECT n.nspname AS schema_name, c.relname AS table_name, pol.polname AS policy_name,
                    pol.polcmd::text AS command, pol.polpermissive AS permissive,
                    COALESCE(ARRAY(SELECT CASE WHEN r_oid = 0 THEN 'PUBLIC' ELSE r.rolname::text END FROM unnest(pol.polroles) AS r_oid LEFT JOIN pg_catalog.pg_roles r ON r.oid = r_oid), ARRAY['PUBLIC']::text[]) AS roles
             FROM pg_catalog.pg_policy pol
             JOIN pg_catalog.pg_class c ON c.oid = pol.polrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
               AND n.nspname NOT LIKE 'pg_temp_%'
               AND n.nspname NOT LIKE 'pg_toast_temp_%'
             ORDER BY n.nspname, c.relname, pol.polname",
            &[],
        )
        .await
    {
        for r in pol_rows {
            let key = (r.get::<_, String>("schema_name"), r.get::<_, String>("table_name"));
            if let Some(tbl) = table_map.get_mut(&key) {
                let cmd: String = r.get("command");
                tbl.policies.push(PgPolicy {
                    name: r.get("policy_name"),
                    command: policy_cmd_label(&cmd),
                    permissive: r.get("permissive"),
                    roles: r.get("roles"),
                });
            }
        }
    }

    // 8. Enums, Domains, Extensions, Sequences
    let enums = client
        .query(
            "SELECT n.nspname AS schema_name, t.typname AS enum_name, ARRAY_AGG(e.enumlabel::text ORDER BY e.enumsortorder) AS values
             FROM pg_catalog.pg_type t
             JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
             JOIN pg_catalog.pg_enum e ON e.enumtypid = t.oid
             WHERE t.typtype = 'e' AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
             GROUP BY n.nspname, t.typname ORDER BY n.nspname, t.typname",
            &[],
        )
        .await
        .map(|rows| {
            rows.into_iter()
                .map(|r| PgEnum {
                    schema: r.get("schema_name"),
                    name: r.get("enum_name"),
                    values: r.get("values"),
                })
                .collect()
        })
        .unwrap_or_default();

    let domains = client
        .query(
            "SELECT n.nspname AS schema_name, t.typname AS domain_name, pg_catalog.format_type(t.typbasetype, t.typtypmod) AS data_type,
                    NOT t.typnotnull AS nullable, t.typdefault AS default_value
             FROM pg_catalog.pg_type t
             JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
             WHERE t.typtype = 'd' AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
             ORDER BY n.nspname, t.typname",
            &[],
        )
        .await
        .map(|rows| {
            rows.into_iter()
                .map(|r| PgDomain {
                    schema: r.get("schema_name"),
                    name: r.get("domain_name"),
                    data_type: r.get("data_type"),
                    nullable: r.get("nullable"),
                    default_value: r.get("default_value"),
                })
                .collect()
        })
        .unwrap_or_default();

    let extensions = client
        .query(
            "SELECT n.nspname AS schema_name, e.extname AS name, e.extversion AS version
             FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace ORDER BY e.extname",
            &[],
        )
        .await
        .map(|rows| {
            rows.into_iter()
                .map(|r| PgExtension {
                    schema: r.get("schema_name"),
                    name: r.get("name"),
                    version: r.get("version"),
                })
                .collect()
        })
        .unwrap_or_default();

    let sequences = client
        .query(
            "SELECT n.nspname AS schema_name, c.relname AS sequence_name, pg_catalog.format_type(s.seqtypid, NULL) AS data_type,
                    tc.relname AS owned_by_table, a.attname AS owned_by_column
             FROM pg_catalog.pg_sequence s
             JOIN pg_catalog.pg_class c ON c.oid = s.seqrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             LEFT JOIN pg_catalog.pg_depend d ON d.objid = c.oid AND d.classid = 'pg_catalog.pg_class'::regclass AND d.refclassid = 'pg_catalog.pg_class'::regclass AND d.deptype = 'a'
             LEFT JOIN pg_catalog.pg_class tc ON tc.oid = d.refobjid
             LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = tc.oid AND a.attnum = d.refobjsubid
             WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
             ORDER BY n.nspname, c.relname",
            &[],
        )
        .await
        .map(|rows| {
            rows.into_iter()
                .map(|r| PgSequence {
                    schema: r.get("schema_name"),
                    name: r.get("sequence_name"),
                    data_type: r.get("data_type"),
                    owned_by_table: r.get("owned_by_table"),
                    owned_by_column: r.get("owned_by_column"),
                })
                .collect()
        })
        .unwrap_or_default();

    let tables: Vec<PgTable> = table_map.into_values().collect();
    let table_count = tables.len();
    let duration_ms = started.elapsed().as_millis() as u64;

    record_introspection_event(
        &app_client,
        &user.id,
        "pg",
        &host_hash,
        "success",
        None,
        duration_ms,
        table_count,
    )
    .await;

    let _unused: HashMap<String, String> = HashMap::new();

    Ok(PgSnapshot {
        engine: "postgres".to_string(),
        database,
        schemas,
        tables,
        relations,
        enums,
        domains,
        extensions,
        sequences,
        caps: PgCaps {
            max_tables: MAX_TABLES,
            max_columns: MAX_COLUMNS,
            table_count,
            column_count,
            truncated,
        },
        warnings,
        duration_ms,
    })
}
