# Photoshop Keystroke Visualizer: Build Plan

Nov 29, 2026 · @Nikhil Yeli

## Summary and scope

Build an Electron and TypeScript overlay in seven phases, with the key logic written and tested before any window or hook. No app code exists yet. Review the decisions below, then hand this plan to Claude Code.

| Requirement | Planned answer | Phase |
| --- | --- | --- |
| 1. Frameless, transparent, always-on-top, click-through, bottom-centre | One non-focusable `BrowserWindow` on the chosen display | 2 |
| 2. Global shortcuts only, plus whitelisted single keys | `uiohook-napi` feeding a pure, tested classifier | 1, 3 |
| 3. Dark animated keycaps that fade after 2 s | Plain DOM and CSS transitions | 4 |
| 4. Windows and macOS versions side by side | Platform-neutral modifiers, rendered twice | 1, 4 |
| 5. `shortcuts.json` with action names | Bundled table plus an optional user override | 1 |

| Package | Latest on npm, 29 Nov 2026 | Note |
| --- | --- | --- |
| `electron` | 45.5.0 | Needs Node 22.12 or later |
| `uiohook-napi` | 1.5.5 | Ships prebuilt binaries for Windows, macOS and Linux (x64 and arm64) |
| `electron-vite` | 6.0.0 | Accepts Vite 6, 7 or 8 |
| `electron-builder` | 26.18.0 | Installers |
| `vitest` | 5.1.2 | Unit tests |

Pin exact versions and commit `package-lock.json`. Let the scaffold choose the TypeScript version; TypeScript 7 is new, so confirm the tooling accepts it before upgrading.

## Decisions to review

Seven points in the brief need a choice. The plan assumes each recommended default until you change it.

| # | Question | Recommended default | Your call |
| --- | --- | --- | --- |
| D1 | Shift plus a letter is ordinary typing. Show it? | Show Shift + printable key only if it is in `shortcuts.json` (e.g. Shift+\[ ). Shift with F-keys, Tab or arrows always shows. | Open |
| D2 | `F`, `[`, `]`, Space and Tab also occur while typing. | Suppress them during a typing burst: two or more other printable keys within 1 s, so B then \] still shows. Pause with Ctrl+Alt+Shift+F12. A word starting with F can still show. | Open |
| D3 | Angular, React or neither for the overlay? | Neither. Plain TypeScript and CSS is enough for one small view. | Open |
| D4 | Which platforms are supported? | Windows and macOS. Linux on X11 is best effort. | Open |
| D5 | Which keyboard layouts? | US QWERTY in v1. Others later. | Open |
| D6 | Code signing? | Unsigned local builds for v1. Sign before sharing installers. | Open |
| D7 | Mac Control and the Windows key have no direct twin. | Show the key on its own platform side and a dash on the other. | Open |

### Additions beyond the brief

| Addition | Why it helps | Proposed for | Your call |
| --- | --- | --- | --- |
| Tray menu: pause, display picker, quit | A click-through frameless window cannot be closed by clicking | v1 | Open |
| Repeat counter (`]` ×5) and held state for Space | Keeps the screen calm during brush resizing and panning | v1 | Open |
| Demo mode that replays sample shortcuts | Tune visuals and check recordings without the keyboard hook | v1 | Open |
| Modifier plus mouse: Alt-click, Alt+right-drag, Alt+scroll | Common in Photoshop lessons and missed by a keys-only tool | v1.1 | Open |
| Show badges only while Photoshop is focused | Hides shortcuts from other apps; needs another native dependency | Later | Open |
| Settings window for size, position and duration | Avoids editing a config file | Later | Open |

## Architecture and project layout

The main process owns the hook and all decisions; the renderer only draws what it receives. Everything in `src/core` is free of Electron and native imports, so it can be tested on any machine.

&#91;embedded content: data flow from keyboard hook to overlay\]

```text
ps-keyviz/
  CLAUDE.md
  docs/PLAN.md
  package.json
  electron.vite.config.ts
  electron-builder.yml
  resources/              tray icons
  src/
    core/                 pure TypeScript, no side effects
      types.ts            KeyEvent, Combo, BadgeModel
      keymap.ts           uiohook keycode to key name
      tracker.ts          held keys, repeats, reset
      classify.ts         show or ignore
      translate.ts        Windows and macOS labels
      lookup.ts           load, validate, match shortcuts
    data/shortcuts.json
    main/
      index.ts            app lifecycle, single instance
      overlayWindow.ts    window options and positioning
      hook.ts             uiohook start, stop, forwarding
      permissions.ts      macOS and Wayland checks
      tray.ts
      settings.ts         JSON file in userData
    preload/index.ts      contextBridge: onBadge only
    renderer/             index.html, overlay.ts, overlay.css
  tests/                  one test file per core module
```

