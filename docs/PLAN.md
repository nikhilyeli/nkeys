# nKeys: Build Plan (v2, for review)

30 Nov 2026 · Revises `Photoshop Keystroke Visualizer Build Plan.md` (29 Nov 2026), which stays in this folder unchanged as the original brief.

## 1. What changed from v1

| v1 (Photoshop Keystroke Visualizer) | v2 (nKeys) |
| --- | --- |
| Photoshop only | Any app, through **shortcut packs**. Photoshop is the first pack. |
| One bundled `shortcuts.json` | Layered packs: bundled → online catalog → imported from the app's own files → user edits |
| Windows + macOS labels side by side | Windows, macOS and Linux labels; the viewer picks which columns show |
| "No network calls" | One network call only: download the reviewed shortcut catalog. Opt-out. Keystrokes never leave the machine. |
| Active-app detection "Later" | Needed in v1 to choose the right pack (manual picker as fallback) |
| Single Electron app folder | npm workspaces: `core`, `catalog`, `importers`, `desktop`, so mobile can reuse the core later |
| iOS / Android not mentioned | Scoped honestly: desktop capture first; mobile is a companion, not a key logger (see §9) |

Platform priority: **Windows, macOS, Linux (X11)** for v1. Linux Wayland, iOS and Android come after.

## 2. Requirements (from the brief, still binding)

1. Frameless, transparent, always-on-top, click-through overlay at the bottom centre of the screen.
2. Global key capture with `uiohook-napi`. Show only combos with a modifier (`Ctrl`, `Cmd`, `Alt`, `Shift`) or whitelisted single keys (`Space`, `Tab`, `F`, `[`, `]` — now per pack).
3. Dark animated keycap badges with CSS transitions, fading after 2 s.
4. Translated labels: Windows (`Ctrl`/`Alt`) and macOS (`⌘`/`⌥`) side by side, plus Linux when enabled.
5. Shortcut lookup tables with the action name under the keycaps (`Ctrl+J` → Duplicate Layer, `Ctrl+T` → Free Transform).
6. **New:** shortcut tables update from (a) the app's own shortcut files and (b) an online catalog, covering Windows, macOS and Linux first, with iOS/Android fields reserved.

## 3. Decisions to review

Defaults are assumed until you change them. Mark a row **Change: …** to override.

