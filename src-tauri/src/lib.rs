mod admin;
mod auth;
mod db;
mod inspector_mongo;
mod inspector_pg;

use db::{load_env_files, AppState};
use std::sync::Mutex;
use tauri::Manager;
use tokio::sync::Mutex as AsyncMutex;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    load_env_files();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            app.manage(AppState {
                database_url: std::env::var("DATABASE_URL").ok(),
                better_auth_secret: std::env::var("BETTER_AUTH_SECRET").ok(),
                audit_hash_pepper: std::env::var("AUDIT_HASH_PEPPER").ok(),
                pg_client: AsyncMutex::new(None),
                current_session_id: Mutex::new(None),
                pending_2fa_user_id: Mutex::new(None),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            auth::auth_get_session,
            auth::auth_sign_in,
            auth::auth_verify_two_factor,
            auth::auth_sign_out,
            auth::auth_change_password,
            auth::auth_enable_two_factor,
            auth::auth_confirm_two_factor,
            auth::auth_disable_two_factor,
            admin::admin_list_users,
            admin::admin_create_user,
            admin::admin_user_action,
            admin::admin_list_audit_logs,
            admin::admin_get_usage_summary,
            admin::admin_get_controls,
            admin::admin_update_controls,
            admin::admin_list_own_sessions,
            admin::admin_revoke_session,
            admin::audit_report_activity,
            inspector_pg::inspect_postgres,
            inspector_mongo::inspect_mongo_overview,
            inspector_mongo::inspect_mongo_collection_schema,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
