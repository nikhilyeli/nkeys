# nKeys

Cross-platform keystroke visualizer overlay (Electron + `uiohook-napi`) for software tutorials, starting with Photoshop. Shows shortcut keycaps for Windows / macOS / Linux side by side with the action name, using per-app shortcut packs updated from bundled data, an online catalog, and the app's own shortcut files.

Full spec: @docs/PLAN.md
Settled decisions and findings: docs/decisions.md
Original brief (history only, do not edit): docs/Photoshop Keystroke Visualizer Build Plan.md

## Status
- Phases 0–2 done (branches phase-0/scaffold, phase-1/core, phase-2/catalog). Phase 3 (overlay window + demo mode) done on phase-3/overlay; manual checks passed on Windows (2026-11-30). Phase 4 (keyboard hook + permissions) done on phase-4/hook; manual checks passed on Windows (2026-11-30). Phase 5 (badges) done on phase-5/badges; demo check passed on Windows (2026-11-30). Phase 6 (active app + packs, minimal tray) done on phase-6/active-app; manual checks passed on Windows (2026-11-30). Phase 7 (importers) done on phase-7/importers except the Photoshop Summarize importer: there is no Photoshop on the main dev machine, so it waits for a real export (`packages/importers/tests/fixtures/photoshop/summary.htm`) from a machine that has it. VS Code import manual check not yet confirmed by the user. Phase 7a (themes, one row when keys match, every-key mode, tray toggles, saved settings) done on phase-7a/themes; manual checks passed on Windows (2026-11-30). Phase 7b (Shortcut Manager, in-app library, user shortcut folder) done on phase-7b/manager; manual checks passed on Windows (2026-11-30). Phase 7c (appearance) done and merged into main. Phase 8 (catalog builder, in-app updater, website generator, publish workflow) merged into main and published: catalog 2026.11.30.1 is on the public `catalog` release and the app installed it end to end (2026-11-30). Publishing runs only when packs or catalog code change (or by hand). Website live at https://nikhilyeli.github.io/nkeys/ (Pages source: GitHub Actions; repo variable PAGES_ENABLED=true; redeploys when packs change or by running the publish workflow). Phase 9 (pause via tray and Ctrl+Alt+Shift+F12, restart keyboard hook) done and merged into main; manual checks passed on Windows (2026-11-30). Phase 9b (modifier + mouse cards: Alt+Drag, Mod+Click, Alt+Scroll…) and 9c (waiting card for held modifiers, Sticky Keys from the OS setting, no ×N for drag/scroll, double-click) done on phase-9b/mouse and merged into main; manual checks passed on Windows (2026-11-30). Phase 9d (mouse ring at the pointer in its own window, mouse widget beside the cards, Appearance › Mouse) built on phase-9d/pointer; manual check waiting on the user. Next: 9e (everywhere), then 10 (packaging: installers, app icons from assets/logo.svg).
- Findings that changed the plan are in docs/decisions.md (TypeScript 6.0.3 pin, Electron lazy download, phase 1 interpretations of D2/D7, phase 2 pack-format choices, phase 3 overlay size and early badge rendering, phase 4 hook and permission handling, phase 5 overlay config and card rendering, phase 6 app detection and tray, phase 7 importers and keysOnly, phase 7a themes/display/settings, phase 7b manager/user folder/preload bundling, phase 7c appearance, phase 8 catalog/updater/site).

## Rules
- Build one phase from docs/PLAN.md §8 at a time. Stop after its acceptance check and commit.
- `packages/core`, `packages/catalog`, `packages/importers` are pure TypeScript: no Electron, no native modules, no fs/network in core. Tests first.
- Never log, store or transmit keystrokes or typed text. The only network call is the catalog download (§6.4), which must be toggleable.
- Importers parse data only; never execute files they read (e.g. Blender `.py`).
- Renderer: contextIsolation and sandbox on, nodeIntegration off, strict CSP, `textContent` only.
- Pin exact dependency versions; commit `package-lock.json`.
- A decision marked "Change: …" overrides its default. Ask if a Change has no replacement.
- If the plan disagrees with a library's real behaviour or a file format seen on a real install, say so before working around it, and update the plan.
- For checks that need a person at a desktop, list the steps and wait. Never report them as passed.
- End each phase by committing and pushing so the work can continue on another machine.

## Commands (create in phase 0, keep current)
npm run dev | npm run demo | npm run screenshots | npm test | npm run typecheck | npm run lint | npm run build | npm run catalog:build | npm run site:build | npm run site:dev (site at localhost:4173; dev servers in .claude/launch.json)