| # | Question | Recommended default | Your call |
| --- | --- | --- | --- |
| D1 | Shift + letter is ordinary typing. Show it? | Only if the active pack lists it. Shift + F-keys/Tab/arrows always shows. | Open |
| D2 | Whitelisted single keys also occur while typing. | Suppress during a typing burst (2+ other printable keys within 1 s). Pause hotkey Ctrl+Alt+Shift+F12. | Open |
| D3 | UI framework for the overlay? | None. Plain TypeScript + CSS. A settings window (later) may use a framework. | Open |
| D4 | Platforms for v1? | Windows, macOS, Linux X11. Wayland shows a notice. | Open |
| D5 | Keyboard layouts? | US QWERTY in v1. | Open |
| D6 | Code signing? | Unsigned local builds in v1; sign before sharing installers. | Open |
| D7 | Mac Control / Windows key have no twin. | Show on its own side, a dash on the other. | Open |
| D8 | Where does the online catalog live? | ~~Separate nkeys-catalog repo~~ **This repo (public since 30 Nov):** CI publishes the bundle to the fixed `catalog` release; website on GitHub Pages. | **Decided** (user, 30 Nov) |
| D9 | How is catalog data collected? | A CI scraper drafts packs from official vendor docs; a human merges each change. The app never scrapes websites itself. | Open |
| D10 | Is the catalog fetch on by default? | On, weekly, with a visible toggle and "check now". Bundled packs work fully offline. | Open |
| D11 | Which apps beyond Photoshop for v1? | Photoshop, Illustrator, VS Code, Blender, Figma (desktop). Others via the catalog. | Open |
| D12 | Detecting the focused app | Native active-window lookup (see §6.4); tray menu to pin a pack manually. | Open |
| D13 | Which platform columns show? | Windows + macOS by default; Linux optional. **When the visible platforms have identical keys (e.g. `]`, `Space`, `F5`), show one keycap row without platform labels; split into labelled columns only when they differ.** | **Decided** (user, 30 Nov) |
| D14 | Repo layout | npm workspaces monorepo (§5). | Open |
| D15 | Themes? | Light, Dark and **Auto = follow the OS (default)**, plus colour themes (accent presets) and card opacity. | **Decided** (user, 30 Nov) |
| D16 | Card layout? | Two layouts: **Keys first** (current: big keycaps in columns, action below) and **Action first** (icon + action name large, keys on one smaller line with inline platform labels, e.g. "Windows Ctrl + I · Mac ⌘ + I"). Default: Keys first. | Open |
| D17 | Action icons? | Optional `icon` per binding, drawn from an icon pack. Bundle an open-source icon set (licence checked) and our own per-app themed packs; users can add icon packs in the user layer. Never ship vendor (e.g. Adobe) icons. | Open |
| D18 | Overlay position? | Presets: bottom-centre (default), bottom-left, bottom-right, top-centre, plus margins, so cards can sit beside a webcam bubble. | Open |
| D19 | Settings window timing? | Move from v1.1 into v1 (phase 9): themes, layout, position, columns, timings, stacking, icon pack, display. | Open |
| D20 | Modifier + mouse timing? | Move from v1.1 into v1 (new phase 9b): Alt/Option+drag, Alt+click, Alt+scroll, Shift+click, shown as "Alt + Drag" cards with the action when a pack defines it. | **Decided** (built in phase 9b, 30 Nov) |
| D21 | Stacking and app bundle? | Stacking options in settings: max cards (1–5), newest at bottom or top, grow up or down. A real app icon and signed installers in phase 10 replace the code-drawn tray icon. | Open |
| D22 | Show every key press? | Configurable display mode: **Shortcuts only (default)** or All keys (typing and single letters too; shortcuts still get action labels). Toggle in tray and settings. | **Decided** (user, 30 Nov) |
| D23 | Manage shortcuts? | A Shortcut Manager window: per app, view and search every binding with its Windows and macOS keys side by side, edit keys per platform (every letter, digit and named key), add/remove bindings; edits go to the user layer and apply live. | **Decided** (user, 30 Nov) |
| D24 | Shortcut directory? | All three: (a) an **in-app library** to browse and search every app's shortcuts by app and category; (b) a **folder of pack files** (`userData/packs/<app>.json`, opened from the tray, watched for edits, easy to back up and share); (c) an **online website** generated from the catalog (phase 8), searchable. | **Decided** (user, 30 Nov) |
| D25 | Appearance? | Appearance tab: placement presets (top/bottom × left/centre/right), display, X/Y nudge; size 75–175%; card opacity 30–100%; font colour (theme or custom); font style (System, Rounded, Monospace, Serif or an installed font), weight, italic; live sample cards; reset. Brings D18 and part of D19 forward. | **Decided** (user, 30 Nov) |
| D26 | Held modifiers and Sticky Keys? | Held Alt/Shift/Ctrl/⌘ show one faded **"waiting"** card (e.g. "Ctrl + Alt + …") that turns into the shortcut when a key or click completes it and vanishes if released alone; mouse cards never count from movement (drag/scroll have no ×N); double-clicks are named; **Windows Sticky Keys** (and macOS Sticky Keys) latched modifiers show as waiting and combine with the next key. | **Decided** (user, 30 Nov) |
| D27 | Mouse visuals? | **Both, switchable:** a ring that follows the pointer (flashes on left/right/middle clicks and double-clicks, arrows for scroll and drag direction, trackpad scroll and pinch), and a mouse widget beside the cards. Each on/off in Appearance. | **Decided** (user, 30 Nov) |
| D28 | Work everywhere? | See keys in admin/elevated apps (run elevated or UIAccess), stay visible over full-screen apps and system UI where the OS allows, start at sign-in, and the same on macOS and Linux. | **Decided** (user, 30 Nov) |

### Additions beyond the brief

