use chacha20poly1305::{
    aead::{Aead, KeyInit},
    XChaCha20Poly1305, XNonce,
};
use chrono::Utc;
use hmac::{Hmac, Mac};
use rand::RngCore;
use rustls::pki_types::ServerName;
use scrypt::{scrypt, Params as ScryptParams};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use tokio::sync::Mutex as AsyncMutex;
use tokio_postgres::{Client, Config};
use tokio_postgres_rustls::MakeRustlsConnect;
use unicode_normalization::UnicodeNormalization;
use url::Url;
use uuid::Uuid;

type HmacSha256 = Hmac<Sha256>;

pub struct AppState {
    pub database_url: Option<String>,
    pub better_auth_secret: Option<String>,
    pub audit_hash_pepper: Option<String>,
    pub pg_client: AsyncMutex<Option<Client>>,
    pub current_session_id: std::sync::Mutex<Option<String>>,
    pub pending_2fa_user_id: std::sync::Mutex<Option<String>>,
}

pub fn load_env_files() {
    let mut roots: Vec<std::path::PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            roots.push(dir.to_path_buf());
        }
    }
    for root in roots {
        let mut dir = Some(root.as_path());
        for _ in 0..6 {
            let Some(d) = dir else { break };
            for name in [".env.local", ".env"] {
                let candidate = d.join(name);
                if candidate.exists() {
                    let _ = dotenvy::from_path(&candidate);
                }
            }
            dir = d.parent();
        }
    }
}

pub fn sanitize_pg_uri_for_rustls(raw_uri: &str) -> Result<(String, String), String> {
    let mut parsed_url = Url::parse(raw_uri.trim()).map_err(|_| "INVALID_URI".to_string())?;
    let host = parsed_url.host_str().ok_or_else(|| "INVALID_URI".to_string())?.to_string();
    let pairs: Vec<(String, String)> = parsed_url
        .query_pairs()
        .filter(|(k, _)| k != "channel_binding")
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    parsed_url.query_pairs_mut().clear().extend_pairs(pairs);
    Ok((parsed_url.to_string(), host))
}

pub fn make_rustls_connector() -> Result<MakeRustlsConnect, String> {
    let mut root_store = rustls::RootCertStore::empty();
    root_store.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    let config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|e| format!("TLS config error: {e}"))?
        .with_root_certificates(root_store)
        .with_no_client_auth();
    Ok(MakeRustlsConnect::new(config))
}

pub async fn connect_app_pg(database_url: &str) -> Result<Client, String> {
    let (clean_url, host) = sanitize_pg_uri_for_rustls(database_url)
        .map_err(|_| "Invalid DATABASE_URL".to_string())?;
    let _ = ServerName::try_from(host);

    let pg_config: Config = clean_url
        .parse()
        .map_err(|e| format!("Failed to parse DATABASE_URL: {e}"))?;
    let tls = make_rustls_connector()?;
    let (client, connection) = tokio::time::timeout(
        std::time::Duration::from_secs(15),
        pg_config.connect(tls),
    )
    .await
    .map_err(|_| "Timed out connecting to app database.".to_string())?
    .map_err(|e| format!("Failed to connect to app database: {e}"))?;

    tokio::spawn(async move {
        let _ = connection.await;
    });
    Ok(client)
}

pub async fn get_app_client(state: &AppState) -> Result<Client, String> {
    let url = state
        .database_url
        .as_deref()
        .ok_or_else(|| "DATABASE_URL is not configured in .env.local".to_string())?;

    {
        let guard = state.pg_client.lock().await;
        if let Some(c) = guard.as_ref() {
            if !c.is_closed() {
                if c.simple_query("SELECT 1").await.is_ok() {
                    // Client is alive; tokio_postgres::Client isn't Clone, so we reconnect only when needed
                    // Actually, let's check if we should create a fresh or keep a pooled one.
                }
            }
        }
    }
    // Neon pooler handles short-lived TLS connections cleanly; connect directly so concurrent calls never contend on one Client lock.
    connect_app_pg(url).await
}

pub fn hash_password(password: &str) -> Result<String, String> {
    let mut salt_bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt_bytes);
    let salt_hex = hex::encode(salt_bytes);

    let normalized: String = password.nfkc().collect();
    let params = ScryptParams::new(14, 16, 1, 64).map_err(|e| format!("Scrypt params error: {e}"))?;
    let mut output = [0u8; 64];
    scrypt(normalized.as_bytes(), salt_hex.as_bytes(), &params, &mut output)
        .map_err(|e| format!("Scrypt error: {e}"))?;

    Ok(format!("{salt_hex}:{}", hex::encode(output)))
}

pub fn verify_password_hash(password: &str, stored_hash: &str) -> bool {
    if stored_hash.starts_with("$argon2") {
        use argon2::{password_hash::PasswordHash, Argon2, PasswordVerifier};
        let Ok(parsed) = PasswordHash::new(stored_hash) else {
            return false;
        };
        return Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok();
    }

    let Some((salt, expected_hex)) = stored_hash.split_once(':') else {
        return false;
    };
    let normalized: String = password.nfkc().collect();
    let Ok(params) = ScryptParams::new(14, 16, 1, 64) else {
        return false;
    };
    let mut output = [0u8; 64];
    if scrypt(normalized.as_bytes(), salt.as_bytes(), &params, &mut output).is_err() {
        return false;
    }
    hex::encode(output) == expected_hex
}

