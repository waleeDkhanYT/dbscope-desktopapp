# Contributing to dbscope Desktop

Thank you for contributing to `dbscope` Desktop!

## Prerequisites

- **Node.js** 20+ & **npm**
- **Rust** (stable toolchain via `rustup`, 1.80+)
- **Windows:** Microsoft Edge WebView2 Runtime & Visual Studio C++ Build Tools (for Tauri v2)

## Local Setup

1. Clone the repository and install frontend dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure your app database and auth secrets:
   ```bash
   cp .env.example .env.local
   ```
3. Launch the desktop app in development mode:
   ```bash
   npm run tauri dev
   ```

## Verification Checks

Before opening a pull request, run:

```bash
# TypeScript check & Vite build
npm run typecheck
npm run build

# Rust checks & tests
cd src-tauri
cargo check
cargo test
```

## Coding Guidelines

- Keep all database credentials, secrets, and `DATABASE_URL` access strictly inside `src-tauri/src/`—never expose secrets to `src/`.
- Preserve existing design tokens in `src/index.css` and Base UI primitives in `src/components/ui/`.
- Ensure new pages and data tables include proper loading skeletons, empty states, and error states, and never introduce window-level horizontal overflow.
