<p align="center"><img src="assets/logo.svg" alt="nKeys logo: a keycap with a hand-drawn N" width="120" /></p>

# nKeys

Cross-platform keystroke visualizer overlay for software tutorials (Photoshop first). Shows shortcut keycaps for Windows, macOS and Linux side by side, with the action name underneath.

Status: **phase 8 (online catalog)** — shortcuts update from the published catalog; a searchable shortcut website is generated from the same packs. See [docs/PLAN.md](docs/PLAN.md) for the full plan and [CLAUDE.md](CLAUDE.md) for working rules.

![Dark theme: Ctrl+J and Ctrl+T stacked above "] ×3 Increase Brush Size", shown as one keycap row](docs/screenshots/dark/03-brush-size-repeat.png)

![Light theme: VS Code Format Document with different keys on Windows, macOS and Linux](docs/screenshots/light/08-vscode-format-document.png)

![Every-key mode: typed text in one card, then Enter](docs/screenshots/dark/11-every-key-enter.png)

On macOS (macOS column first) and Linux (Linux column first):

![macOS demo: ⌘J and ⌘T with their Windows equivalents](docs/screenshots/macos/03-brush-size-repeat.png)

![Linux demo: Format Document with Linux and macOS keys](docs/screenshots/linux/08-vscode-format-document.png)

More in [dark](docs/screenshots/dark), [light](docs/screenshots/light), [macOS](docs/screenshots/macos) and [Linux](docs/screenshots/linux). Quit from the tray icon, or with Ctrl+C in its terminal.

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
| `npm run dev` | Start nKeys with the keyboard hook; labels follow the focused app |
| `npm run demo` | Overlay replays sample Photoshop shortcuts (no keyboard hook needed) |
| `npm run catalog:build` | Validate all packs and build the catalog bundle in `dist/catalog` (index.json + packs, SHA-256 each) |
| `npm run site:build` | Build the searchable shortcut website in `dist/site/index.html` |
| `npm run screenshots` | Run the demo once per theme and save a PNG per scene to `docs/screenshots/dark` and `light` |
| `npm test` | Unit tests (Vitest) for all packages |
| `npm run typecheck` | TypeScript checks for every workspace |
| `npm run lint` | ESLint, including the "pure package" import rules |
| `npm run build` | Compile main, preload and renderer into `packages/desktop/out` |

## Options

The tray menu has **Show** (shortcuts only / every key press) and **Theme** (match system / light / dark, plus colours); choices are saved. These flags override the saved settings for one session:

Pass after `--`, e.g. `npm run dev -w @nkeys/desktop -- -- --columns=win,mac,linux --show-app`.

| Flag | Effect |
| --- | --- |
| `--columns=mac,win` | Platform columns, in order: the first is your primary platform (default `win,mac`). A Windows/Linux column that repeats the other is hidden. |
| `--show-app` | Show the app name on each card |
| `--theme=auto\|light\|dark` | Theme (default: match the system) |
| `--accent=blue\|violet\|green\|amber\|rose\|graphite` | Colour preset |
| `--all-keys` | Show every key press, not just shortcuts |
| `--mouse-ring=off\|clicks\|always` | Mouse ring at the pointer (default: while clicking) |
| `--mouse-widget` | Show the mouse beside the cards |
| `--diagnostics` | Log counts every 5 s (key events, cards sent, hook state, pack), never which keys; for troubleshooting |
| `--pack=<app id>` / `--pack=none` | Pin a pack, or show keycaps only (default: follow the focused app; also in the tray menu) |

## Modifier + mouse

Hold a modifier and click, drag or scroll: nKeys shows cards like **Alt + Drag**, **Ctrl/⌘ + Click** and **Alt + Scroll**, with the action when the app's pack knows it (e.g. Alt + Scroll → Zoom in Photoshop). Plain mouse use never shows. Drag and scroll cards never count up (×N) from movement; two quick clicks become one **Double-click** card.

![Alt + Drag in the demo](docs/screenshots/dark/12-alt-drag.png)

## Held modifiers and Sticky Keys

While you hold Ctrl, Alt, ⌘ or the Windows key, one faded **waiting** card shows what is held (e.g. **Ctrl + Alt + …**); it turns into the shortcut when you press a key or click, and disappears if you let go. Shift alone doesn't raise one, since that is ordinary typing, and neither does AltGr.

