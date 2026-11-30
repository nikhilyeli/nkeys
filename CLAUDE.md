# nKeys

Cross-platform keystroke visualizer overlay (Electron + `uiohook-napi`) for software tutorials, starting with Photoshop. Shows shortcut keycaps for Windows / macOS / Linux side by side with the action name, using per-app shortcut packs updated from bundled data, an online catalog, and the app's own shortcut files.

Full spec: @docs/PLAN.md
Settled decisions and findings: docs/decisions.md
Original brief (history only, do not edit): docs/Photoshop Keystroke Visualizer Build Plan.md

## Status
- Phase 0 (scaffold) done on phase-0/scaffold. Phase 1 (core) done on phase-1/core. Phase 2 (catalog) done on phase-2/catalog: pack schema (zod), layer merging, PackStore, bundled Photoshop pack + draft Illustrator/VS Code/Blender/Figma packs. Next: review decisions D1–D14 in docs/PLAN.md §3, then phase 3 (overlay window).
- Findings that changed the plan are in docs/decisions.md (TypeScript 6.0.3 pin, Electron lazy download, phase 1 interpretations of D2/D7, phase 2 pack-format choices).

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
npm run dev | npm test | npm run typecheck | npm run lint | npm run build