- Renderer runs with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, and a strict content security policy.
- The single IPC message is a `BadgeModel`: `id`, `windows[]`, `mac[]`, `action?`, `repeat`, `held`.
- Keystrokes are never logged, saved or sent over the network. Only combos that pass the classifier reach the renderer. `keymap.ts` holds its own copy of the keycode numbers, with a main-process test comparing them to `UiohookKey`.

## Behaviour spec

### Overlay window

- Options: `frame: false`, `transparent: true`, `resizable: false`, `movable: false`, `focusable: false`, `skipTaskbar: true`, `hasShadow: false`, `show: false`.
- After creation: `setIgnoreMouseEvents(true)`, `setAlwaysOnTop(true, 'screen-saver')`, then `showInactive()`.
- macOS: `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`. Check the Dock and app switcher behaviour this causes.
- Size about 900 × 220. Centre horizontally in the display's `workArea`, 24 px above its bottom edge.
- Reposition when displays are added, removed or change metrics.
- Do not call `setContentProtection`; it would hide the overlay from recordings.

### Which keys show

| Input | Result |
| --- | --- |
| Ctrl, Cmd or Alt + any non-modifier key | Show |
| Shift + F-key, Tab, arrows or other non-printing key | Show |
| Shift + printable key | Show only if listed in `shortcuts.json` (D1) |
| `Space`, `Tab`, `F`, `[`, `]` alone | Show, unless in a typing burst (D2) |
| Modifier alone, or any other single key | Ignore |
| AltGr typing (right Alt with left Ctrl on Windows) | Ignore; a setting turns this rule off |
| Held key auto-repeat | `[`, `]` and arrows count up; others show once |
| Same combo pressed again while visible | Refresh the card and its timer, add ×N |
| Space held | Stay visible until release, then start the 2 s timer |

Track left and right modifiers from their own keydown and keyup events. Clear all held state on screen lock, unlock, suspend and resume, so a missed keyup cannot leave a modifier stuck.

### Windows and macOS translation

The capturing machine's keys map to neutral names, which are then rendered for both sides. Linux maps like Windows.

| Neutral | Captured on Windows | Captured on macOS | Windows badge | macOS badge |
| --- | --- | --- | --- | --- |
| `Mod` | Ctrl | Command | Ctrl | ⌘ |
| `Alt` | Alt | Option | Alt | ⌥ |
| `Shift` | Shift | Shift | Shift | ⇧ |
| `MacCtrl` | none | Control | – | ⌃ |
| `Win` | Windows key | none | ⊞ | – |
| `Backspace` | Backspace | Delete | Backspace | ⌫ |
| `Enter` | Enter | Return | Enter | ↩ |

Order modifiers as Ctrl, Alt, Shift on Windows and ⌃ ⌥ ⇧ ⌘ on macOS.

### Badges

- One card per combo: Windows keycaps, a divider, macOS keycaps, and the action name beneath. Unknown combos show keycaps only.
- Enter in 140 ms (opacity and a small upward slide). Hold 2 s from the last press, fade over 300 ms, then remove.
- Stack at most three cards, newest at the bottom.
- Near-opaque dark cards with a light border. Do not rely on CSS blur to blur the desktop behind the window.
- Animate only `transform` and `opacity`, respect `prefers-reduced-motion`, and write labels with `textContent`.

### shortcuts.json

`Mod` lets one entry serve both platforms. An entry may add a `mac` or `win` combo where the two differ. A user file in `userData` overrides the bundled one; invalid entries are skipped with a warning.

Key names follow `UiohookKey` (`BracketLeft`, `BracketRight`, `Space`). The `Mod+J` entry covers the brief's `Ctrl+J` and its macOS twin.

```json
{
  "version": 1,
  "shortcuts": [
    { "keys": "Mod+J", "action": "Duplicate Layer" },
    { "keys": "Mod+T", "action": "Free Transform" },
    { "keys": "Shift+BracketRight", "action": "Increase Brush Hardness" },
    { "keys": "Space", "action": "Hand Tool (hold)" }
  ]
}
```

Starter set. "Adobe excerpt" means the pairing appeared in search excerpts of an Adobe page. "Confirm" means it is from general knowledge; check it in Edit > Keyboard Shortcuts before release.

