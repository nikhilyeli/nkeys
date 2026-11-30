# Decisions log

Settled decisions and findings that change the plan. Newest first.

## 2026-11-30 — Phase 0 findings

- **TypeScript pinned to 6.0.3, not 7.x.** `typescript-eslint` 8.74.0 requires `typescript >=4.8.4 <6.1.0`. Revisit when typescript-eslint supports 7.
- **Electron binary downloads lazily.** Electron 45 has no install script; the binary is fetched the first time `require('electron')` runs. electron-vite 6.0.0 looks for the binary directly and fails with "Electron uninstall" if it is missing. `packages/desktop` runs `ensure-electron` before `dev` and `preview` to trigger the download.
- **Workspace packages ship TypeScript source** (`exports` → `src/index.ts`) and are bundled by electron-vite (`externalizeDeps.exclude`), so there is no per-package build step.
- D1–D14 in docs/PLAN.md §3 are still open; phase 0 assumed the defaults (notably D3 no UI framework, D14 npm workspaces).