If Sticky Keys is on in the OS (Windows, macOS, GNOME), nKeys follows it: a tapped modifier waits and combines with the next key, tapping it twice locks it until tapped again.

![Waiting card while Ctrl + Alt + Shift are held](docs/screenshots/dark/14-waiting.png)

## Mouse ring and mouse widget

A ring around the pointer fills on the side of the button you press (left, right, or a dot for middle), ripples on a double-click, shows a chevron for scroll direction, **+** / **−** for zoom (Ctrl + wheel, which is also how Windows sends a trackpad pinch), and a stick pointing the way you drag. It shows in screen recordings and follows the pointer to other displays.

In Appearance › **Mouse**, set the ring to **Off**, **While clicking** (default) or **Always**, and turn on **Mouse beside the cards** for a small mouse next to the cards that mirrors the same things. Pointer positions are never stored.

| Drag | Scroll | Zoom / pinch |
| --- | --- | --- |
| ![Ring with a drag stick](docs/screenshots/dark/ring-drag.png) | ![Ring with a scroll chevron](docs/screenshots/dark/ring-scroll.png) | ![Ring showing zoom in](docs/screenshots/dark/ring-zoom.png) |

## Shortcut Manager

Tray › **Shortcuts…** opens a window listing every app's shortcuts with Windows, macOS and Linux keys side by side. Search by action, keys or app (Ctrl+F); click a shortcut to change its name or keys (type them or press **Record**), add new ones, remove or reset them. Changes apply to the overlay at once and are saved in your shortcuts folder (tray › **Open shortcuts folder**), one JSON file per app, which you can also edit, back up or share.

![Shortcut Manager: Adobe Photoshop shortcuts with the edit panel open](docs/screenshots/manager/manager-edit.png)

## Appearance

Tray › **Appearance…** (or the Appearance tab in the nKeys window): place the overlay at the top or bottom, left, centre or right, on any display, and nudge it; set its size (75–175%) and card transparency; pick a font colour and font style (System, Rounded, Monospace, Serif or any installed font), weight and italic; plus theme, accent and what to show. Changes apply live, with sample cards, and are saved.

![Appearance tab](docs/screenshots/manager/manager-appearance.png)

## Your own shortcuts

nKeys reads apps' own shortcut files so your custom keys get the right labels, and updates when the file changes:

- **VS Code:** `keybindings.json` is picked up automatically.
- **Blender:** Preferences › Keymap › Export, then tray › **Import shortcuts…** and pick the `.py` file. nKeys only reads the data in it; it never runs it.
- **Photoshop:** Edit › Keyboard Shortcuts › Summarize — import support is coming next.

## Shortcut directory

Browse and search every shortcut in the catalog at **https://nikhilyeli.github.io/nkeys/**.

## Shortcut updates

nKeys downloads the shortcut catalog from this repo's [`catalog` release](https://github.com/nikhilyeli/nkeys/releases/tag/catalog) about once a week (tray › **Shortcut updates** › Check now / Check weekly). Every file is checked against its SHA-256 and validated before use; a failed download changes nothing, and the previous version is kept. This is the only thing nKeys does on the network; your keystrokes never leave your computer.

## Permissions and limits

- **macOS:** allow nKeys (or, when running from source, your terminal app) under System Settings › Privacy & Security › **Accessibility**, and on some versions **Input Monitoring**. nKeys asks and starts as soon as access is granted.
- **Windows:** if the app you record runs as administrator, run nKeys as administrator too, or it can't see those keys. No cards at all? Start with `--diagnostics` and check that "key events" goes up as you type.
- **Linux:** X11 sessions only. On Wayland, nKeys shows a notice and can only see XWayland apps.
- **Pause** any time with **Ctrl+Alt+Shift+F12** (Control+Option+Shift+F12 on a Mac) or tray › Pause nKeys, e.g. while typing a password. Tray › Restart keyboard hook helps if cards stop appearing.
- Keystrokes are never logged, saved or sent anywhere.

## Layout

| Package | Purpose |
| --- | --- |
| `packages/core` | Pure key logic: keymap, tracker, classifier, translation |
| `packages/catalog` | Shortcut pack schema, validation, layer merging and bundled packs (`packs/*.json`) |
| `packages/importers` | Parsers for apps' own shortcut files |
| `packages/desktop` | Electron app (electron-vite) |

`core`, `catalog` and `importers` must not import Electron, native modules or Node I/O; ESLint enforces this.
