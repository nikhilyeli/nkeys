# Decisions log

Settled decisions and findings that change the plan. Newest first.

## 2026-11-30 — Phase 1 (core) interpretations

Choices made where the plan left room. Change any of them by editing this file and the matching test.

- **Typing burst (D2):** a single key is suppressed when 2 or more *typing* presses (printable key, no modifier except Shift, not auto-repeat) happened in the previous 1 s. Shortcuts don't count as typing. "B then ]" still shows.
- **No-twin modifiers (D7):** if a combo uses a modifier the platform lacks (MacCtrl on Windows/Linux, Super on macOS), that whole column shows "–", not just the one key.
- **Windows/Linux order:** ⊞/Super first, then Ctrl, Alt, Shift (matches Windows docs: "⊞ + Shift + S"). macOS: ⌃ ⌥ ⇧ ⌘.
- **Auto-repeat vs missed keyup:** a keydown counts as auto-repeat only if the same key went down less than 1 s earlier and hasn't been released, so a lost keyup can't turn every later press into a repeat.
- **Neutral notation is strict:** in neutral `keys`, `Ctrl`/`Cmd`/`Win`/`Option` are rejected; use `Mod`, `MacCtrl`, `Super`, `Alt`. Per-platform keys use that platform's own names.
- **Hold default:** with no matching binding, plain Space holds (Hand tool). A pack binding decides otherwise via `hold`.
- **Card limit lives in core too:** the engine keeps at most 3 cards and drops the oldest, so "same combo again" never revives an evicted card. The renderer applies the same cap.
- **Known gaps for later phases:** macOS Option+letter (accented characters) shows as Alt+key, per the spec; Linux AltGr isn't detected (US layout only, D5); the keycode table must be compared against `UiohookKey` in phase 4.

## 2026-11-30 — Phase 0 findings

- **TypeScript pinned to 6.0.3, not 7.x.** `typescript-eslint` 8.74.0 requires `typescript >=4.8.4 <6.1.0`. Revisit when typescript-eslint supports 7.
- **Electron binary downloads lazily.** Electron 45 has no install script; the binary is fetched the first time `require('electron')` runs. electron-vite 6.0.0 looks for the binary directly and fails with "Electron uninstall" if it is missing. `packages/desktop` runs `ensure-electron` before `dev` and `preview` to trigger the download.
- **Workspace packages ship TypeScript source** (`exports` → `src/index.ts`) and are bundled by electron-vite (`externalizeDeps.exclude`), so there is no per-package build step.
- D1–D14 in docs/PLAN.md §3 are still open; phase 0 assumed the defaults (notably D3 no UI framework, D14 npm workspaces).
