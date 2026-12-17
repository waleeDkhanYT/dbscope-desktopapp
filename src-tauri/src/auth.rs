use crate::db::{
    decrypt_better_auth_secret, encrypt_better_auth_secret, get_app_client, hash_password,
    hash_value, insert_audit_log, verify_password_hash, AppState,
};
use chrono::{Duration, Utc};
use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, Mac};
use rand::Rng;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use tauri::State;
use tokio_postgres::Client;
use uuid::Uuid;

type HmacSha1 = Hmac<Sha1>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthUser {
    pub id: String,
    pub name: String,
    pub email: String,
    pub role: String,
    pub banned: bool,
    pub must_change_password: bool,
    pub two_factor_enabled: bool,
    pub daily_introspection_limit: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthSessionResponse {
    pub session_id: String,
    pub user: AuthUser,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignInResponse {
    pub two_factor_redirect: bool,
    pub user: Option<AuthUser>,
    pub session_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnableTwoFactorResponse {
    #[serde(rename = "totpURI")]
    pub totp_uri: String,
    pub backup_codes: Vec<String>,
}

fn generate_totp_code(secret_str: &str, counter: u64) -> Option<String> {
    let mut mac = HmacSha1::new_from_slice(secret_str.as_bytes()).ok()?;
    mac.update(&counter.to_be_bytes());
    let result = mac.finalize().into_bytes();
    let offset = (result[19] & 0x0f) as usize;
    let code = ((u32::from(result[offset]) & 0x7f) << 24)
        | (u32::from(result[offset + 1]) << 16)
        | (u32::from(result[offset + 2]) << 8)
        | u32::from(result[offset + 3]);
    Some(format!("{:06}", code % 1_000_000))
}

fn generate_totp_secret() -> String {
    let mut rng = rand::thread_rng();
    let chars: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    (0..32)
        .map(|_| chars[rng.gen_range(0..chars.len())] as char)
        .collect()
}

fn verify_totp_code(secret_base32: &str, code: &str) -> bool {
    let clean = code.trim();
    if clean.len() != 6 || !clean.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    let now_step = (Utc::now().timestamp() as u64) / 30;
    for delta in [-1i64, 0, 1] {
        let step = (now_step as i64 + delta).max(0) as u64;
        if let Some(expected) = generate_totp_code(secret_base32, step) {
            if expected == clean {
                return true;
            }
        }
    }
    false
}

fn generate_backup_codes() -> Vec<String> {
    let mut rng = rand::thread_rng();
    let charset: &[u8] = b"abcdefghijklmnopqrstuvwxyz0123456789";
    (0..10)
        .map(|_| {
            let left: String = (0..5)
                .map(|_| charset[rng.gen_range(0..charset.len())] as char)
                .collect();
            let right: String = (0..5)
                .map(|_| charset[rng.gen_range(0..charset.len())] as char)
                .collect();
            format!("{left}-{right}")
        })
        .collect()
}

pub async fn load_user_by_id(client: &Client, user_id: &str) -> Result<AuthUser, String> {
    let row = client
        .query_one(
            "SELECT id, name, email, COALESCE(role, 'user') AS role, COALESCE(banned, false) AS banned,
                    must_change_password, COALESCE(two_factor_enabled, false) AS two_factor_enabled,
                    daily_introspection_limit::bigint AS daily_introspection_limit
             FROM \"user\" WHERE id = $1",
            &[&user_id],
        )
        .await
        .map_err(|_| "User not found.".to_string())?;

    Ok(AuthUser {
        id: row.get("id"),
        name: row.get("name"),
        email: row.get("email"),
        role: row.get("role"),
        banned: row.get("banned"),
        must_change_password: row.get("must_change_password"),
        two_factor_enabled: row.get("two_factor_enabled"),
        daily_introspection_limit: row.get("daily_introspection_limit"),
    })
}

pub async fn require_session_user(state: &State<'_, AppState>) -> Result<(String, AuthUser, Client), String> {
    let session_id = state
        .current_session_id
        .lock()
        .map_err(|_| "Lock error".to_string())?
        .clone()
        .ok_or_else(|| "UNAUTHORIZED".to_string())?;

    let client = get_app_client(state).await?;
    let row = client
        .query_one(
            "SELECT user_id, expires_at FROM \"session\" WHERE id = $1",
            &[&session_id],
        )
        .await
        .map_err(|_| "UNAUTHORIZED".to_string())?;

    let user_id: String = row.get("user_id");
    let expires_at: chrono::NaiveDateTime = row.get("expires_at");
    if expires_at < Utc::now().naive_utc() {
        let _ = client.execute("DELETE FROM \"session\" WHERE id = $1", &[&session_id]).await;
        return Err("UNAUTHORIZED".to_string());
    }

    let user = load_user_by_id(&client, &user_id).await.map_err(|_| "UNAUTHORIZED".to_string())?;
    if user.banned {
        return Err("UNAUTHORIZED".to_string());
    }
    Ok((session_id, user, client))
}

#[tauri::command]
pub async fn auth_get_session(state: State<'_, AppState>) -> Result<Option<AuthSessionResponse>, String> {
    match require_session_user(&state).await {
        Ok((session_id, user, _)) => Ok(Some(AuthSessionResponse { session_id, user })),
        Err(_) => Ok(None),
    }
}

#[tauri::command]
pub async fn auth_sign_in(
    state: State<'_, AppState>,
    email: String,
    password: String,
) -> Result<SignInResponse, String> {
    let clean_email = email.trim().to_lowercase();
    let client = get_app_client(&state).await?;
    let pepper = state.audit_hash_pepper.as_deref();

    let row_opt = client
        .query_opt(
            "SELECT u.id, COALESCE(u.banned, false) AS banned, COALESCE(u.two_factor_enabled, false) AS two_factor_enabled,
                    a.password
             FROM \"user\" u
             JOIN \"account\" a ON a.user_id = u.id AND a.provider_id = 'credential'
             WHERE LOWER(u.email) = $1
             LIMIT 1",
            &[&clean_email],
        )
        .await
        .map_err(|e| format!("Database error: {e}"))?;

    let Some(row) = row_opt else {
        insert_audit_log(
            &client,
            None,
            "auth.login.failed",
            None,
            serde_json::json!({ "emailHashPrefix": &hash_value(pepper, "email", &clean_email)[..8], "device": "Desktop App" }),
            None,
        )
        .await;
        return Err("Invalid credentials".to_string());
    };

    let user_id: String = row.get("id");
    let banned: bool = row.get("banned");
    let two_factor_enabled: bool = row.get("two_factor_enabled");
    let password_hash: Option<String> = row.get("password");

    let valid = !banned
        && password_hash
            .as_deref()
            .map(|h| verify_password_hash(&password, h))
            .unwrap_or(false);

    if !valid {
        insert_audit_log(
            &client,
            None,
            "auth.login.failed",
            Some(&user_id),
            serde_json::json!({ "emailHashPrefix": &hash_value(pepper, "email", &clean_email)[..8], "device": "Desktop App" }),
            None,
        )
        .await;
        return Err("Invalid credentials".to_string());
    }

    if two_factor_enabled {
        *state.pending_2fa_user_id.lock().map_err(|_| "Lock error")? = Some(user_id.clone());
        insert_audit_log(
            &client,
            Some(&user_id),
            "auth.login.success",
            Some(&user_id),
            serde_json::json!({ "twoFactorChallenge": true, "device": "Desktop App" }),
            None,
        )
        .await;
        return Ok(SignInResponse {
            two_factor_redirect: true,
            user: None,
            session_id: None,
        });
    }

    let session_id = Uuid::new_v4().to_string();
    let token = Uuid::new_v4().to_string();
    let now = Utc::now().naive_utc();
    let expires = now + Duration::days(7);

    client
        .execute(
            "INSERT INTO \"session\" (id, expires_at, token, created_at, updated_at, user_agent, user_id)
             VALUES ($1, $2, $3, $4, $4, 'dbscope-desktopapp', $5)",
            &[&session_id, &expires, &token, &now, &user_id],
        )
        .await
        .map_err(|e| format!("Failed to create session: {e}"))?;

    *state.current_session_id.lock().map_err(|_| "Lock error")? = Some(session_id.clone());
    *state.pending_2fa_user_id.lock().map_err(|_| "Lock error")? = None;

    let user = load_user_by_id(&client, &user_id).await?;
    insert_audit_log(
        &client,
        Some(&user.id),
        "auth.login.success",
        Some(&user.id),
        serde_json::json!({ "twoFactorChallenge": false, "device": "Desktop App" }),
        None,
    )
    .await;

    Ok(SignInResponse {
        two_factor_redirect: false,
        user: Some(user),
        session_id: Some(session_id),
    })
}

#[tauri::command]
pub async fn auth_verify_two_factor(
    state: State<'_, AppState>,
    code: String,
    method: String,
) -> Result<AuthSessionResponse, String> {
    let user_id = state
        .pending_2fa_user_id
        .lock()
        .map_err(|_| "Lock error")?
        .clone()
        .ok_or_else(|| "No pending two-factor verification.".to_string())?;

    let client = get_app_client(&state).await?;
    let auth_secret = state
        .better_auth_secret
        .as_deref()
        .ok_or_else(|| "BETTER_AUTH_SECRET not configured".to_string())?;

    let row = client
        .query_one(
            "SELECT secret, backup_codes FROM \"two_factor\" WHERE user_id = $1 LIMIT 1",
            &[&user_id],
        )
        .await
        .map_err(|_| "Invalid verification code.".to_string())?;

    let enc_secret: String = row.get("secret");
    let enc_backup: String = row.get("backup_codes");
    let user = load_user_by_id(&client, &user_id).await?;

    let valid = if method == "backup_code" {
        let dec = decrypt_better_auth_secret(auth_secret, &enc_backup).unwrap_or(enc_backup);
        let mut codes: Vec<String> = serde_json::from_str(&dec).unwrap_or_default();
        let clean = code.trim().to_lowercase();
        if let Some(pos) = codes.iter().position(|c| c.to_lowercase() == clean) {
            codes.remove(pos);
            let updated_json = serde_json::to_string(&codes).unwrap_or_else(|_| "[]".to_string());
            let re_enc = encrypt_better_auth_secret(auth_secret, &updated_json).unwrap_or(updated_json);
            let _ = client
                .execute(
                    "UPDATE \"two_factor\" SET backup_codes = $1 WHERE user_id = $2",
                    &[&re_enc, &user_id],
                )
                .await;
            true
        } else {
            false
        }
    } else {
        let totp_secret = decrypt_better_auth_secret(auth_secret, &enc_secret).unwrap_or(enc_secret);
        verify_totp_code(&totp_secret, &code)
    };

    if !valid {
        insert_audit_log(
            &client,
            Some(&user.id),
            "auth.two_factor.failed",
            Some(&user.id),
            serde_json::json!({ "method": method, "device": "Desktop App" }),
            None,
        )
        .await;
        return Err("Invalid verification code.".to_string());
    }

    let session_id = Uuid::new_v4().to_string();
    let token = Uuid::new_v4().to_string();
    let now = Utc::now().naive_utc();
    let expires = now + Duration::days(7);

    client
        .execute(
            "INSERT INTO \"session\" (id, expires_at, token, created_at, updated_at, user_agent, user_id)
             VALUES ($1, $2, $3, $4, $4, 'dbscope-desktopapp', $5)",
            &[&session_id, &expires, &token, &now, &user_id],
        )
        .await
        .map_err(|e| format!("Failed to create session: {e}"))?;

    *state.current_session_id.lock().map_err(|_| "Lock error")? = Some(session_id.clone());
    *state.pending_2fa_user_id.lock().map_err(|_| "Lock error")? = None;

    insert_audit_log(
        &client,
        Some(&user.id),
        "auth.two_factor.verified",
        Some(&user.id),
        serde_json::json!({ "method": method, "device": "Desktop App" }),
        None,
    )
    .await;

    Ok(AuthSessionResponse { session_id, user })
}

#[tauri::command]
pub async fn auth_sign_out(state: State<'_, AppState>) -> Result<(), String> {
    let session_id = state
        .current_session_id
        .lock()
        .map_err(|_| "Lock error")?
        .take();
    *state.pending_2fa_user_id.lock().map_err(|_| "Lock error")? = None;

    if let Some(sid) = session_id {
        if let Ok(client) = get_app_client(&state).await {
            let uid: Option<String> = client
                .query_opt("SELECT user_id FROM \"session\" WHERE id = $1", &[&sid])
                .await
                .ok()
                .flatten()
                .map(|r| r.get("user_id"));
            let _ = client.execute("DELETE FROM \"session\" WHERE id = $1", &[&sid]).await;
            if let Some(u) = uid {
                insert_audit_log(&client, Some(&u), "auth.logout", Some(&u), serde_json::json!({ "device": "Desktop App" }), None).await;
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn auth_change_password(
    state: State<'_, AppState>,
    current_password: String,
    new_password: String,
) -> Result<AuthUser, String> {
    let (session_id, user, client) = require_session_user(&state).await?;
    if new_password.len() < 12 || new_password.len() > 128 {
        return Err("Password must be between 12 and 128 characters.".to_string());
    }
    if new_password.trim().eq_ignore_ascii_case(user.email.trim()) {
        return Err("Password must not match your email address.".to_string());
    }
    if new_password == current_password {
        return Err("New password must differ from your current password.".to_string());
    }

    let row = client
        .query_one(
            "SELECT password FROM \"account\" WHERE user_id = $1 AND provider_id = 'credential' LIMIT 1",
            &[&user.id],
        )
        .await
        .map_err(|_| "Account not found".to_string())?;
    let current_hash: Option<String> = row.get("password");

    if !current_hash.as_deref().map(|h| verify_password_hash(&current_password, h)).unwrap_or(false) {
        return Err("Current password is incorrect.".to_string());
    }

    let new_hash = hash_password(&new_password)?;
    let now = Utc::now().naive_utc();
    client
        .execute(
            "UPDATE \"account\" SET password = $1, updated_at = $2 WHERE user_id = $3 AND provider_id = 'credential'",
            &[&new_hash, &now, &user.id],
        )
        .await
        .map_err(|e| format!("Failed to update password: {e}"))?;

    client
        .execute(
            "UPDATE \"user\" SET must_change_password = false, updated_at = $1 WHERE id = $2",
            &[&now, &user.id],
        )
        .await
        .map_err(|e| format!("Failed to update user: {e}"))?;

    let _ = client
        .execute(
            "DELETE FROM \"session\" WHERE user_id = $1 AND id != $2",
            &[&user.id, &session_id],
        )
        .await;

    insert_audit_log(
        &client,
        Some(&user.id),
        "auth.password.changed",
        Some(&user.id),
        serde_json::json!({ "mustChangeCleared": true, "sessionsRotated": true }),
        None,
    )
    .await;

    load_user_by_id(&client, &user.id).await
}

#[tauri::command]
pub async fn auth_enable_two_factor(
    state: State<'_, AppState>,
    password: String,
) -> Result<EnableTwoFactorResponse, String> {
    let (_sid, user, client) = require_session_user(&state).await?;
    let row = client
        .query_one(
            "SELECT password FROM \"account\" WHERE user_id = $1 AND provider_id = 'credential' LIMIT 1",
            &[&user.id],
        )
        .await
        .map_err(|_| "Account not found".to_string())?;
    let current_hash: Option<String> = row.get("password");

    if !current_hash.as_deref().map(|h| verify_password_hash(&password, h)).unwrap_or(false) {
        return Err("Incorrect password.".to_string());
    }

    let auth_secret = state
        .better_auth_secret
        .as_deref()
        .ok_or_else(|| "BETTER_AUTH_SECRET not configured".to_string())?;

    let secret = generate_totp_secret();
    let backup_codes = generate_backup_codes();
    let backup_json = serde_json::to_string(&backup_codes).unwrap_or_else(|_| "[]".to_string());

    let enc_secret = encrypt_better_auth_secret(auth_secret, &secret)?;
    let enc_backup = encrypt_better_auth_secret(auth_secret, &backup_json)?;
    let tf_id = Uuid::new_v4().to_string();

    let _ = client.execute("DELETE FROM \"two_factor\" WHERE user_id = $1", &[&user.id]).await;
    client
        .execute(
            "INSERT INTO \"two_factor\" (id, secret, backup_codes, user_id, verified, failed_verification_count)
             VALUES ($1, $2, $3, $4, false, 0)",
            &[&tf_id, &enc_secret, &enc_backup, &user.id],
        )
        .await
        .map_err(|e| format!("Failed to save TOTP secret: {e}"))?;

    let b32_secret = BASE32_NOPAD.encode(secret.as_bytes());
    let totp_uri = format!("otpauth://totp/dbscope:{}?secret={}&issuer=dbscope", user.email, b32_secret);
    Ok(EnableTwoFactorResponse { totp_uri, backup_codes })
}

#[tauri::command]
pub async fn auth_confirm_two_factor(
    state: State<'_, AppState>,
    code: String,
) -> Result<AuthUser, String> {
    let (_sid, user, client) = require_session_user(&state).await?;
    let auth_secret = state
        .better_auth_secret
        .as_deref()
        .ok_or_else(|| "BETTER_AUTH_SECRET not configured".to_string())?;

    let row = client
        .query_one(
            "SELECT secret FROM \"two_factor\" WHERE user_id = $1 LIMIT 1",
            &[&user.id],
        )
        .await
        .map_err(|_| "Two-factor enrollment not initialized.".to_string())?;

    let enc_secret: String = row.get("secret");
    let secret = decrypt_better_auth_secret(auth_secret, &enc_secret).unwrap_or(enc_secret);
    if !verify_totp_code(&secret, &code) {
        return Err("Invalid 6-digit authenticator code.".to_string());
    }

    let now = Utc::now().naive_utc();
    let _ = client
        .execute("UPDATE \"two_factor\" SET verified = true WHERE user_id = $1", &[&user.id])
        .await;
    client
        .execute("UPDATE \"user\" SET two_factor_enabled = true, updated_at = $1 WHERE id = $2", &[&now, &user.id])
        .await
        .map_err(|e| format!("Failed to enable 2FA: {e}"))?;

    insert_audit_log(&client, Some(&user.id), "auth.two_factor.enabled", Some(&user.id), serde_json::json!({ "device": "Desktop App" }), None).await;
    load_user_by_id(&client, &user.id).await
}

#[tauri::command]
pub async fn auth_disable_two_factor(state: State<'_, AppState>) -> Result<AuthUser, String> {
    let (_sid, user, client) = require_session_user(&state).await?;
    let now = Utc::now().naive_utc();
    let _ = client.execute("DELETE FROM \"two_factor\" WHERE user_id = $1", &[&user.id]).await;
    client
        .execute("UPDATE \"user\" SET two_factor_enabled = false, updated_at = $1 WHERE id = $2", &[&now, &user.id])
        .await
        .map_err(|e| format!("Failed to disable 2FA: {e}"))?;

    insert_audit_log(&client, Some(&user.id), "auth.two_factor.disabled", Some(&user.id), serde_json::json!({ "device": "Desktop App" }), None).await;
    load_user_by_id(&client, &user.id).await
}