| Addition | Why | For |
| --- | --- | --- |
| Tray menu: pause, display picker, pack picker, catalog update, quit | A click-through window can't be clicked | v1 |
| Repeat counter (`]` ×5), held state for Space | Calm screen during brush resizing and panning | v1 |
| Demo mode replaying sample shortcuts | Tune visuals without the hook | v1 |
| "Unknown shortcut" capture list (local only) | Shows which combos lack labels so you can add them | v1 |
| Modifier + mouse (Alt-click, Alt+drag, Alt+scroll) | Common in Photoshop lessons; seen in real tutorial overlays (D20) | v1 (proposed) |
| Settings window (theme, layout, position, columns, timings, stacking, icons) | Avoid editing JSON (D19) | v1 (proposed) |
| Themes and "action first" layout with icons | Match tutorial styles; readable on light and dark footage (D15–D17) | v1 (proposed) |
| Mobile companion (cheat sheet / remote badge view) | See §9 | Later |
| All-keys display mode (D22) | Show typing too when a lesson needs it | v1 |
| Shortcut Manager, library, pack folder (D23, D24) | Browse, search and edit shortcuts without JSON | v1 |
| Online shortcut website (D24c) | Share the catalog; searchable on the web | v1 (with phase 8) |

## 4. Architecture

The main process owns the hook and every decision; the renderer only draws `BadgeModel`s. Everything in `packages/core` and `packages/catalog` is pure TypeScript with no Electron or native imports, so it is tested on any OS.

```text
uiohook-napi ──► keymap ──► tracker ──► classify ──► resolve(pack) ──► translate ──► IPC ──► overlay
                                             ▲              ▲
                         active-app detector ┘              └── PackStore (bundled < catalog < imported < user)
```

- Renderer: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, labels set with `textContent`.
- One IPC message: `BadgeModel { id, columns: { win?, mac?, linux? }, action?, app?, repeat, held }`.
- Keystrokes are never logged, saved or sent. Only combos that pass the classifier reach the renderer. The "unknown shortcut" list stores combos only (no text), locally, and can be cleared.

## 5. Repository layout

```text
nkeys/
  CLAUDE.md                 instructions for Claude Code (any machine)
  README.md
  docs/PLAN.md              this file
  docs/decisions.md         settled D-numbers, added as they close
  package.json              npm workspaces root
  .nvmrc  .gitattributes  .editorconfig
  packages/
    core/                   pure TS: types, keymap, tracker, classify, translate, resolve
    catalog/                pack schema (zod), validation, merge layers, bundled packs/
      packs/photoshop.json  vscode.json  blender.json ...
    importers/              parse app-native files into packs (pure, fixture-tested)
      photoshop/  vscode/  blender/
    desktop/                Electron app (electron-vite)
      src/main/             index, overlayWindow, hook, permissions, tray, settings,
                            activeApp, catalogUpdater, importWatcher
      src/preload/
      src/renderer/
  tools/
    scrape/                 CI-only drafts from vendor docs (not shipped in the app)
  tests/fixtures/           sample .kys, keybindings.json, Summarize HTML, etc.
```

The catalog repo (`nkeys-catalog`, D8) reuses `packages/catalog` for validation in its CI.

## 6. Shortcut data

### 6.1 Pack format

Neutral keys: `Mod` = Ctrl on Windows/Linux, ⌘ on macOS. A binding may override per platform where vendors differ.

```json
{
  "schema": 1,
  "app": {
    "id": "adobe.photoshop",
    "name": "Adobe Photoshop",
    "match": {
      "win":   { "exe": ["Photoshop.exe"] },
      "mac":   { "bundleId": ["com.adobe.Photoshop"] },
      "linux": { "wmClass": [] }
    },
    "versions": ">=25"
  },
  "singleKeys": ["Space", "Tab", "F", "BracketLeft", "BracketRight"],
  "bindings": [
    { "id": "layer.duplicate", "action": "Duplicate Layer", "keys": "Mod+J" },
    { "id": "edit.freeTransform", "action": "Free Transform", "keys": "Mod+T" },
    { "id": "view.hand", "action": "Hand Tool (hold)", "keys": "Space", "hold": true, "icon": "hand" },
    { "id": "example.platformDiff", "action": "Example", "keys": { "win": "Ctrl+Alt+K", "mac": "Mod+Alt+K", "linux": "Ctrl+Alt+K" } }
  ],
  "source": { "kind": "bundled", "url": "https://helpx.adobe.com/...", "checked": "2026-11-29" }
}
```

