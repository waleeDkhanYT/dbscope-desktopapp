use crate::auth::require_session_user;
use crate::db::AppState;
use crate::inspector_pg::{check_controls_and_quota, record_introspection_event};
use bson::{doc, Bson, Document};
use futures_util::TryStreamExt;
use mongodb::{options::ClientOptions, Client};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};
use std::time::{Duration, Instant};
use tauri::State;
use url::Url;

const MAX_DEPTH: usize = 6;
const MAX_FIELDS: usize = 500;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoIndexKey {
    pub field: String,
    pub direction: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoIndexInfo {
    pub name: String,
    pub keys: Vec<MongoIndexKey>,
    pub unique: bool,
    pub sparse: bool,
    pub partial_filter_keys: Vec<String>,
    pub expire_after_seconds: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoCollectionOptions {
    pub validator: Option<serde_json::Value>,
    pub validation_level: Option<String>,
    pub validation_action: Option<String>,
    pub time_field: Option<String>,
    pub meta_field: Option<String>,
    pub granularity: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoCollectionInfo {
    pub name: String,
    #[serde(rename = "type")]
    pub collection_type: String,
    pub capped: bool,
    pub options: MongoCollectionOptions,
    pub indexes: Vec<MongoIndexInfo>,
    pub estimated_document_count: Option<i64>,
    pub storage_size_bytes: Option<i64>,
    pub avg_obj_size_bytes: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoSnapshot {
    pub engine: String,
    pub database: String,
    pub databases: Vec<String>,
    pub listing_restricted: bool,
    pub collections: Vec<MongoCollectionInfo>,
    pub warnings: Vec<String>,
    pub duration_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoTypeShare {
    #[serde(rename = "type")]
    pub type_name: String,
    pub percentage: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoInferredRef {
    pub target_collection: String,
    pub confidence: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoInferredField {
    pub path: String,
    pub types: Vec<MongoTypeShare>,
    pub presence_percentage: f64,
    pub required: bool,
    pub array_element_types: Vec<MongoTypeShare>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inferred_reference: Option<MongoInferredRef>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MongoCollectionSchema {
    pub database: String,
    pub collection: String,
    pub sampled: usize,
    pub total_estimate: Option<i64>,
    pub truncated: bool,
    pub max_depth: usize,
    pub max_fields: usize,
    pub fields: Vec<MongoInferredField>,
    pub warnings: Vec<String>,
    pub duration_ms: u64,
}

async fn connect_mongo(uri: &str) -> Result<(Client, String, String), String> {
    let parsed = Url::parse(uri.trim()).map_err(|_| "INVALID_URI".to_string())?;
    let scheme = parsed.scheme();
    if scheme != "mongodb" && scheme != "mongodb+srv" {
        return Err("INVALID_URI".to_string());
    }
    let host = parsed.host_str().unwrap_or("localhost").to_string();
    let default_db = parsed.path().trim_start_matches('/').to_string();
    let default_db = if default_db.is_empty() { "admin".to_string() } else { default_db };

    let mut opts = ClientOptions::parse(uri.trim())
        .await
        .map_err(|_| "MONGO_CONNECT_FAILED".to_string())?;
    opts.connect_timeout = Some(Duration::from_secs(8));
    opts.server_selection_timeout = Some(Duration::from_secs(8));
    opts.app_name = Some("dbscope".to_string());

    let client = Client::with_options(opts).map_err(|_| "MONGO_CONNECT_FAILED".to_string())?;
    Ok((client, host, default_db))
}

#[tauri::command]
pub async fn inspect_mongo_overview(
    state: State<'_, AppState>,
    uri: String,
    database: Option<String>,
) -> Result<MongoSnapshot, String> {
    let (_sid, user, app_client) = require_session_user(&state).await?;
    let started = Instant::now();

    let (client, host, uri_db) = connect_mongo(&uri).await?;
    let host_hash = check_controls_and_quota(
        &app_client,
        state.audit_hash_pepper.as_deref(),
        &user.id,
        user.daily_introspection_limit,
        &host,
    )
    .await?;

    let target_db = database.filter(|d| !d.trim().is_empty()).unwrap_or(uri_db);
    let mut warnings = Vec::new();
    let mut listing_restricted = false;

    let databases = match client.list_database_names().await {
        Ok(names) => {
            let mut filtered: Vec<String> = names
                .into_iter()
                .filter(|n| n != "admin" && n != "local" && n != "config")
                .collect();
            if !filtered.contains(&target_db) {
                filtered.insert(0, target_db.clone());
            }
            filtered
        }
        Err(_) => {
            listing_restricted = true;
            warnings.push("Database listing is restricted for this user; showing target database only.".to_string());
            vec![target_db.clone()]
        }
    };

    let db = client.database(&target_db);
    let cursor_res = db.list_collections().await;
    let mut cursor = match cursor_res {
        Ok(c) => c,
        Err(e) => {
            let msg = e.to_string().to_lowercase();
            let code = if msg.contains("auth") { "MONGO_AUTH_FAILED" } else { "MONGO_QUERY_FAILED" };
            record_introspection_event(&app_client, &user.id, "mongo", &host_hash, "error", Some(code), started.elapsed().as_millis() as u64, 0).await;
            return Err(code.to_string());
        }
    };

    let mut collections = Vec::new();
    while let Some(spec) = cursor.try_next().await.map_err(|_| "MONGO_QUERY_FAILED".to_string())? {
        let name = spec.name.clone();
        if name.starts_with("system.") {
            continue;
        }
        let col_type = format!("{:?}", spec.collection_type).to_lowercase();
        let col_type = if col_type.contains("view") {
            "view"
        } else if col_type.contains("timeseries") {
            "timeseries"
        } else {
            "collection"
        }
        .to_string();

        let coll = db.collection::<Document>(&name);
        let estimated = coll.estimated_document_count().await.ok().map(|n| n as i64);

        let mut indexes = Vec::new();
        if let Ok(mut idx_cur) = coll.list_indexes().await {
            while let Ok(Some(idx)) = idx_cur.try_next().await {
                let idx_name = idx
                    .options
                    .as_ref()
                    .and_then(|o| o.name.clone())
                    .unwrap_or_else(|| "unnamed".to_string());
                let unique = idx.options.as_ref().and_then(|o| o.unique).unwrap_or(false);
                let sparse = idx.options.as_ref().and_then(|o| o.sparse).unwrap_or(false);
                let expire_after_seconds = idx
                    .options
                    .as_ref()
                    .and_then(|o| o.expire_after)
                    .map(|d| d.as_secs() as i64);
                let partial_filter_keys = idx
                    .options
                    .as_ref()
                    .and_then(|o| o.partial_filter_expression.as_ref())
                    .map(|d| d.keys().cloned().collect())
                    .unwrap_or_default();
                let keys = idx
                    .keys
                    .iter()
                    .map(|(k, v)| MongoIndexKey {
                        field: k.clone(),
                        direction: format!("{v}"),
                    })
                    .collect();
                indexes.push(MongoIndexInfo {
                    name: idx_name,
                    keys,
                    unique,
                    sparse,
                    partial_filter_keys,
                    expire_after_seconds,
                });
            }
        }

        let validator = spec
            .options
            .validator
            .as_ref()
            .and_then(|d| serde_json::to_value(d).ok());

        collections.push(MongoCollectionInfo {
            name,
            collection_type: col_type,
            capped: spec.options.capped.unwrap_or(false),
            options: MongoCollectionOptions {
                validator,
                validation_level: spec.options.validation_level.map(|v| format!("{v:?}")),
                validation_action: spec.options.validation_action.map(|v| format!("{v:?}")),
                time_field: spec.options.timeseries.as_ref().map(|t| t.time_field.clone()),
                meta_field: spec.options.timeseries.as_ref().and_then(|t| t.meta_field.clone()),
                granularity: spec.options.timeseries.as_ref().and_then(|t| t.granularity.as_ref().map(|g| format!("{g:?}"))),
            },
            indexes,
            estimated_document_count: estimated,
            storage_size_bytes: None,
            avg_obj_size_bytes: None,
        });
    }

    let duration_ms = started.elapsed().as_millis() as u64;
    record_introspection_event(
        &app_client,
        &user.id,
        "mongo",
        &host_hash,
        "success",
        None,
        duration_ms,
        collections.len(),
    )
    .await;

    Ok(MongoSnapshot {
        engine: "mongo".to_string(),
        database: target_db,
        databases,
        listing_restricted,
        collections,
        warnings,
        duration_ms,
    })
}

fn bson_type_name(val: &Bson) -> &'static str {
    match val {
        Bson::Double(_) => "double",
        Bson::String(_) => "string",
        Bson::Array(_) => "array",
        Bson::Document(_) => "object",
        Bson::Boolean(_) => "boolean",
        Bson::Null => "null",
        Bson::RegularExpression(_) => "regex",
        Bson::Int32(_) => "int32",
        Bson::Timestamp(_) => "timestamp",
        Bson::Int64(_) => "int64",
        Bson::Decimal128(_) => "decimal128",
        Bson::DateTime(_) => "date",
        Bson::Binary(_) => "binary",
        Bson::ObjectId(_) => "objectId",
        _ => "other",
    }
}

#[derive(Default)]
struct FieldAcc {
    seen_docs: usize,
    type_counts: HashMap<&'static str, usize>,
    array_elem_counts: HashMap<&'static str, usize>,
    has_object_id: bool,
}

fn walk_doc(
    doc: &Document,
    prefix: &str,
    depth: usize,
    acc: &mut BTreeMap<String, FieldAcc>,
    truncated: &mut bool,
) {
    if depth > MAX_DEPTH {
        return;
    }
    for (k, v) in doc {
        let path = if prefix.is_empty() { k.clone() } else { format!("{prefix}.{k}") };
        if !acc.contains_key(&path) && acc.len() >= MAX_FIELDS {
            *truncated = true;
            continue;
        }
        let entry = acc.entry(path.clone()).or_default();
        entry.seen_docs += 1;
        let tname = bson_type_name(v);
        *entry.type_counts.entry(tname).or_insert(0) += 1;
        if matches!(v, Bson::ObjectId(_)) {
            entry.has_object_id = true;
        }
        match v {
            Bson::Document(sub) => {
                walk_doc(sub, &path, depth + 1, acc, truncated);
            }
            Bson::Array(arr) => {
                for item in arr.iter().take(20) {
                    let elem_t = bson_type_name(item);
                    *acc.entry(path.clone()).or_default().array_elem_counts.entry(elem_t).or_insert(0) += 1;
                    if let Bson::Document(sub) = item {
                        walk_doc(sub, &format!("{path}[]"), depth + 1, acc, truncated);
                    }
                }
            }
            _ => {}
        }
    }
}

#[tauri::command]
pub async fn inspect_mongo_collection_schema(
    state: State<'_, AppState>,
    uri: String,
    database: String,
    collection: String,
    sample_size: Option<i64>,
) -> Result<MongoCollectionSchema, String> {
    let (_sid, user, app_client) = require_session_user(&state).await?;
    let started = Instant::now();
    let (client, host, _) = connect_mongo(&uri).await?;
    let _ = check_controls_and_quota(
        &app_client,
        state.audit_hash_pepper.as_deref(),
        &user.id,
        user.daily_introspection_limit,
        &host,
    )
    .await?;

    let size = sample_size.unwrap_or(200).clamp(1, 1000);
    let db = client.database(&database);
    let coll = db.collection::<Document>(&collection);
    let total_estimate = coll.estimated_document_count().await.ok().map(|n| n as i64);

    let pipeline = vec![doc! { "$sample": { "size": size } }];
    let mut cursor = coll
        .aggregate(pipeline)
        .max_time(Duration::from_secs(10))
        .await
        .map_err(|_| "MONGO_QUERY_FAILED".to_string())?;

    let mut sampled = 0usize;
    let mut acc: BTreeMap<String, FieldAcc> = BTreeMap::new();
    let mut truncated = false;

    while let Some(doc) = cursor.try_next().await.map_err(|_| "MONGO_QUERY_FAILED".to_string())? {
        sampled += 1;
        walk_doc(&doc, "", 1, &mut acc, &mut truncated);
    }

    let fields = acc
        .into_iter()
        .map(|(path, f)| {
            let total_t: usize = f.type_counts.values().sum::<usize>().max(1);
            let mut types: Vec<MongoTypeShare> = f
                .type_counts
                .into_iter()
                .map(|(t, c)| MongoTypeShare {
                    type_name: t.to_string(),
                    percentage: ((c as f64 / total_t as f64) * 1000.0).round() / 10.0,
                })
                .collect();
            types.sort_by(|a, b| b.percentage.partial_cmp(&a.percentage).unwrap_or(std::cmp::Ordering::Equal));

            let total_arr: usize = f.array_elem_counts.values().sum::<usize>().max(1);
            let array_element_types: Vec<MongoTypeShare> = f
                .array_elem_counts
                .into_iter()
                .map(|(t, c)| MongoTypeShare {
                    type_name: t.to_string(),
                    percentage: ((c as f64 / total_arr as f64) * 1000.0).round() / 10.0,
                })
                .collect();

            let presence_percentage = if sampled > 0 {
                ((f.seen_docs as f64 / sampled as f64) * 1000.0).round() / 10.0
            } else {
                0.0
            };

            let inferred_reference = if f.has_object_id && path != "_id" && path.to_lowercase().ends_with("id") {
                let base = path.trim_end_matches("Id").trim_end_matches("_id");
                if !base.is_empty() {
                    Some(MongoInferredRef {
                        target_collection: format!("{base}s"),
                        confidence: "inferred, unverified".to_string(),
                    })
                } else {
                    None
                }
            } else {
                None
            };

            MongoInferredField {
                path,
                types,
                presence_percentage,
                required: sampled > 0 && f.seen_docs == sampled,
                array_element_types,
                inferred_reference,
            }
        })
        .collect();

    Ok(MongoCollectionSchema {
        database,
        collection,
        sampled,
        total_estimate,
        truncated,
        max_depth: MAX_DEPTH,
        max_fields: MAX_FIELDS,
        fields,
        warnings: Vec::new(),
        duration_ms: started.elapsed().as_millis() as u64,
    })
}
