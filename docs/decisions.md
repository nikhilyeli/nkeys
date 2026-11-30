# Decisions log

Settled decisions and findings that change the plan. Newest first.

## 2026-11-30 — Phase 9d (mouse ring and widget) choices

- **Signals, not positions, in core:** `PointerTracker` turns raw mouse events into press, release, double, scroll (up/down/left/right), zoom (in/out) and drag (angle) signals.
  - Plain mouse use counts here, unlike shortcut cards.
  - A double-click is a second press of the same button within 400 ms and 8 px.
  - A drag reports its direction once it has moved 6 px, then again after each further 8 px, so the stick turns with the drag without an update for every pixel.
- **Pointer position** comes from Electron (`screen.getCursorScreenPoint`, in DIP, so it lines up on scaled displays), not from uiohook's pixels. It is sent at most once per 16 ms, and only while the ring shows. It is never stored or logged.
- **Ring window:** a separate transparent, click-through, never-focused, always-on-top window covering the display the pointer is on, moving with the pointer to other displays.
  - It exists only while the ring is on; setting the ring to off destroys it.
  - Like the overlay, it never uses content protection, so it shows in recordings.
- **Ring modes:** *Off*, *While clicking* (the default: it appears on a click, scroll or drag and leaves 0.7 s after) and *Always* (a faint ring follows the pointer).
- **Widget:** a mouse drawing in the overlay window, on the side away from the anchored edge. It lights the pressed button and shows 2× for a double-click, an arrow for scroll and drag direction, and + / − for zoom. It fades 1.5 s after the last activity. Off by default.
- **Trackpads:**
  - Two-finger scrolling already arrives as wheel events. Horizontal wheels (libuiohook direction 4) are passed through as `axis: 'horizontal'`; which sign means left still needs checking on a real tilt wheel or trackpad.
  - Pinch: Windows precision touchpads send pinch as Ctrl + wheel, so Ctrl + wheel shows zoom. This also covers Ctrl + wheel zoom in browsers and editors, and macOS Control + scroll zoom.
  - uiohook doesn't report macOS trackpad pinch (magnify) at all, so it doesn't show on a Mac.
- **Demo and screenshots:** ring scenes are captured from a fixed 440 × 300 ring window (`ring-*.png`). The widget is shown in the dark and light card screenshots (`--mouse-widget`). New flags: `--mouse-ring=off|clicks|always` and `--mouse-widget`.

## 2026-11-30 — Phase 9c (held modifiers, Sticky Keys, mouse counts) choices

- **Manual checks passed on Windows (user, 2026-11-30):** waiting card, Shift typing, drag/scroll without ×N, double-click, Sticky Keys latch and lock, pause clears the waiting card. Phase 9b mouse cards checked in the same pass.

- **Waiting card** is its own model (`pending: true`, id `p<N>`), not a shortcut card.
  - It updates in place as modifiers change and ignores modifier auto-repeat.
  - It is removed with a `dismiss: true` model when a key or click completes it, when all modifiers are released, on reset and on pause.
  - It never counts towards the card limit.
  - It shows only when a non-Shift modifier is held (Shift alone is typing) or a Sticky Keys modifier is latched or locked. It never shows for Windows AltGr.
  - After a shortcut, no new waiting card appears until every modifier is released, so holding Ctrl for Ctrl+J, Ctrl+K stays calm.
- **Renderer:** the waiting card is dashed, at 62% opacity, and fades in after 180 ms, so quick shortcuts never flash it. The key still to come is drawn as "…", not as a keycap.
- **Sticky Keys:**
  - A modifier pressed and released with no other key or click in between steps from none to latched, then locked, then none again, as Windows and macOS do.
  - A latched modifier joins the next key or click and is then used up; a locked one stays.
  - It is off unless the OS setting is on. nKeys reads the setting every 10 s, so turning Sticky Keys on with five Shift presses is picked up:
    - Windows: bit 1 of `Flags` in `HKCU\Control Panel\Accessibility\StickyKeys` (`510` is the default, off).
    - macOS: `defaults read com.apple.universalaccess stickyKey`.
    - GNOME: `gsettings get org.gnome.desktop.a11y.keyboard stickykeys-enable`.
  - nKeys has no setting of its own for it yet. The macOS and Linux reads are untested on a real machine.
