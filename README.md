# nKeys

Cross-platform keystroke visualizer overlay for software tutorials (Photoshop first). Shows shortcut keycaps for Windows, macOS and Linux side by side, with the action name underneath.

Status: **phase 3 (overlay window + demo mode)** — the overlay and demo work; the real keyboard hook arrives in phase 4. See [docs/PLAN.md](docs/PLAN.md) for the full plan and [CLAUDE.md](CLAUDE.md) for working rules.

![Demo: Ctrl+J and Ctrl+T stacked above "] ×3 Increase Brush Size"](docs/screenshots/03-brush-size-repeat.png)

More in [docs/screenshots](docs/screenshots). Quit the dev app with Ctrl+C in its terminal (tray menu comes in phase 9).

## Requirements

- Node.js 22.12 or later (`.nvmrc` pins 22.22.0)
- Git
- Windows: run natively, not in WSL

## Setup

```bash
npm ci
```

The Electron binary downloads on first `npm run dev` (about 100 MB), not during install.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Electron app with hot reload |
| `npm run demo` | Overlay replays sample Photoshop shortcuts (no keyboard hook needed) |
| `npm run screenshots` | Run the demo once and save a PNG per scene to `docs/screenshots/` |
| `npm test` | Unit tests (Vitest) for all packages |
| `npm run typecheck` | TypeScript checks for every workspace |
| `npm run lint` | ESLint, including the "pure package" import rules |
| `npm run build` | Compile main, preload and renderer into `packages/desktop/out` |

## Layout

| Package | Purpose |
| --- | --- |
| `packages/core` | Pure key logic: keymap, tracker, classifier, translation |
| `packages/catalog` | Shortcut pack schema, validation, layer merging and bundled packs (`packs/*.json`) |
| `packages/importers` | Parsers for apps' own shortcut files |
| `packages/desktop` | Electron app (electron-vite) |

`core`, `catalog` and `importers` must not import Electron, native modules or Node I/O; ESLint enforces this.
