# nKeys

Cross-platform keystroke visualizer overlay for software tutorials (Photoshop first). Shows shortcut keycaps for Windows, macOS and Linux side by side, with the action name underneath.

Status: **phase 5 (badges)** — live shortcuts with polished cards; labels use the Photoshop pack until app detection lands in phase 6. See [docs/PLAN.md](docs/PLAN.md) for the full plan and [CLAUDE.md](CLAUDE.md) for working rules.

![Demo: Ctrl+J and Ctrl+T stacked above "] ×3 Increase Brush Size"](docs/screenshots/03-brush-size-repeat.png)

![Demo: VS Code Format Document with different keys on Windows, macOS and Linux](docs/screenshots/08-vscode-format-document.png)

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
| `npm run dev` | Start nKeys with the keyboard hook (Photoshop labels for now) |
| `npm run demo` | Overlay replays sample Photoshop shortcuts (no keyboard hook needed) |
| `npm run screenshots` | Run the demo once and save a PNG per scene to `docs/screenshots/` |
| `npm test` | Unit tests (Vitest) for all packages |
| `npm run typecheck` | TypeScript checks for every workspace |
| `npm run lint` | ESLint, including the "pure package" import rules |
| `npm run build` | Compile main, preload and renderer into `packages/desktop/out` |

## Options (until the settings window in phase 9)

Pass after `--`, e.g. `npm run dev -w @nkeys/desktop -- -- --columns=win,mac,linux --show-app`.

| Flag | Effect |
| --- | --- |
| `--columns=win,mac,linux` | Platform columns to show (default `win,mac`). Linux hides itself when it matches Windows. |
| `--show-app` | Show the app name on each card |
| `--pack=<app id>` / `--pack=none` | Label shortcuts with another bundled pack, or show keycaps only |

## Permissions and limits

- **macOS:** allow nKeys (or, when running from source, your terminal app) under System Settings › Privacy & Security › **Accessibility**, and on some versions **Input Monitoring**. nKeys asks and starts as soon as access is granted.
- **Windows:** if the app you record runs as administrator, run nKeys as administrator too, or it can't see those keys.
- **Linux:** X11 sessions only. On Wayland, nKeys shows a notice and can only see XWayland apps.
- Keystrokes are never logged, saved or sent anywhere.

## Layout

| Package | Purpose |
| --- | --- |
| `packages/core` | Pure key logic: keymap, tracker, classifier, translation |
| `packages/catalog` | Shortcut pack schema, validation, layer merging and bundled packs (`packs/*.json`) |
| `packages/importers` | Parsers for apps' own shortcut files |
| `packages/desktop` | Electron app (electron-vite) |

`core`, `catalog` and `importers` must not import Electron, native modules or Node I/O; ESLint enforces this.
