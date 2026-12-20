# Security Policy

## Architecture & Threat Mitigations

`dbscope` Desktop is a Tauri v2 application with a Rust native backend and a React/TypeScript frontend.

1. **Ephemeral Target Credentials**
   - Target PostgreSQL and MongoDB connection URIs are held strictly in React memory (`useRef`), cleared immediately after PostgreSQL introspection, and auto-cleared on idle (`15 min`) or hidden window (`5 min`).
   - Target connection strings, raw hostnames, and schema contents are **never** written to disk, SQLite, logs, or the app database.

2. **Read-Only Target Introspection**
   - **PostgreSQL (`tokio-postgres` + `rustls` / `aws-lc-rs`):** Enforces `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY` and `statement_timeout = '10000'`, and queries only catalog metadata (`pg_namespace`, `pg_class`, `pg_attribute`, `pg_constraint`, `pg_index`, `pg_trigger`, `pg_policy`, `pg_type`, `pg_extension`, `pg_sequence`).
   - **MongoDB (`mongodb` Rust driver):** Reads collection metadata, indexes, validators, and bounded `$sample` aggregations (`maxTimeMS: 10000`), returning only inferred field types and presence percentages—never raw document values.

3. **Authentication & Secrets**
   - Passwords are verified using `scrypt` (`N=16384, r=16, p=1, dkLen=64`) compatible with Better Auth (`@better-auth/utils/password`).
   - TOTP 2FA secrets and backup codes are encrypted with `XChaCha20Poly1305` (`SHA-256(BETTER_AUTH_SECRET)`).
   - Environment secrets (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `AUDIT_HASH_PEPPER`) are loaded exclusively by the Rust backend from `.env.local` and are never bundled into or exposed to the frontend.

---

## Reporting a Vulnerability

If you discover a security issue in `dbscope` Desktop:

1. **Do not** open a public issue with exploit details or credentials.
2. Report the issue privately to the repository maintainers with reproduction steps, affected component (Rust backend vs. React frontend), and potential impact.
3. Rotate any compromised `DATABASE_URL`, `BETTER_AUTH_SECRET`, or `AUDIT_HASH_PEPPER` credentials immediately.