- **Mouse counts:** drag and scroll update one card without ×N. Clicks still count, except that a second plain click with the same button and modifiers within 400 ms replaces the click card with a **Double-click** card.

## 2026-11-30 — User feedback on mouse cards: D26–D28 and phases 9c–9e

- **Finding:** mouse cards were being produced (diagnostics: a test Shift + 3 wheel notches gave 3 cards; real Photoshop use gave 19), but holding Alt/Shift/Ctrl felt like "extra presses", counts grew with mouse use, and Sticky Keys wasn't handled. `--diagnostics` now also counts mouse events by type and mouse cards (never positions).
- **Decided (user):** D26 waiting card for held modifiers, no ×N from movement, double-click, Sticky Keys; D27 pointer ring and mouse widget, both switchable; D28 elevated apps, full-screen/system UI, start at sign-in, macOS/Linux parity. Built as phases 9c, 9d, 9e, before packaging (10).

## 2026-11-30 — Phase 9b (modifier + mouse) choices

- **Mouse gestures are combo "keys"** (`MOUSE_GESTURES` in core): Click, RightClick, MiddleClick, Drag, RightDrag, MiddleDrag, Scroll. Packs write them like keys (`Alt+Drag`, `Mod+Click`, per-platform `{ win: 'Alt+RightDrag', mac: 'Ctrl+Option+Drag' }`); labels read "Click", "Right-drag", "Scroll". They can't be single keys.
- **Only with a modifier:** plain clicks, drags and scrolling never show, in either display mode. The modifier must be held when the button goes down. A press becomes a drag after 6 px of movement; the drag card stays held until release. Scroll cards count up (×N).
- **uiohook detail:** uiohook-napi only emits plain moves as `mousemove`; moves with a button held arrive as type 10 ("dragged") on its `input` event only, so the hook listens there for all mouse events. Positions are used only for the 6 px drag check and never stored.
- **Photoshop pack** gained unverified mouse bindings: Alt+Scroll Zoom, Mod+Scroll Scroll Left / Right, Mod+Click Load Layer as Selection, Alt+Drag Duplicate While Moving, Alt+right-drag (Windows/Linux) / ⌃⌥+drag (macOS) Brush Size / Hardness.
- **Demo** gained Alt+Drag and Alt+Scroll scenes (screenshots 12 and 13 in every set).

## 2026-11-30 — Phase 9 (pause, restart hook) choices

- **Pause** from the tray (checkbox) or with **Ctrl+Alt+Shift+F12** (Control+Option+Shift+F12 on macOS), the D2 hotkey. The hotkey is detected in `LiveSession` from its own record of held modifiers, so it works while paused and is never shown as a shortcut. A short "nKeys paused / resumed" card shows the hotkey for every platform; resuming resets the engine so keys released while paused can't stick. The tray status says "Paused". Pause is per session (not saved): nKeys always starts listening.
- **Restart keyboard hook** (tray) stops and starts uiohook and resets held keys, for when Windows drops a slow low-level hook (PLAN §10).
- **Already done earlier:** the display picker and most of the settings window arrived with the Appearance tab (phase 7c); settings persistence with phase 7a. Phase 9 is complete with these two items.
- **Manual checks passed (Windows, 2026-11-30):** hotkey pause/resume with status cards, tray pause, restart keyboard hook.

## 2026-11-30 — Logo, column order, macOS/Linux demo screenshots (user requests)

- **Logo** (`assets/logo.svg`): a dark 3D keycap with a hand-drawn, curved "N" in one blue→violet stroke (the accent colours). The tray icon now draws a simple "N" on its keycap. App icons (.ico/.icns) come from this in phase 10.
- **Column order:** `columns` keeps the order given, so the first column is the user's primary platform (`mac,win` for a Mac user). Of a Windows/Linux pair with the same keys, the later one is hidden, so Linux-first setups show Linux.
- **Platform demo screenshots:** `--demo-platform=mac|linux` replays the demo as if captured there (⌘ on macOS), `--backdrop=mac|linux` uses a stand-in wallpaper with a platform label (not OS chrome). `npm run screenshots` now also writes `docs/screenshots/macos` and `docs/screenshots/linux`. These are illustrations from Windows, not captures on real Macs or Linux machines.