Reserved platform keys: `ios`, `android`, `ipados` (accepted by the schema, unused in v1).

Proposed (D17): optional `icon` on a binding names an icon in the active icon pack (e.g. `hand`, `transform`, `layers`); unknown names fall back to no icon.

### 6.2 Layers and precedence

Lowest to highest. A later layer replaces a binding with the same `id`, or the same `keys` when there is no `id` match.

1. **Bundled** — shipped in the installer, always available offline.
2. **Catalog** — downloaded bundle, cached in `userData/catalog/`, used only if its schema version is supported and it validates.
3. **Imported** — parsed from the app's own shortcut files on this machine (the user's real custom bindings).
4. **User** — `userData/packs/*.json`, hand edits; never overwritten.

Invalid entries are skipped with a warning in the tray's "Pack status" view; one bad entry never drops a whole pack.

A higher layer can delete a lower layer's binding with `{ "id": "…", "remove": true }` or `{ "keys": "…", "remove": true }`. Bindings may carry `unverified: true` (review flag) and packs `draft: true`. See docs/decisions.md (phase 2).

### 6.3 Updating from app sources (importers)

Each importer is a pure function `(fileContents) → Pack` with fixture tests, plus a small main-process watcher that finds the file and re-imports on change.

| App | Source on the machine | Notes / to verify |
| --- | --- | --- |
| Photoshop | **Edit › Keyboard Shortcuts › Summarize** exports an HTML table — the most reliable route, user-triggered. Custom sets are `.kys` files in the Photoshop settings folder (`%APPDATA%\Adobe\Adobe Photoshop <ver>\…\Keyboard Shortcuts` / `~/Library/Preferences/Adobe Photoshop <ver> Settings/Keyboard Shortcuts`). | Exact `.kys` format and folder names: **verify on a real install** before writing the parser. Start with the Summarize HTML importer. |
| Illustrator | Same Summarize/export flow; `.kys` sets | Verify |
| VS Code | User `keybindings.json` (`%APPDATA%\Code\User\`, `~/Library/Application Support/Code/User/`, `~/.config/Code/User/`); defaults via "Preferences: Open Default Keyboard Shortcuts (JSON)" | JSONC with `when` clauses; ignore `when` in v1 |
| Blender | Exported keymap `.py` (Preferences › Keymap › Export) | Parse the data literal; don't execute Python |
| Figma | No local file | Catalog only |

An "Import shortcuts…" tray item lets the user pick any supported file by hand, which also covers unknown install paths.

Importers emit `keysOnly` bindings: they change only the importing platform's keys of the bundled binding with the same id (pack ids therefore use the apps' real command/operator ids). Details in docs/decisions.md (phase 7).

### 6.4 Updating from online (catalog)

- `nkeys-catalog` repo holds one JSON pack per app per platform-set, plus `index.json` (`{ schema, version, packs: [{ id, sha256, url }] }`).
- CI on every PR: schema validation, duplicate/conflict checks, link check of `source.url`.
- `tools/scrape` (run on a schedule in CI) fetches official vendor shortcut pages/PDFs and opens a **draft PR** with diffs. A person reviews and merges. Nothing scraped reaches users unreviewed.
- The app fetches `index.json` from the latest GitHub Release over HTTPS, checks SHA-256 of each pack, writes atomically, and keeps the previous version for rollback. ETag/If-None-Match to avoid re-downloads. Failure leaves the cache as it was.
- Later: sign the bundle (minisign/ed25519) and verify the signature in the app.

### 6.5 Active-app detection

| Platform | Approach | Risk |
| --- | --- | --- |
| Windows | Foreground window → process exe name | Low |
| macOS | Frontmost app bundle id (`NSWorkspace`) | May need Screen Recording permission for window titles; bundle id alone usually doesn't — verify |
| Linux X11 | `_NET_ACTIVE_WINDOW` → `WM_CLASS` | Low |
| Linux Wayland | Not generally available | Manual pack pin |

Use a maintained native module (e.g. `get-windows`, formerly `active-win`) — **check its current status, licence and Electron compatibility in phase 0** — or a small platform helper. Poll at most every 500 ms, only while the hook is running. No pack matched → show keycaps without action names (or the pinned pack).

## 7. Behaviour spec

### 7.1 Overlay window

- `frame: false`, `transparent: true`, `resizable: false`, `movable: false`, `focusable: false`, `skipTaskbar: true`, `hasShadow: false`, `show: false`.
- Then `setIgnoreMouseEvents(true)`, `setAlwaysOnTop(true, 'screen-saver')`, `showInactive()`.
- macOS: `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`; check Dock/app-switcher side effects.
- Linux: verify transparency needs a compositor; fall back to an opaque bar if not.
- 900 × 280 (was ~220; three cards need the room), centred in the chosen display's `workArea`, 24 px above the bottom. Reposition on display add/remove/metrics change.
- Never call `setContentProtection` (it would hide the overlay from recordings).

### 7.2 Which keys show

| Input | Result |
| --- | --- |
| Ctrl, Cmd or Alt + any non-modifier key | Show |
| Shift + F-key, Tab, arrows, other non-printing key | Show |
| Shift + printable key | Show only if the active pack lists it (D1) |
| Pack's `singleKeys` alone | Show, unless in a typing burst (D2) |
| No pack active | Default single keys: `Space`, `Tab`, `F`, `[`, `]` |
| Modifier alone, any other single key | Ignore |
| AltGr (right Alt + synthetic left Ctrl on Windows) | Ignore (setting can disable this rule) |
| Auto-repeat | `[`, `]`, arrows count up; others show once |
| Same combo again while visible | Refresh card and timer, ×N |
| Space held (`hold: true`) | Visible until release, then 2 s timer |

Track left/right modifiers separately. Clear held state on lock, unlock, suspend, resume.

### 7.3 Translation

| Neutral | Captured Win | Captured Mac | Captured Linux | Win label | Mac label | Linux label |
| --- | --- | --- | --- | --- | --- | --- |
| `Mod` | Ctrl | Command | Ctrl | Ctrl | ⌘ | Ctrl |
| `Alt` | Alt | Option | Alt | Alt | ⌥ | Alt |
| `Shift` | Shift | Shift | Shift | Shift | ⇧ | Shift |
| `MacCtrl` | — | Control | — | – | ⌃ | – |
| `Super` | Win key | — | Super | ⊞ | – | Super |
| `Backspace` | Backspace | Delete | Backspace | Backspace | ⌫ | Backspace |
| `Enter` | Enter | Return | Enter | Enter | ↩ | Enter |

Order: Ctrl, Alt, Shift (Win/Linux); ⌃ ⌥ ⇧ ⌘ (macOS). When a binding has per-platform `keys`, each column shows that platform's own combo rather than a mechanical translation.

### 7.4 Badges

- One card per combo: platform columns side by side with a divider, action name beneath, small app name optional.
- Enter 140 ms (opacity + slight rise). Hold 2 s after last press, fade 300 ms, remove.
- Max three cards, newest at the bottom.
- Near-opaque dark cards, light border; don't rely on backdrop blur.
- Animate only `transform`/`opacity`; respect `prefers-reduced-motion`.
- Proposed (D15–D18, D21): themes Dark/Light/Auto; layouts "Keys first" and "Action first" (icon tile + action name, keys on one line); position presets with margins; stacking direction and max cards from settings.

## 8. Build phases

Commit each phase when its check passes. "You" = needs a person at a real desktop.

| Phase | Build | Done when | Checked by |
| --- | --- | --- | --- |
| 0. Scaffold | Workspaces, electron-vite, Vitest, ESLint, pinned versions, `.nvmrc`, CI (lint+test on Win/macOS/Linux) | `npm run dev`, `npm test`, `npm run typecheck`, `npm run build` pass; CI green on all three OSes | Claude Code |
| 1. Core | `packages/core`, tests first | Every row of §7.2 and §7.3 has a passing test (AltGr, repeats, reset) | Claude Code |
| 2. Catalog | Pack schema, merge layers, bundled Photoshop pack (+ D11 packs as drafts) | Layer precedence, invalid-entry skipping and per-platform keys tested | Claude Code |
| 3. Overlay window | Window, positioning, display changes, demo mode | Click-through, no focus steal, bottom-centre on each display | You |
| 4. Hook + permissions | `uiohook-napi`, macOS Accessibility/Input Monitoring checks, Wayland notice, clean stop | Shortcuts arrive with Photoshop focused; missing permission shows guidance | You |
| 5. Badges | Cards, transitions, stacking, columns setting | Demo shows hold/fade/stack; labels correct for all columns | Both |
| 6. Active app + packs | Detector, pack switching, tray pack picker | Switching Photoshop ↔ VS Code changes action names within 1 s | You |
| 7. Importers | Photoshop Summarize HTML, VS Code, Blender; file watcher; manual import | Fixture tests pass; editing a VS Code binding updates the label without restart | Both |
| 7a. Themes and key display | Light/Dark/Auto (system default) and colour themes; single keycap row when platforms match (D13); all-keys mode, default off (D22); tray toggles until the settings window | Theme follows the OS live; `]` shows one row, Ctrl+J shows two labelled columns; all-keys shows typing only when on | Both |
| 7b. Shortcut Manager and directory | Manager window (per app, Windows/macOS side by side, search, edit keys per platform, add/remove), in-app library, user pack folder (`userData/packs`, watched), "Open shortcuts folder" in tray (D23, D24a–b) | Editing a key in the manager or in the pack folder changes the overlay label live; search finds by action, key or app | Both |
| 7c. Appearance | Appearance tab in the nKeys window and tray (D25): placement, display, size, transparency, font colour and style; settings saved | Each control changes the overlay live and survives a restart; cards stack away from their anchored edge | Both |
| 8. Online catalog + website | `nkeys-catalog` repo + CI, updater with hash check, rollback, toggle; static searchable shortcut website from the catalog on GitHub Pages (D24c) | Offline start works; new release is picked up; corrupt download is rejected; website lists and searches every pack | Both |
| 9. Tray + settings | Pause, display picker, pause hotkey, persisted settings, pack status; settings window with themes, layouts, position presets, stacking and icon packs (D15–D19, D21) | Settings survive restart; pause stops all badges; each theme/layout/position looks right in demo screenshots | Both |
| 9b. Mouse modifiers | Alt/Option+drag, Alt+click, Alt+scroll, Shift+click via uiohook mouse events; pack bindings for mouse actions (D20) | "Alt + Drag" shows on Blend If sliders; plain clicks never show | Both |
| 9c. Modifiers and Sticky Keys | Waiting card for held modifiers; no ×N from mouse movement; double-click; Sticky Keys (D26) | Holding Ctrl+Alt shows one faded waiting card; Alt+drag/scroll show no count; Sticky Keys sequences show the combined shortcut | Both |
| 9d. Mouse ring and widget | Pointer ring (clicks, double-clicks, scroll/drag direction, trackpad) and mouse widget, switchable (D27) | Ring follows the pointer and flashes per button; widget mirrors it; both can be turned off | Both |
| 9e. Everywhere | Elevated mode for admin apps, keep-on-top over full-screen and system UI, start at sign-in on Windows/macOS/Linux (D28) | Keys in an elevated app show when nKeys runs elevated; overlay stays on top; nKeys starts after sign-in when enabled | You |
| 10. Packaging | electron-builder: NSIS (Win), DMG (mac), AppImage + .deb (Linux); unpack native modules from asar | Installed app runs the hook on a clean user on each OS | You |

Build each installer on its own OS (or in CI runners per OS).

**Build order** (user, 30 Nov): 0–6 done → 7 (finish Photoshop import) → 7a (themes, key display) → 7b (Shortcut Manager, directory) → 7c (appearance, user request) → 8 (catalog + website) → 9 → 9b → 9c → 9d → 9e → 10.

### Manual test pass before release

- [ ] Photoshop windowed, maximised, full screen — Windows and macOS
- [ ] VS Code and Blender on Linux X11
- [ ] Two displays with different scaling
- [ ] Typing in text fields shows nothing beyond the D2 limit
- [ ] Lock/unlock mid-shortcut leaves no stuck modifier
- [ ] Screen recording (OBS etc.) contains the overlay
- [ ] Idle CPU near zero while moving the mouse
- [ ] Airplane mode: app starts and labels still work

## 9. Mobile (iOS, Android) — scope

Global key capture across other apps is not something nKeys should promise on mobile:

- **iOS / iPadOS:** apps cannot observe key presses made in other apps. No overlay over other apps either.
- **Android:** an `AccessibilityService` can receive hardware key events, but Google Play restricts accessibility use to accessibility purposes; overlays need `SYSTEM_ALERT_WINDOW`. High policy risk.

Realistic mobile roles, after desktop v1:

1. **Shortcut reference app** using the same catalog (search "Free Transform" → keys for each platform). Reuses `packages/core` + `packages/catalog`.
2. **Remote badge display:** the desktop app streams `BadgeModel`s over the LAN (opt-in, paired) so a phone/tablet shows them, e.g. for live teaching.
3. **Mobile app shortcuts in packs:** the schema already reserves `ios`/`android`/`ipados` keys for apps that support hardware keyboards (iPad Photoshop, etc.).

## 10. Risks

| Area | Risk | Response |
| --- | --- | --- |
| Recording | Window-only capture omits the overlay | Record the display; test in phase 3 |
| macOS permissions | Hook needs Accessibility, sometimes Input Monitoring; rebuilds may need re-grant | Check before `start()`, explain, link to Settings, try/catch; document |
| Hook startup | Known `start()` hang reports in `uiohook-napi` | If seen, review community fork fixes before switching library |
| Windows elevation | Non-elevated app may miss keys from elevated Photoshop | Run both at same level; README note |
| Windows hook timeout | Slow handlers get the hook dropped | Tiny handler; "restart hook" in tray |
| Layouts | Windows maps virtual keys, macOS maps positions | US QWERTY v1 (D5) |
| Linux Wayland | Global hooks don't work | Detect and notify; X11 only in v1 |
| Linux transparency | Needs a compositor | Opaque fallback |
| Catalog accuracy | Scraped docs can be wrong or outdated | Human-reviewed PRs, `source.checked` date, user/imported layers win |
| Vendor terms | Copying vendor docs wholesale | Store facts (key → action) with a source link, not page text |
| Importer formats | `.kys` format undocumented | Start with Summarize HTML; fixtures from real installs |
| Electron install | Electron 45 downloads its binary lazily; electron-vite 6 fails if it is missing | `ensure-electron` runs before dev/preview (docs/decisions.md) |
| Supply chain | Catalog download tampered | HTTPS + SHA-256 now, signature later; data only, never code |

Versions confirmed in phase 0 (30 Nov 2026): `electron` 45.5.0, `electron-vite` 6.0.0, `vite` 8.4.0, `vitest` 5.1.2, `eslint` 10.16.0, `typescript-eslint` 8.74.0, `typescript` **6.0.3** (7.x is not supported by typescript-eslint yet). Still to add: `uiohook-napi` 1.5.5 (phase 4), `electron-builder` 26.18.0 (phase 10). Pin exact versions; commit `package-lock.json`. See docs/decisions.md.

## 11. Continuing on another machine with Claude Code

1. Install Git, Node.js 22.12+ (match `.nvmrc`), and Claude Code; run `claude --version`.
   - Windows: `irm https://claude.ai/install.ps1 | iex` — run the project natively, not in WSL.
   - macOS/Linux: `curl -fsSL https://claude.ai/install.sh | bash`
2. Get the repo: push this repo to a private GitHub remote from this machine, then `git clone` on the other one. (Or copy the folder including `.git`.)
3. `cd nkeys && claude --permission-mode plan`
4. First prompt:

   ```text
   Read CLAUDE.md and docs/PLAN.md. Check the pinned versions and the Electron,
   uiohook-napi and active-window APIs against what installs on this machine.
   List anything wrong or unclear, then propose steps for phases 0 and 1 only.
   Do not edit files yet.
   ```

5. Each later phase:

   ```text
   Implement phase N from docs/PLAN.md. Run its automated checks, list the manual
   checks I need to do, update README and docs/decisions.md, and commit. Stop there.
   ```

Claude Code can verify phases 0–2 and the importer/catalog unit tests on its own. Permissions, click-through, full screen, recordings and installers need you on each OS. Hand off between machines by committing and pushing at the end of every phase; `CLAUDE.md` + `docs/` carry all the context a new session needs.