| Keys | Action label | Check |
| --- | --- | --- |
| Mod+J | Duplicate Layer (New Layer via Copy) | [Adobe excerpt](https://helpx.adobe.com/content/dam/help/en/photoshop/using/default-keyboard-shortcuts/photoshop-keyboard-shortcuts.pdf) |
| Mod+Shift+J | New Layer via Cut | Adobe excerpt, same PDF |
| Mod+T | Free Transform | [Adobe excerpt](https://helpx.adobe.com/photoshop/using/free-transformations-images-shapes-paths.html) |
| Mod+D | Deselect | Adobe excerpt, shortcuts PDF |
| `[` / `]` | Decrease / Increase Brush Size | Adobe excerpt, shortcuts PDF |
| Shift+`[` / `]` | Decrease / Increase Brush Hardness | Adobe excerpt, shortcuts PDF |
| Mod+E / Mod+Shift+E | Merge Down / Merge Visible | [Adobe excerpt](https://helpx.adobe.com/photoshop/desktop/create-manage-layers/get-started-layers/merge-and-stamp-layers.html) |
| Mod+Shift+C | Copy Merged | [Adobe excerpt](https://helpx.adobe.com/photoshop/desktop/create-manage-layers/create-layer-compositions/copy-and-paste-layers.html) |
| Mod+Shift+D | Reselect | [Adobe excerpt, older PDF](https://helpx.adobe.com/content/dam/help/attachments/PhotoshopCC-KBSC.pdf) |
| Mod+L / Mod+U | Levels / Hue/Saturation | Adobe excerpt, older PDF |
| Mod+G / Mod+Shift+G / Mod+Alt+G | Group / Ungroup / Clipping Mask | [Adobe excerpt, web version](https://helpx.adobe.com/photoshop/web/get-set-up/preferences-and-settings/keyboard-shortcuts.html) |
| Mod+Z / Mod+Shift+Z | Undo / Redo | Confirm |
| Mod+A / Mod+Shift+I | Select All / Inverse Selection | Confirm |
| Mod+M / Mod+I / Mod+Shift+U | Curves / Invert / Desaturate | Confirm |
| Mod+S / Mod+Shift+N | Save / New Layer | Confirm |
| Mod+0 / Mod+1 | Fit on Screen / 100% | Confirm |
| Alt+Backspace / Mod+Backspace | Fill Foreground / Background | Confirm |
| Mod+Alt+Shift+E | Stamp Visible | Confirm |
| F / Tab / Space | Screen Mode / Toggle Panels / Hand Tool | Confirm |

## Build phases and acceptance checks

Finish and commit each phase only when its check passes. "You" marks checks that need a person at a real desktop.

| Phase | Build | Done when | Checked by |
| --- | --- | --- | --- |
| 0. Scaffold | electron-vite TypeScript project, Vitest, lint, pinned versions | `npm run dev`, `npm test`, `npm run typecheck` and `npm run build` succeed | Claude Code |
| 1. Core logic | All `src/core` modules and `shortcuts.json`, tests first | Every row of the key and translation tables has a passing test, including AltGr, repeats and state reset | Claude Code |
| 2. Overlay window | Window, positioning, display changes | Clicks reach the app underneath; focus never moves; bottom-centre on each display | You |
| 3. Hook and permissions | `uiohook-napi`, permission checks, clean stop on quit | Shortcuts arrive while Photoshop is focused; missing macOS permission shows guidance, not a crash | You |
| 4. Badges | Cards, transitions, stacking, demo mode | Demo mode shows 2 s hold, fade and stacking; side-by-side labels are correct | Both |
| 5. Tray and settings | Pause, display picker, quit, pause hotkey, saved settings | Pause stops all badges; settings survive a restart | Both |
| 6. Packaging | electron-builder: NSIS for Windows, DMG for macOS; unpack the native module from asar | The installed app starts the hook on a clean Windows and Mac user | You |

Build each installer on its own operating system.

### Manual test pass before release

- [ ] Windows and macOS: Photoshop windowed, maximised and full screen
- [ ] Two displays with different scaling
- [ ] Typing in the Text tool and layer names produces no unwanted cards beyond the D2 limit
- [ ] Lock and unlock mid-shortcut leaves no stuck modifier
- [ ] Screen recording contains the overlay
- [ ] Idle CPU is near zero while moving the mouse

## Platform limits and risks

The biggest risks are macOS permissions and recording setup, so test both early.

| Area | Risk | Plan response |
| --- | --- | --- |
| Recording | Capturing only the Photoshop window is likely to leave out a separate overlay window | Record the whole display; test in your recorder during phase 2 |
| macOS permission | The hook refuses to start without Accessibility access ([fork notes](https://github.com/valis-so/uiohook-napi)); some versions also need Input Monitoring ([report](https://github.com/DevineDevelopers/munder-difflin/issues/15)) | Check `isTrustedAccessibilityClient` before `start()`, explain, link to Settings, wrap `start()` in try/catch |
| macOS rebuilds | Unsigned or re-signed builds may need permission granted again; in development the terminal or Electron may be the app to allow | Document in the README; sign later (D6) |
| Hook startup | A fork publishes a [startup-handshake fix](https://github.com/valis-so/uiohook-napi) that was proposed upstream as PR #66 | If `start()` hangs, review that fix before switching packages |
| Windows privileges | A non-elevated app may not receive keys from Photoshop run as administrator ([UIAccess and input](https://learn.microsoft.com/cs-cz/archive/blogs/winsdk/setwindowhookex-api-with-wh_journalrecord-this-api-fails-with-access-denied-error-5)) | Run both at the same level; note it in the README |
| Windows hook timing | Windows can [drop a slow low-level hook](https://blogs.msdn.microsoft.com/alejacma/2010/10/14/global-hooks-getting-lost-on-windows-7) | Keep the event handler tiny; offer "restart hook" in the tray |
| Keyboard layout | In the library source, Windows maps virtual key codes and macOS maps hardware key positions, so non-QWERTY labels can differ | US QWERTY in v1 (D5) |
| Linux | Global hooks do not work on [native Wayland](https://github.com/lacymorrow/xover/pull/61) | Detect Wayland and show a notice; X11 only |
| Electron version | Older releases could [throttle windows under a transparent overlay](https://releases.electronjs.org/pr/52365) on macOS; fixed from 42.8.0 | Stay on 45.x |
| macOS system keys | Command+Space and Command+Tab belong to the system | They may show as badges; allow an ignore list |

Most linked reports and Adobe pages were read as search excerpts, not full pages. Treat each as a lead to confirm on real hardware.

## Claude Code handoff

Move two files to the other machine, start in plan mode, and build one phase at a time.

### 1. Prepare the machine

- Install Git and Node.js 22.12 or later.
- Have a Pro, Max, Team, Enterprise or Console account; the free plan does not include Claude Code ([setup guide](https://code.claude.com/docs/en/setup.md)).
- Install Claude Code, then run `claude --version`.

```bash
# macOS, Linux, WSL
curl -fsSL https://claude.ai/install.sh | bash
```

```powershell
# Windows PowerShell
irm https://claude.ai/install.ps1 | iex
```

On Windows, run the project natively, not in WSL, so the hook and overlay use the Windows desktop.

### 2. Create the project folder

1. Settle the decisions above and edit the plan to match.
2. Export this doc as Markdown and save it as `ps-keyviz/docs/PLAN.md`.
3. Save the block below as `ps-keyviz/CLAUDE.md`.
4. Run `git init`, commit both files, and push or copy the folder across.

```markdown
# ps-keyviz

Electron keystroke overlay for Photoshop tutorials. Full spec: @docs/PLAN.md

## Rules
- Build one phase from the plan at a time. Stop after its acceptance check.
- Write tests before code in src/core. src/core imports no Electron or native modules.
- Never log, store or transmit keystrokes. No network calls.
- Renderer: contextIsolation and sandbox on, nodeIntegration off.
- Pin exact dependency versions and commit package-lock.json.
- A decision marked Change overrides its default. Ask if a Change has no replacement.
- If the plan and a library's real behaviour disagree, say so before working around it.
- For checks that need a person, list the steps and wait. Do not report them as passed.

## Commands (create in phase 0, keep current)
npm run dev | npm test | npm run typecheck | npm run build
```

### 3. Run it

```bash
cd ps-keyviz
claude --permission-mode plan
```

First prompt:

```text
Read docs/PLAN.md. Check the pinned versions and Electron and uiohook-napi APIs
against what is installable on this machine. List anything wrong or unclear,
then propose the steps for phases 0 and 1 only. Do not edit files yet.
```

After approving, use this for each later phase:

```text
Implement phase N from docs/PLAN.md. Run its automated checks, list the manual
checks I need to do, update the README, and commit. Stop there.
```

Claude Code can verify phases 0 and 1 on its own. Permission prompts, click-through, full-screen behaviour and recordings need you on a Windows machine and a Mac.
