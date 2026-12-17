# Page & Feature Inventory — `dbscope`

**Reference Source (READ-ONLY):** `D:\Full Stack\dbscope`

---

## 1. Route & Page Inventory

| Route | Auth / Role | Layout | Primary Components & Purpose |
|---|---|---|---|
| `/` | Public (optimistic cookie check) | Root | Redirects to `/inspector` if session cookie present, else `/login`. |
| `/login` | Public (redirects if ready) | `AuthLayout` (`AppShell` w/ `ThemeToggle`) | 2-column split: left product/security overview (`EngineBadge`, 3 guarantee cards); right `LoginForm` (email + password, Zod validation, `250ms` min error timing, redirects to `/two-factor`, `/setup-security`, `/inspector`, or `/admin`). |
| `/two-factor` | Two-factor challenge cookie | `AuthLayout` | Centered card with `BrandLogo` + `TwoFactorForm` (TOTP 6-digit or single-use backup code toggle, "Back to sign in" button). |
| `/setup-security` | Authenticated (pending setup) | `AuthLayout` | Centered card with `BrandLogo` + `SetupSecurityFlow` (Step 1: change initial password; Step 2: enter password to generate TOTP QR + secret, verify 6-digit code, copy/download 10 backup codes & confirm saved). |
| `/inspector` | `user` or `super_admin` (ready) | `AuthenticatedAppShell` (`UserAvatarMenu`) | `InspectorWorkspace`: Disconnected state (engine toggle PG/Mongo, masked `PasswordInput` URI, Read-only setup link, feature cards) & Connected state (top status bar with host/db, duration, `ExportDialog`, `InspectorCommandPalette` `⌘K`/`/`, idle countdown `15:00`, Clear session; left `PgSidebarTree` / `MongoSidebarTree`; main `PgDetailView` / `MongoDetailView`). |
| `/read-only-setup` | Accessible without login | `AppShell` | `PageHeader` + security banner + 2-column `CodeBlock` cards for PostgreSQL (with Supabase pooler note) and MongoDB (with Atlas UI path). |
| `/admin` | `super_admin` (ready) | `AdminLayout` (`AdminSidebarNav`) | 4 KPI cards (Users, Introspections 14d, Auth security, System controls) + 2 recent activity `DataTable`s (Audit events, Introspection runs). |
| `/admin/users` | `super_admin` (ready) | `AdminLayout` | `UsersManager`: Search + status filter, Create User dialog (returns one-time temp password modal), Edit User dialog (name + daily quota), Quick Quota modal, Suspend/Unsuspend, Reset Password, Reset 2FA, Revoke Sessions, Delete User (email-confirmation modal). |
| `/admin/usage` | `super_admin` (ready) | `AdminLayout` | 4 KPI cards + SVG 14-day daily bar chart + Per-user runs table + Error breakdown table + Recent events table (hash prefix only). |
| `/admin/audit` | `super_admin` (ready) | `AdminLayout` | 3 KPI cards + `AuditFiltersBar` (search, category, engine, status, from/to dates) + `AuditLogTable`. |
| `/admin/controls` | `super_admin` (ready) | `AdminLayout` | `ControlsManager`: Global kill switch toggle, default daily quota form, hashed host blocklist add/remove table, environment allowlist display. |
| `/admin/security` | `super_admin` (ready) | `AdminLayout` | `OwnSecurityManager`: Change own password form, 2FA status card, active sessions `DataTable` with per-session revoke. |

---

## 2. Inspector Deep-Dive (Core Workspace)

### PostgreSQL (`src/features/inspector/postgres/`)
- **Sidebar (`PgSidebarTree`):**
  - Search filter input + "Show managed schemas" toggle (hides `auth`, `storage`, `realtime`, `supabase_*`, `extensions`, `vault`, etc. by default).
  - Overview & Interactive ERD navigation items.
  - Collapsible schema groups listing tables, views, materialized views, partitioned tables (with short kind badges `tbl`, `view`, `mat`, `part`), and enums.
- **Detail Views (`PgDetailView`):**
  - **Overview:** Summary KPIs (schemas, tables/views, total size, estimated rows, columns) + paginated table list (50/page) + enums list.
  - **ERD (`PgErdView`):** Interactive `@xyflow/react` node-edge graph with automatic layout (`computeErdLayout`), PK/FK badges on columns (up to 8 visible per node), click-to-navigate to table detail, edge/minimap controls, and schema filter checkboxes.
  - **Table Detail:** Tabbed view with:
    1. *Columns* (paginated 50/page, PK/FK/Nullable/Default badges, copy identifier button)
    2. *Constraints* (PK, FK, UNIQUE, CHECK)
    3. *Indexes* (name, uniqueness, method, definition)
    4. *Relations* (incoming & outgoing FK links, clickable)
    5. *Triggers & RLS Policies* (when present)
    6. *Sample Values* (synthetic/type-based preview rows, Table or JSON toggle)
    7. *SQL DDL* (`generateCreateTableDdl` in `CodeBlock`)

### MongoDB (`src/features/inspector/mongo/`)
- **Sidebar (`MongoSidebarTree`):**
  - Database selector `<select>` (switches database via `switchMongoDatabase`) + collection search filter + keyboard Up/Down navigation (`role="tree"`).
- **Detail Views (`MongoDetailView`):**
  - Collection header with estimated document count, storage size, validator indicator, and `$sample` size selector (`50`, `100`, `200`, `500`) + "Sample schema" / "Re-sample" button.
  - Tabbed view:
    1. *Inferred Fields* (nested dot-path indentation, type badges, presence %, inferred references, paginated 50/page)
    2. *Indexes* (key spec, unique/sparse/TTL flags)
    3. *Validation* (JSON schema validator rules if configured)

### Command Palette & Export
- **Command Palette (`InspectorCommandPalette`):** `⌘K` / `Ctrl+K` or `/` shortcut; searches PG tables, PG columns (first 40 per table), Mongo collections, and inferred Mongo fields.
- **Export (`ExportDialog`):**
  - **PostgreSQL formats:** SQL DDL, Drizzle (`pg-core`), Prisma schema, TypeScript, Markdown + ERD, JSON snapshot.
  - **MongoDB formats:** TypeScript, Mongoose schema, Markdown, JSON snapshot.
  - Preview capped at `100,000` chars with copy-to-clipboard and file download (`.sql`, `.ts`, `.prisma`, `.md`, `.json`).