## 2026-11-30 — Phase 8: catalog published from this repo (user made it public)

- **No separate nkeys-catalog repo (D8 changed):** the user made `nikhilyeli/nkeys` public, so the catalog is built from this repo's packs (`packages/catalog/packs`) and published by CI to a fixed GitHub release tagged `catalog` (index.json + one file per pack, SHA-256 each). Download address: `https://github.com/nikhilyeli/nkeys/releases/download/catalog/index.json`, no sign-in needed.
- **Updater on by default (D10):** weekly and on "Check now", with hash checks, atomic writes and the previous version kept; can be turned off.
- **Website (D24c):** a static, searchable page generated from the packs, deployed with GitHub Pages once Pages is enabled for the repo (a repo setting, done with the user's OK).
- **Builder** (`npm run catalog:build`, `tools/catalog/build.ts`, run directly by Node's TypeScript support): validates every pack, fails on any issue, duplicate app id or unsafe file name, and writes `dist/catalog/` (index.json with SHA-256 per pack + pack files byte for byte). Core's `ComboParseError` lost a constructor parameter property so Node can strip its types.
- **Index format** (`packages/catalog/src/release.ts`): schema 1, version, generated, packs [{id, name, file, sha256, bindings, draft}]; downloads are validated with zod (file names `[a-z0-9.-]+.json` only, 64-hex hashes, size limits).
- **Updater** (`packages/desktop/src/main/catalogUpdater.ts`): ETag (`If-None-Match`), downloads all packs and verifies hash + full validation before writing; writes the release to `userData/catalog/<version>/` and switches with one atomic `state.json` write; keeps the previous version and falls back to it if the current files are damaged; removes older versions; never throws. Checks 15 s after start and every 6 h when a week has passed; tray › Shortcut updates › Check now / Check weekly. Uses Electron `net.fetch` (system proxy). `--catalog-url=https://…` points elsewhere for testing.
- **First publish (2026-11-30):** catalog 2026.11.30.1 (5 packs) on the public `catalog` release; all hashes verified by an unauthenticated download, and the app installed it on its own 15 s after start. Publishing now runs only when packs or catalog code change, or by hand (workflow_dispatch), so a docs change doesn't make every app re-download identical packs.
- **Website live (2026-11-30):** https://nikhilyeli.github.io/nkeys/ via GitHub Pages (source: GitHub Actions) after setting the repo variable PAGES_ENABLED=true and running the publish workflow by hand.
- **CI:** every push validates the catalog and builds the site. `publish.yml` on main publishes the catalog to the `catalog` release (packs first, index last, `--latest=false`) and deploys the site when the repo variable `PAGES_ENABLED` is `true`.

## 2026-11-30 — Phase 7c (appearance) choices

- **Appearance tab (D25)** in the nKeys window (tray › **Appearance…**, or the tab next to Shortcuts). It also holds Theme, Accent and Show, so the tray submenus are shortcuts to the same settings.
- **Placement:** six presets (top/bottom × left/centre/right) with a 24 px margin, a display picker (primary by default), and X/Y nudge (±300 px in the UI, ±600 accepted). The window is always kept on its display. Cards stack away from the anchored edge: top placements put the newest card at the top.
- **Size** 75–175%: the window grows by the same factor and the page is zoomed (Electron `setZoomFactor`), so keycaps, text and gaps scale together.
- **Transparency** is card background opacity, 30–100% (was 50–100%).
- **Font colour:** the theme's, or a custom colour applied to keycap, action and typed text. **Font style:** System, Rounded, Monospace, Serif, or an installed font by name (letters, digits, spaces and hyphens only, since it is written into CSS); weight Regular–Extra bold; italic.
- **Validation:** every change from the window goes through `sanitizeOverlayPatch` (known keys only, each clamped or rejected) before it is applied and saved. "Reset appearance" restores only the D25 settings.
- **Sample cards:** the tab can show Ctrl/⌘+J, Ctrl/⌘+T and `]` ×3 on the overlay through the real engine; changes show them automatically (at most every 1.5 s).
- **`--manager-shots`** no longer saves settings, and also captures the Appearance tab and a styled overlay.

## 2026-11-30 — Phase 7b (Shortcut Manager and directory) choices

- **One window for the Manager and the in-app library (D23, D24a):** tray › **Shortcuts…** opens a normal (focusable) window: apps on the left with counts and draft tags, a table of every shortcut with Windows, macOS and Linux keycaps and where it comes from (Built-in, Catalog, Imported, Yours), and search across actions, keys (as typed, e.g. `ctrl+j`, or as keycaps, e.g. `⌘j`) and app names; Ctrl+F focuses search.
- **Editing:** click a row (or Add shortcut) to edit the name and each platform's keys, typed in that platform's notation or captured with **Record** (the Meta key records as Cmd for macOS, Win/Super elsewhere); Hold; Save, Remove (hides it, even a built-in one) and Reset to default (drops your change). Keys are validated as you type and again in the main process.
- **User shortcut folder (D24b):** `userData/packs/<app id>.json`, the highest layer; the Manager writes there and hand edits are picked up live (folder watched, debounced, nKeys' own writes skipped). Tray › **Open shortcuts folder** and a button in the Manager open it. A user binding sets all platforms' keys for that id (not `keysOnly`).
- **Security:** the Manager is sandboxed with its own preload (`window.nkeysManager`) and CSP; navigation and new windows are blocked; IPC handlers answer only the Manager window, and every edit is validated (`sanitizeEdit`: shapes, lengths, platforms) before use.
- **Preload bundling fix:** with two preloads, electron-vite split shared code into a chunk the sandbox can't load (`require("./chunks/…")`), which would have broken the overlay too. Preloads now build with `isolatedEntries: true` and `externalizeDeps: false`, so each is one standalone file.
- **While editing,** the Linux and Source columns are hidden so the table stays readable (they're in the edit panel).
- **Dev-only `--manager-shots=<dir>`** captures the Manager (all apps, a search, the edit panel) into `docs/screenshots/manager`.
- **Manual checks passed (Windows, 2026-11-30):** search, record and save a key, label on the overlay, reset to default, folder edits picked up live.
- **Online website (D24c)** stays with phase 8 (catalog).

## 2026-11-30 — Phase 7a (themes and key display) choices

- **Themes (D15):** CSS colour tokens; dark by default, light when the OS is light and the theme is "Match system" (the default), or forced Light/Dark. Six colour presets (Blue, Violet, Green, Amber, Rose, Graphite) set the accent; card opacity 0.5–1. Electron follows the OS appearance, so "Match system" switches live.
- **One row when keys match (D13):** if every visible platform has the same keycaps (`]`, `Space`, `F5`), the card shows one unlabelled row; otherwise labelled columns. A platform with no equivalent ("–") is never merged.
- **Every key press (D22):** off by default. When on, shortcuts still get labelled cards; plain typing (printable keys with at most Shift) collects into one typing card showing the last 30 characters on a US layout; other plain keys (Enter, F5, Backspace, arrows) show as keycap cards and count up when held. A sentence starting with a pack's single key (e.g. "f" in Photoshop) may show that shortcut first, as the typing-burst rule (D2) only kicks in from the second key. Typed text is only held for display and fades with the card; it is never logged or saved.
- **Tray:** **Show** (Shortcuts only / Every key press) and **Theme** (Match system / Light / Dark + colours) submenus; Theme is also in demo mode.
- **Saved settings (early, minimal):** theme, colour, display mode and pinned pack are saved in `userData/settings.json` so tray choices survive restarts. Flags (`--theme`, `--accent`, `--all-keys`, `--columns`, `--show-app`, `--pack`) override them for one session; a tray change drops the matching override and is saved. The settings window (phase 9) builds on this file.
- **Manual checks passed (Windows, 2026-11-30):** theme follows the OS, Light/Dark and colours, one row vs split columns, every-key typing card, settings survive restart.
- **Screenshots** are now captured in both themes: `docs/screenshots/dark/` and `docs/screenshots/light/`, including two every-key scenes.

## 2026-11-30 — User decisions: themes, key display, shortcut manager, directory

- **D13 decided:** one keycap row when Windows and macOS (and Linux, if shown) have identical keys; labelled columns only when they differ.
- **D15 decided:** Light, Dark and Auto themes, Auto (follow the OS) by default, plus colour themes.
- **D22 decided:** display mode is configurable; shortcuts only by default, "all keys" shows every key press including typing.
- **D23 decided:** a Shortcut Manager to view, search and edit Windows and macOS shortcuts per app, for every key.
- **D24 decided:** shortcut directory in three forms: in-app library, folder of pack files, online website.
- **Order:** finish the Photoshop importer (phase 7), then themes and key display (7a), then the Shortcut Manager and directory (7b), then the catalog and website (8).

## 2026-11-30 — Phase 7 (importers) choices

- **`keysOnly` bindings (new in the pack format):** importers emit bindings that change only *this platform's* keys of the lower layer's binding with the same id, keeping its action name, flags and other platforms' keys. With no such id they're added with a name derived from the command (`workbench.action.toggleFullScreen` → "Toggle Full Screen"). Core gained `formatCombo` to write combos back in platform notation for this.
- **Pack ids now use the apps' real ids:** the draft VS Code pack uses VS Code command ids (`workbench.action.showCommands`…), the draft Blender pack uses operator ids (`transform.translate`…), so imports line up with bundled names.
- **VS Code `keybindings.json`:** read with Microsoft's `jsonc-parser` 3.3.1 (comments, trailing commas). `when` and `args` are ignored; chords (`ctrl+k ctrl+t`) and unknown keys are skipped with an issue. A second key for the same command gets id `command#2`. An unbinding (`-command`) next to a new binding for that command is ignored (the new key wins); an unbinding alone removes the binding, on every platform (approximation).
- **Blender keymap export (.py):** only the `keyconfig_data` literal is read, by a Python-literal parser that rejects anything else, so nothing in the file can run. Keyboard PRESS/CLICK items only; keymaps limited to Window, Screen, Frames, Object Mode, Object Non-modal, Mesh, 3D View, 3D View Generic; first occurrence of each operator and combo wins; limited to the bundled pack's operator ids when importing. `ctrl` is Control on every OS (⌃ on macOS); `oskey` is Cmd/Win/Super.
- **Import sources:** VS Code's `keybindings.json` is found automatically per OS; anything else is picked from the tray (**Import shortcuts…**). Hand-picked imports are remembered in `userData/imported/imports.json` with a cached copy, so they survive the source file moving; a new import for the same app replaces the old one.
- **Live updates:** source folders are watched (editors often replace files on save), debounced 300 ms; a change re-imports, rebuilds the merged pack and the current lookup, without restart. A folder that doesn't exist at start (VS Code not installed) isn't watched until restart.
- **Photoshop Summarize import is parked (no Photoshop on the main dev machine, 30 Nov):** pick it up on a machine with Photoshop: save Edit › Keyboard Shortcuts › Summarize to `packages/importers/tests/fixtures/photoshop/summary.htm`, then build the parser against it.
- **Photoshop Summarize import is pending a real export:** its HTML format must be checked on a real install before writing the parser (PLAN §6.3). `.htm` files are recognised and answered with that message for now.

## 2026-11-30 — Research: shortcut overlays in Photoshop tutorials

Watched parts of a recent PiXimperfect video ("Can I Make GTA Posters without AI?", Nov 2026). Its shortcut cards: an icon tile for the tool on the left, the action name large ("Invert", "Split the Blend If Slider"), and one smaller line with inline platform labels ("Windows Ctrl + I · Mac ⌘ + I"); dark translucent rounded card placed bottom-left beside the webcam bubble; modifier+mouse actions shown ("Windows Alt" for Alt+drag on Blend If). Only dark cards were seen; the cards look edited in, so they may be added in post-production rather than by a live tool. These became proposals D15–D21 in docs/PLAN.md §3 (themes, action-first layout, icon packs, position presets, earlier settings window, mouse modifiers, stacking and app bundle). nKeys takes the ideas, not the look: our own visual design and icons, no copied branding.

## 2026-11-30 — Phase 6 (active app + packs) choices

- **get-windows 10.0.0 (MIT)** detects the focused app: a prebuilt N-API addon on Windows (downloaded from the project's GitHub Releases by `node-pre-gyp` at install; missing binary means "no window", not a crash), a bundled helper on macOS, `xprop` on Linux X11. Loaded lazily. On macOS it runs with `accessibilityPermission: false, screenRecordingPermission: false`: nKeys needs only the bundle id, never window titles. Packaging (phase 10) must unpack its binaries from asar.
- **Identity:** exe name (Windows), bundle id (macOS), WM_CLASS (Linux) plus process id. Window titles are dropped immediately and never logged.
- **Polling:** every 500 ms after the previous lookup finishes (lookups never overlap), only while the hook runs. A lookup error is logged once per distinct message and polling continues.
- **Selection:** automatic by default. nKeys' own windows and failed lookups keep the previous pack, so opening the tray menu doesn't flicker. An app without a pack shows keycaps only.
- **Tray (early, minimal):** status, which pack is labelling shortcuts, a "Shortcut pack" submenu (Automatic, each pack with drafts marked, None), and Quit. The icon is drawn in code (keycap outline; template image on macOS) until real icons arrive with packaging. Phase 9 adds pause, display picker and settings.
- **Flags:** `--pack` now pins (`--pack=<app id>`, `--pack=none`, `--pack=auto` = default).
- **`--diagnostics`:** logs counts only every 5 s (key events received, card updates sent, hook state, current pack), never which keys. Added while chasing a "no cards" report: the hook was fine (a plain-Node probe and the live counts both saw events); the first test most likely typed before nKeys was listening or into an elevated app.
- **Manual checks passed (Windows, 2026-11-30):** labels switch between Photoshop and VS Code, keycaps only in other apps, tray pinning and Quit. Still to run on macOS and Linux X11.

## 2026-11-30 — Phase 5 (badges) choices

- **Overlay config** (`src/shared/config.ts`): columns, hold, fade, enter, card limit and app name, sent main → renderer over a second IPC channel. Until the settings window (phase 9) it comes from flags: `--columns=win,mac,linux` and `--show-app`. Untrusted values are clamped (hold 0.5–10 s, fade ≤ 2 s, 1–5 cards).
- **Linux column (D13):** off by default; when on, it is hidden on any card where it matches Windows, so it only appears when Linux really differs (e.g. VS Code Format Document: Ctrl+Shift+I).
- **Renderer split:** `renderer/cards.ts` holds the card view, DOM building (textContent only, plus an `aria-label` per card) and the stack with its timers; `overlay.ts` only wires IPC. Tested in happy-dom with fake timers: 2 s hold, 300 ms fade, refresh on update, held until release, newest at the bottom, three-card limit, config changes and markup-in-labels.
- **Long action names** are truncated with an ellipsis; cards never exceed the overlay width.
- **Demo now switches to VS Code** after the Photoshop scenes (Format Document, Toggle Terminal) to show per-platform keys and the Linux column. `npm run screenshots` captures with all three columns enabled.
- **Tests get their own tsconfig** (`tsconfig.test.json`, Node + DOM types) so renderer code can be tested without adding DOM types to the main process.
- **Dev-only renderer log:** renderer warnings and errors are forwarded to the terminal when running from source.
- **One flaky capture:** the first screenshot run after this change showed empty scenes after the Space hold. Two reruns were identical and correct, with no renderer errors; watch for it if it recurs.
- **Manual check passed (Windows, 2026-11-30):** hold, fade, stacking, ×N, held border and labels in all three columns, watching the live demo.

## 2026-11-30 — Phase 4 (keyboard hook) choices

- **Pinned pack until phase 6:** live mode labels every shortcut with the Photoshop pack. `--pack=<app id>` picks another bundled pack, `--pack=none` shows keycaps only (e.g. `npm run dev -w @nkeys/desktop -- -- --pack=microsoft.vscode`). Phase 6 replaces this with focused-app detection.
- **Keycode table check:** `packages/desktop/tests/uiohookKeys.test.ts` compares core's copy with `UiohookKey` at compile time (literal types, works on every CI runner) and at runtime where the native module loads (covers the 11 computed numpad codes). Both pass on Windows.
- **Hook loads lazily** (`import('uiohook-napi')` inside `start()`), so a missing or broken native binary becomes a guidance dialog, not a startup crash.
- **Event time** comes from `performance.now()` in the main process rather than uiohook's own timestamp, which differs by OS.
- **macOS:** if Accessibility isn't granted, nKeys shows guidance (also naming Input Monitoring and, from source, the terminal app), triggers the system prompt, and starts the hook as soon as access appears (checked every 2 s). If `start()` still fails, a second dialog points at Input Monitoring.
- **Linux Wayland:** a notice explains the limit; with XWayland present nKeys still starts (X11 apps only), without it it stops there.
- **Silent-hook hint:** if no key event arrives within 30 s, one log line suggests checking permissions. Only "any event yet" is tracked, never which keys.
- **Resets:** lock, unlock, suspend and resume reset held keys. The hook stops on quit and on Ctrl+C (SIGINT/SIGTERM).
- **Not yet:** "restart hook" and pause live in the tray (phase 9).
- **Manual checks passed (Windows, 2026-11-30):** shortcuts with Photoshop focused, typing in text fields, no stuck modifier after lock/unlock. Still to run on macOS (including the permission flow) and Linux X11.

## 2026-11-30 — Phase 3 (overlay window) choices

- **Overlay is 900 × 280, not ~220.** Three stacked cards need about 270 px; at 220 the oldest card was clipped (seen in the first demo screenshots).
- **Basic badge cards arrived early.** Demo mode needs something to draw, so phase 3 renders cards with the enter/hold/fade timings, ×N counter, held border and the three-card limit. Phase 5 still owns polish, the columns setting and the remaining badge checks.
- **Columns:** Windows + macOS by default (D13). Linux appears only when requested (`?columns=win,mac,linux` for now; a setting in phase 9) and is hidden when identical to Windows.
- **Demo mode** (`npm run demo`) replays a scripted Photoshop session through the real core engine and bundled packs: Ctrl/⌘+J, Ctrl/⌘+T, `]` auto-repeat ×3, Shift+`]`, Space held, Ctrl/⌘+Alt/⌥+G, and an unknown Ctrl/⌘+Q.
- **Screenshots** (`npm run screenshots`) run the demo once, capture the overlay window at each scene into `docs/screenshots/` on a stand-in desktop gradient (screenshot mode only), then quit. Only the overlay window is captured, never the user's screen.
- **No tray yet:** quit the dev app with Ctrl+C in its terminal until the tray arrives in phase 9.
- **Manual checks passed (Windows, 2026-11-30):** click-through, no focus steal, bottom-centre placement, display changes and screen recording. Still to repeat on macOS and Linux X11.

## 2026-11-30 — Phase 2 (catalog) choices

- **Removal entries (new in the schema):** a higher layer can delete a lower one's shortcut with `{ "id": "…", "remove": true }` or `{ "keys": "…", "remove": true }`, e.g. a user hiding a wrong catalog entry.
- **"Same keys" for merging** means the same combo on every desktop platform (`Mod+T` equals `{ win: "Ctrl+T", mac: "Cmd+T", linux: "Ctrl+T" }`). A partial overlap (same combo on one platform only) keeps both entries; the core lookup then lets the later layer win on that platform.
- **`singleKeys`:** absent means use the defaults (Space, Tab, F, [, ]); an empty list means no single keys (VS Code). The highest layer that sets it wins.
- **App match lists are merged** across layers (a user pack can add `Photoshop Beta.exe`); the display name comes from the highest layer.
- **`unverified: true`** on a binding is a review flag for catalog maintainers; it's dropped when merging. Photoshop entries the v1 plan marked "Confirm" carry it.
- **`draft: true`** marks a pack not yet checked against vendor docs. Illustrator, VS Code, Blender and Figma (D11) are drafts written from general knowledge; check them before release. A merged pack is a draft only if every layer is.
- **App ids** are lower-case dotted names (`adobe.photoshop`).
- **Blender's Space** is Play Animation without hold, so it overrides the default Space hold.
- **To verify on real installs:** macOS bundle ids for Figma (`com.figma.Desktop`) and Blender (`org.blenderfoundation.blender`), Linux WM_CLASS for VS Code (`code`) and Blender (`Blender`), and Blender's macOS modifier for Loop Cut.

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