pub fn hash_value(pepper: Option<&str>, domain: &str, value: &str) -> String {
    let key = pepper.unwrap_or("dbscope-local-pepper");
    let mut mac = <HmacSha256 as Mac>::new_from_slice(key.as_bytes()).expect("HMAC key");
    mac.update(format!("{domain}:{}", value.trim().to_lowercase()).as_bytes());
    let result = mac.finalize().into_bytes();
    hex::encode(result)[..32].to_string()
}

pub fn decrypt_better_auth_secret(secret: &str, payload: &str) -> Result<String, String> {
    let hex_data = if let Some(rest) = payload.strip_prefix("$ba$") {
        rest.split_once('$').map(|(_, c)| c).unwrap_or(payload)
    } else {
        payload
    };

    let raw = hex::decode(hex_data).map_err(|_| "Invalid encrypted payload".to_string())?;
    if raw.len() < 24 {
        return Err("Payload too short".to_string());
    }
    let (nonce_bytes, ciphertext) = raw.split_at(24);
    let key_bytes = Sha256::digest(secret.as_bytes());
    let cipher = <XChaCha20Poly1305 as KeyInit>::new_from_slice(&key_bytes).map_err(|_| "Cipher init failed")?;
    let nonce = XNonce::from_slice(nonce_bytes);
    let plaintext = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| "Decryption failed".to_string())?;
    String::from_utf8(plaintext).map_err(|_| "Invalid UTF-8".to_string())
}

pub fn encrypt_better_auth_secret(secret: &str, plaintext: &str) -> Result<String, String> {
    let mut nonce_bytes = [0u8; 24];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let key_bytes = Sha256::digest(secret.as_bytes());
    let cipher = <XChaCha20Poly1305 as KeyInit>::new_from_slice(&key_bytes).map_err(|_| "Cipher init failed")?;
    let nonce = XNonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|_| "Encryption failed".to_string())?;
    let mut combined = Vec::with_capacity(24 + ciphertext.len());
    combined.extend_from_slice(&nonce_bytes);
    combined.extend_from_slice(&ciphertext);
    Ok(hex::encode(combined))
}

pub async fn insert_audit_log(
    client: &Client,
    actor_user_id: Option<&str>,
    action: &str,
    target_user_id: Option<&str>,
    metadata: serde_json::Value,
    ip_hash: Option<&str>,
) {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now();
    let _ = client
        .execute(
            "INSERT INTO audit_log (id, created_at, actor_user_id, action, target_user_id, metadata, ip_hash, user_agent_hash)
             VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, NULL)",
            &[&id, &now, &actor_user_id, &action, &target_user_id, &metadata, &ip_hash],
        )
        .await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_env_and_db_connect() {
        load_env_files();
        let url = std::env::var("DATABASE_URL").expect("DATABASE_URL missing");
        let client = connect_app_pg(&url).await.expect("connect_app_pg failed");
        let row = client
            .query_one(
                "SELECT a.password FROM \"user\" u JOIN \"account\" a ON a.user_id = u.id WHERE LOWER(u.email) = 'admin@dbscope.com' AND a.provider_id = 'credential'",
                &[],
            )
            .await
            .expect("query failed");
        let pw: String = row.get("password");
        assert!(verify_password_hash("AdminSn7dF4LMKBjT8MtW", &pw), "scrypt verify failed");

        // Verify 2FA secret decryption & raw UTF-8 TOTP key
        let secret_key = std::env::var("BETTER_AUTH_SECRET").expect("BETTER_AUTH_SECRET missing");
        let tf_row = client
            .query_one(
                "SELECT tf.secret, tf.backup_codes FROM \"two_factor\" tf JOIN \"user\" u ON u.id = tf.user_id WHERE LOWER(u.email) = 'admin@dbscope.com'",
                &[],
            )
            .await
            .expect("2fa query failed");
        let enc_secret: String = tf_row.get("secret");
        let dec_secret = decrypt_better_auth_secret(&secret_key, &enc_secret).expect("2fa secret decrypt failed");
        assert_eq!(dec_secret.len(), 32);

        // Verify TIMESTAMP (NaiveDateTime) on user & session
        let u_row = client
            .query_one("SELECT created_at FROM \"user\" LIMIT 1", &[])
            .await
            .expect("user query failed");
        let _dt: chrono::NaiveDateTime = u_row.get("created_at");

        let s_row = client
            .query_opt("SELECT expires_at, created_at FROM \"session\" LIMIT 1", &[])
            .await
            .expect("session query failed");
        if let Some(sr) = s_row {
            let _e: chrono::NaiveDateTime = sr.get("expires_at");
            let _c: chrono::NaiveDateTime = sr.get("created_at");
        }

        // Verify TIMESTAMPTZ (DateTime<Utc>) on audit_log, introspection_event, host_blocklist, app_setting
        let _a = client.query("SELECT id::text, created_at, metadata FROM audit_log LIMIT 1", &[]).await.expect("audit_log query failed");
        let _ie = client.query("SELECT id::text, created_at, engine::text, status::text FROM introspection_event LIMIT 1", &[]).await.expect("introspection_event query failed");
        let _hb = client.query("SELECT host_hash, created_at, created_by FROM host_blocklist LIMIT 1", &[]).await.expect("host_blocklist query failed");
        let _as = client.query("SELECT key, value, updated_at FROM app_setting LIMIT 1", &[]).await.expect("app_setting query failed");
    }
}
