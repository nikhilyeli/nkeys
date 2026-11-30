# nKeys

Cross-platform keystroke visualizer overlay (Electron + `uiohook-napi`) for software tutorials, starting with Photoshop. Shows shortcut keycaps for Windows / macOS / Linux side by side with the action name, using per-app shortcut packs updated from bundled data, an online catalog, and the app's own shortcut files.

Full spec: @docs/PLAN.md
Settled decisions and findings: docs/decisions.md
Original brief (history only, do not edit): docs/Photoshop Keystroke Visualizer Build Plan.md

## Status
- Phases 0–2 done (branches phase-0/scaffold, phase-1/core, phase-2/catalog). Phase 3 (overlay window + demo mode) done on phase-3/overlay; manual checks passed on Windows (2026-11-30). Phase 4 (keyboard hook + permissions) done on phase-4/hook; manual checks passed on Windows (2026-11-30). Phase 5 (badges) done on phase-5/badges; demo check passed on Windows (2026-11-30). Phase 6 (active app + packs, minimal tray) done on phase-6/active-app; manual checks passed on Windows (2026-11-30). Phase 7 (importers) done on phase-7/importers except the Photoshop Summarize importer: there is no Photoshop on the main dev machine, so it waits for a real export (`packages/importers/tests/fixtures/photoshop/summary.htm`) from a machine that has it. VS Code import manual check not yet confirmed by the user. Phase 7a (themes, one row when keys match, every-key mode, tray toggles, saved settings) done on phase-7a/themes; manual checks passed on Windows (2026-11-30). Phase 7b (Shortcut Manager, in-app library, user shortcut folder) done on phase-7b/manager; manual checks passed on Windows (2026-11-30). IN PROGRESS phase 7c (appearance, user request, D25) on phase-7c/appearance: done = OverlayConfig fields + sanitize + appearanceStyle (src/shared/config.ts, tested). Left: (1) geometry: position presets, offsets, scale (window 900x280 * scale), displayId -> overlayWindow; (2) renderer: data-position (top = column-reverse, left/right alignment), --scale zoom, font vars, --custom-text overriding cap/action colours; (3) generalise Prefs.update to any overlay field + settings IPC (get/update with sanitizeConfig, displays list, sample cards); (4) Appearance tab in the Shortcuts window + tray Appearance item; (5) docs, screenshots, commit. THEN (user asked): fast-forward merge phase-7c into main and push, then start phase 8 (ask before creating the public nkeys-catalog repo / GitHub Pages). Decisions D13, D15, D22–D24 decided by the user; the rest of D1–D21 still open (defaults assumed; D16–D21 are proposals from tutorial-overlay research).
- Findings that changed the plan are in docs/decisions.md (TypeScript 6.0.3 pin, Electron lazy download, phase 1 interpretations of D2/D7, phase 2 pack-format choices, phase 3 overlay size and early badge rendering, phase 4 hook and permission handling, phase 5 overlay config and card rendering, phase 6 app detection and tray, phase 7 importers and keysOnly, phase 7a themes/display/settings, phase 7b manager/user folder/preload bundling).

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
npm run dev | npm run demo | npm run screenshots | npm test | npm run typecheck | npm run lint | npm run build
