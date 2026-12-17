# Reference Website Analysis — `dbscope`

**Reference Source (READ-ONLY):** `D:\Full Stack\dbscope`  
**Target Desktop App:** `D:\Desktop Applications\dbscope-desktopapp`  
**Analysis Date:** 2026-12-16

---

## 1. Product Overview & Architecture

`dbscope` is a read-only database schema inspector for **PostgreSQL** (including **Neon** and **Supabase** pooler/direct URIs) and **MongoDB** (Atlas SRV and standard `mongodb://` clusters).

Key architectural characteristics of the reference web application:
- **Framework:** Next.js `16.5.1` (App Router, `cacheComponents: true`, `partialPrefetching: true`), React `19.3.1`, TypeScript `5`.
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/postcss`, `tw-animate-css`, `shadcn/tailwind.css`), `@base-ui/react` (`shadcn` style `base-nova`), `lucide-react` icons, `sonner` toasts, `cmdk` command palette, `@xyflow/react` for interactive ERD graphs, `qrcode.react` for TOTP QR code generation.
- **State & Data Fetching:** `@tanstack/react-query` v5 (`gcTime: 0`, `retry: false` for ephemeral introspection requests), `react-hook-form` + `zod` v4.
- **Authentication & RBAC:** `better-auth` v1.7.30 with:
  - `emailAndPassword` (sign-up disabled; admin-provisioned accounts, min password 12 chars, max 128 chars).
  - Mandatory password change on first login (`mustChangePassword: true`).
  - Mandatory TOTP 2FA (`twoFactor` plugin with 10 backup codes; `user@dbscope.com` is an explicit exempt demo/test email in `src/features/auth/flow.ts`).
  - `admin` plugin with roles `user` and `super_admin`.
- **Database & Cache:**
  - PostgreSQL via `drizzle-orm` + `pg` / `@neondatabase/serverless` (`user`, `session`, `account`, `verification`, `two_factor`, `audit_log`, `introspection_event`, `host_blocklist`, `app_setting`).
  - Upstash Redis (`@upstash/redis`, `@upstash/ratelimit`) for secondary session storage, login lockout rate limiting, and per-route rate limiting.
- **Security & SSRF Protections:**
  - Ephemeral target DB URIs: held only in React `useRef` (cleared immediately after PG connect; kept in memory ref only for MongoDB on-demand `$sample` schema inference; auto-cleared after 15m idle or 5m hidden tab).
  - Server-side SSRF host policy (`src/server/security/ssrf/host-policy.ts`): DNS resolution + public IP validation (`ipaddr.js`), suffix allowlists (`ALLOWED_PG_HOST_SUFFIXES`, `ALLOWED_MONGO_HOST_SUFFIXES`), port allowlists (`ALLOWED_PG_PORTS`, `ALLOWED_MONGO_PORTS`), hashed host blocklist (`host_blocklist`), and global kill switch (`app_setting`).
  - Read-only enforcement: PG uses `options: "-c default_transaction_read_only=on"` (except port 6543 transaction pooler) + strict statement/query timeouts; MongoDB uses `readPreference`, `retryWrites: false`, and `$sample` aggregation with `maxTimeMS`.

---

## 2. Layout & Navigation Structure

### Global Root (`src/app/layout.tsx`)
- Loads Google Fonts `Inter` (`--font-sans-ui`, weights 400/500/600/700) and `JetBrains Mono` (`--font-mono-ui`, weights 400/500/600).
- Applies theme class (`light` / `dark` / system via `dbscope_theme` cookie).

### `AppShell` (`src/components/layout/app-shell.tsx`)
- **Sticky Top Header (`h-14` / `56px`):**
  - Left: Optional `MobileSidebarTrigger` (on `< md` viewports when `sidebar` prop is provided) + clickable `BrandLogo` (`size="md"`, links to `/`).
  - Right: `userMenu` (`UserAvatarMenu` when authenticated) or `ThemeToggle` (Light / Dark / Auto segmented toggle when unauthenticated).
- **Body:**
  - Optional left `<aside>` sidebar (`w-64`, `hidden md:block`, sticky `top-14`, `h-[calc(100vh-3.5rem)]`, `overflow-y-auto`, `border-r border-border bg-surface`).
  - `<main>` (`min-w-0 flex-1`, default padding `p-5 md:p-8`, overridden to `p-0 md:p-0` on `(app)` and `(auth)` routes).

### Route Groups & Redirect Flow
1. `/` (`src/app/page.tsx`): Redirects to `/inspector` if session cookie exists, else `/login`.
2. `(auth)` group:
   - `/login`: Split 2-column landing + sign-in card. Authenticated users redirect via `resolveAuthFlowStep`.
   - `/two-factor`: TOTP 6-digit or backup code verification card.
   - `/setup-security`: 2-step onboarding (Step 1: change initial password; Step 2: enroll TOTP 2FA + save 10 backup codes).
3. `(app)` group (requires `requireReadyUser()`):
   - `/inspector`: Main PostgreSQL & MongoDB schema inspection workspace.
4. `/read-only-setup`: Public/accessible reference guide with copyable least-privilege SQL & `mongosh` snippets + Supabase pooler & MongoDB Atlas instructions.
5. `(admin)` group (requires `requireReadySuperAdmin()`, uses `AdminSidebarNav` in `AppShell` sidebar):
   - `/admin`: Operational overview (4 KPI cards + Recent audit events + Recent introspection runs).
   - `/admin/users`: User CRUD, search/status filter, suspend/unsuspend, edit name/quota, reset password, reset 2FA, revoke sessions, delete user.
   - `/admin/usage`: 14-day metadata-only telemetry (4 KPI cards, SVG daily bar chart, per-user table, error breakdown table, recent events table).
   - `/admin/audit`: Append-only audit log with search, category/engine/status/date-range filters, and 3 summary KPI cards.
   - `/admin/controls`: Global kill switch toggle, default daily quota setting, hashed host blocklist management, and read-only env allowlist display.
   - `/admin/security`: Super-admin own password change, 2FA status display, and active session list with per-session revoke.

---

## 3. Design System (`src/app/globals.css`)

### Color Tokens
| Token | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| `--background` | `#f8fafc` | `#090d16` | Page canvas |
| `--surface` / `--card` / `--popover` | `#ffffff` | `#111827` | Cards, header, sidebars, dialogs |
| `--border` | `#e2e8f0` | `#1e293b` | Hairline borders |
| `--input` | `#cbd5e1` | `#334155` | Input borders |
| `--ink` / `--foreground` | `#0f172a` | `#f1f5f9` | Primary text |
| `--muted` | `#f1f5f9` | `#1e293b` | Subtle backgrounds, pills |
| `--muted-foreground` | `#64748b` | `#94a3b8` | Secondary text, labels |
| `--accent` / `--primary` / `--ring` | `#0f766e` | `#2dd4bf` | Brand teal accent & focus ring |
| `--accent-foreground` / `--primary-foreground` | `#ffffff` | `#042f2e` | Text on accent |
| `--danger` / `--destructive` | `#dc2626` | `#f87171` | Errors, destructive actions |
| `--warning` | `#d97706` | `#fbbf24` | Warnings |

