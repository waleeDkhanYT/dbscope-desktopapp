# dbscope Desktop

**Read-only database schema inspector for PostgreSQL (Neon, Supabase & self-hosted) and MongoDB — built with Tauri v2, Rust, React, TypeScript, and Tailwind CSS v4.**

`dbscope` Desktop lets developers inspect database catalogs, table structures, constraints, indexes, foreign-key relationships, RLS policies, interactive ERD graphs, and inferred MongoDB document schemas from a native desktop application—without storing target connection strings or target database contents.

---

## Download (Windows)

- **Standalone Windows Executable (`.exe`):**  
  👉 **[Download `dbscope-desktopapp.exe`](./releases/dbscope-desktopapp.exe)** (`x86_64`, Windows 10/11 with WebView2)

> **Runtime Configuration Note:** The desktop app connects to your `dbscope` Neon PostgreSQL app database for authentication, 2FA, audit logs, and admin controls. Place a `.env.local` file (see [`.env.example`](./.env.example)) in the same folder as `dbscope-desktopapp.exe` (or in a parent directory when running from the repository) before launching.

---

## Key Features

- **Native Rust Introspection Engine**
  - **PostgreSQL (`tokio-postgres` + `rustls` / `aws-lc-rs`):** Enforces read-only transactions (`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`) and statement timeouts, inspecting schemas, tables, views, materialized views, partitioned tables, columns, `PK`/`FK`/`UNIQUE`/`CHECK` constraints, indexes, triggers, RLS policies, enums, domains, extensions, and sequences.
  - **MongoDB (`mongodb` + `bson`):** Inspects databases, collections, validators, indexes, estimated document counts, and on-demand `$sample` field type/presence inference.
- **Zero-Persistence Target URIs** — Target connection strings live strictly in memory (`useRef`), are never written to disk or the app database, and auto-clear on idle (`15 min`) or hidden window (`5 min`).
- **Interactive ERD & Developer Exports** — Automatic topological ERD graph (`@xyflow/react`), command palette (`Ctrl+K` / `⌘K` / `/`), synthetic sample row previews, and native Save File exports for **SQL DDL**, **Drizzle (`pg-core`)**, **Prisma**, **TypeScript**, **Mongoose**, **Markdown + ERD**, and **JSON**.
- **Full Auth, TOTP 2FA & Admin Console** — Shared `scrypt` password auth and `XChaCha20Poly1305`-encrypted TOTP 2FA with your `dbscope` app database, plus `/admin` (Overview, Users, Usage telemetry, Audit log, Controls, Own security).
- **Offline-Ready UI** — Bundled `Inter` and `JetBrains Mono` fonts (`@fontsource`), light/dark/system theme persistence, startup/sign-out splash screen, and loading skeletons.

---

## Tech Stack

- **Desktop Shell & Backend:** Tauri v2, Rust (`tokio-postgres`, `tokio-postgres-rustls`, `rustls`, `mongodb`, `bson`, `scrypt`, `chacha20poly1305`)
- **Frontend:** React 19, TypeScript, Vite 7, React Router (`HashRouter`), TanStack Query
- **Styling & UI:** Tailwind CSS v4, `@base-ui/react`, Lucide Icons, `@xyflow/react`, `cmdk`, `sonner`, `qrcode.react`

---

## Getting Started (Development)

### 1. Prerequisites
- **Node.js** 20+ and **npm**
- **Rust** toolchain (`rustc` / `cargo`)
- **Windows:** WebView2 Runtime (pre-installed on Windows 10/11) and MSVC Build Tools

### 2. Install & Configure
```bash
npm install
cp .env.example .env.local
```
Edit `.env.local` with your `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `AUDIT_HASH_PEPPER`.

### 3. Run in Development
```bash
npm run tauri dev
```

### 4. Build Production Executable
```bash
npm run typecheck
npm run build
npm run tauri build -- --no-bundle
```
The compiled executable is output to `src-tauri/target/release/dbscope-desktopapp.exe`.

---

## Project Documentation

- [docs/REFERENCE_ANALYSIS.md](docs/REFERENCE_ANALYSIS.md) — Design system, layout, and component analysis
- [docs/PAGE_INVENTORY.md](docs/PAGE_INVENTORY.md) — Complete route and feature inventory
- [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) — Implementation status and verification notes
- [SECURITY.md](SECURITY.md) — Security architecture and vulnerability reporting
- [CONTRIBUTING.md](CONTRIBUTING.md) — Contribution and verification guidelines
- [LICENSE](LICENSE) — MIT License