### Typography & Radii
- **Sans:** `Inter`, `ui-sans-serif`, `system-ui`, `-apple-system`, `sans-serif` (`16px` base, `line-height: 1.5`).
- **Mono:** `JetBrains Mono`, `ui-monospace`, `SFMono-Regular`, `Menlo`, `monospace`.
- **Radii:** `--radius-sm: 6px`, `--radius-md: 8px`, `--radius-lg: 10px`, `--radius-xl: 12px`, `--radius: 10px` (cards also use `rounded-2xl` / `16px`).
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` disables animations/transitions.

---

## 4. Reusable Components

### Layout Components (`src/components/layout/`)
- `AppShell`: Top bar + optional collapsible mobile/desktop sidebar + main content area.
- `BrandLogo` / `BrandLogoMark`: Custom SVG cylinder + scope lens mark (`#0f766e` → `#0d9488` gradient) + `dbscope` monospace wordmark.
- `UserAvatarMenu`: Initials avatar dropdown with user info, role badge, navigation links (`/inspector`, `/admin`), 3-way theme switcher (Light/Dark/Auto), and Sign out.
- `ThemeToggle`: Standalone 3-way theme switcher for unauthenticated pages.
- `PageHeader`: Page title, description, and right-aligned `actions` slot.
- `DataTable`: Generic typed table with empty state (`EmptyState`), alignment, and row click/key handling.
- `CodeBlock`: Syntax-labeled code viewer with one-click copy button.
- `EngineBadge` & Icons (`PostgresIcon`, `MongoIcon`, `SupabaseIcon`, `NeonIcon`): Color-coded provider badges.
- `TypeBadge`: Categorized monospace pill (`identifier`, `binary`, `other`, etc.).
- `EmptyState` & `ErrorState`: Standardized empty and error cards.
- `MobileSidebarTrigger`: Sheet drawer trigger for `< md` screens.

### UI Primitives (`src/components/ui/`)
`alert`, `badge`, `button`, `checkbox`, `command`, `dialog`, `dropdown-menu`, `input`, `input-group`, `label`, `password-input` (with show/hide toggle), `select`, `separator`, `sheet`, `skeleton`, `sonner`, `table`, `tabs`, `textarea`, `tooltip`.

---

## 5. Assets Inventory
- `src/app/icon.svg`: `32x32` SVG app icon (teal rounded square with database cylinder & scope lens).
- `public/*.svg`: Default Next.js starter SVGs (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`) — unused by app UI; only `icon.svg` and inline SVG components (`BrandLogoMark`, `EngineBadge` icons, `lucide-react`) are used.
- Fonts: `Inter` and `JetBrains Mono` (loaded via `next/font/google` in web; in desktop should be bundled locally or via `@fontsource/inter` & `@fontsource/jetbrains-mono` for offline reliability).
