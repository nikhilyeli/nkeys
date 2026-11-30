import { loadBundledPacks, PackStore, shortcutsOf, type Pack } from '@nkeys/catalog';
import { Engine, KEYCODES, type DisplayMode, type KeyName, type Platform, type PointerSignal, type RawMouseEvent } from '@nkeys/core';
import { app, dialog, ipcMain, net, powerMonitor, screen, shell, type BrowserWindow } from 'electron';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  ACCENTS,
  APPEARANCE_KEYS,
  DEFAULT_OVERLAY_CONFIG,
  MOUSE_RING_MODES,
  THEMES,
  parseColumns,
  sanitizeConfig,
  sanitizeOverlayPatch,
  type Accent,
  type MouseRingMode,
  type OverlayConfig,
  type Theme,
} from '../shared/config';
import { IPC } from '../shared/ipc';
import { sanitizeEdit, type EditOutcome, type ManagerLook } from '../shared/managerTypes';
import { ActiveAppWatcher } from './activeApp';
import { CatalogUpdater, DEFAULT_CATALOG_URL } from './catalogUpdater';
import { startDemo } from './demo';
import { FileWatcher, FolderWatcher, nodeIo } from './fileWatcher';
import { detectForeground } from './foreground';
import { KeyboardHook } from './hook';
import { ImportManager, defaultImportSources } from './imports';
import { LiveSession } from './liveSession';
import { watchStickyKeys } from './stickyKeys';
import { buildManagerApps } from './managerModel';
import { ManagerWindow } from './managerWindow';
import { Overlay } from './overlayWindow';
import { PackSelector, type PackChoice } from './packSelector';
import { PointerWindow, type PointerWindowOptions } from './pointerWindow';
import { DEFAULT_SETTINGS, SettingsStore, effectiveSettings, withoutOverride, type Settings, type SettingsOverrides } from './settings';
import { accessibilityTrusted, showGuidance, waitForAccessibility } from './permissions';
import { guidanceFor, hookPreflight } from './preflight';
import { AppTray } from './tray';
import type { TrayPack } from './trayMenu';
import { UserPacks } from './userPacks';

function currentPlatform(): Platform {
  if (process.platform === 'win32') return 'win';
  if (process.platform === 'darwin') return 'mac';
  return 'linux';
}

interface Flags {
  readonly demo: boolean;
  /** Write one PNG per demo scene to this folder, then quit. */
  readonly screenshotsDir: string | undefined;
  /**
   * Per-session overrides of the saved settings: --pack=<id|none|auto>, --columns=win,mac,linux, --show-app,
   * --theme=auto|light|dark, --accent=<preset>, --all-keys, --mouse-ring=off|clicks|always, --mouse-widget.
   */
  readonly overrides: SettingsOverrides;
  /** `--diagnostics`: log event and card counts (never which keys) every 5 s. */
  readonly diagnostics: boolean;
  /** `--manager-shots=<dir>`: development only, capture the Shortcut Manager window, then quit. */
  readonly managerShots: string | undefined;
  /** `--catalog-url=https://…/index.json`: download the catalog from somewhere else (testing). */
  readonly catalogUrl: string;
  /** Demo/screenshots only: replay as if on this platform (`--demo-platform=mac|linux|win`). */
  readonly demoPlatform: Platform | undefined;
  /** Screenshots only: stand-in desktop behind the overlay (`--backdrop=mac|linux`). */
  readonly backdrop: string;
}

function parseFlags(argv: readonly string[]): Flags {
  const value = (name: string): string | undefined => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const shots = value('screenshots');
  const pack = value('pack');
  const columns = parseColumns(value('columns') ?? '');
  return {
    demo: argv.includes('--demo') || shots !== undefined,
    screenshotsDir: shots ? resolve(process.cwd(), shots) : undefined,
    overrides: {
      ...(pack === undefined ? {} : { pack: pack === 'auto' ? { mode: 'auto' as const } : { mode: 'pinned' as const, packId: pack === 'none' ? null : pack } }),
      ...(argv.includes('--all-keys') ? { displayMode: 'all' as const } : {}),
      overlay: {
        ...(columns ? { columns } : {}),
        ...(argv.includes('--show-app') ? { showApp: true } : {}),
        ...((THEMES as readonly string[]).includes(value('theme') ?? '') ? { theme: value('theme') as Theme } : {}),
        ...((ACCENTS as readonly string[]).includes(value('accent') ?? '') ? { accent: value('accent') as Accent } : {}),
        ...((MOUSE_RING_MODES as readonly string[]).includes(value('mouse-ring') ?? '') ? { mouseRing: value('mouse-ring') as MouseRingMode } : {}),
        ...(argv.includes('--mouse-widget') ? { mouseWidget: true } : {}),
      },
    },
    diagnostics: argv.includes('--diagnostics'),
    managerShots: value('manager-shots') ? resolve(process.cwd(), value('manager-shots') ?? '') : undefined,
    catalogUrl: value('catalog-url')?.startsWith('https://') ? (value('catalog-url') ?? DEFAULT_CATALOG_URL) : DEFAULT_CATALOG_URL,
    demoPlatform: (['win', 'mac', 'linux'] as const).find((p) => p === value('demo-platform')),
    backdrop: value('backdrop') === 'mac' || value('backdrop') === 'linux' ? (value('backdrop') ?? '1') : '1',
  };
}

/**
 * Mouse ring and widget (D27). The ring window exists only while the ring is on; the widget in the overlay gets
 * the same signals when it is on.
 */
class PointerHost {
  readonly #overlay: Overlay;
  readonly #options: PointerWindowOptions;
  #win: PointerWindow | undefined;
  #config: OverlayConfig | undefined;

  constructor(overlay: Overlay, options: PointerWindowOptions) {
    this.#overlay = overlay;
    this.#options = options;
  }

  get window(): BrowserWindow | undefined {
    return this.#win?.window;
  }

  apply(config: OverlayConfig): void {
    this.#config = config;
    if (config.mouseRing === 'off') {
      this.#win?.destroy();
      this.#win = undefined;
      return;
    }
    if (this.#win) {
      this.#win.sendConfig(config);
      return;
    }
    const win = new PointerWindow(this.#options);
    this.#win = win;
    void win.ready.then(() => {
      if (this.#config && this.#win === win) win.sendConfig(this.#config);
    });
  }

  /** Resolves once the ring window (if any) has loaded. */
  async ready(): Promise<void> {
    await this.#win?.ready;
  }

  signal(signal: PointerSignal): void {
    this.#win?.signal(signal);
    if (this.#config?.mouseWidget) this.#overlay.sendPointer(signal);
  }

  moved(): void {
    this.#win?.moved();
  }

  placeAt(x: number, y: number): void {
    this.#win?.placeAt(x, y);
  }

  reset(): void {
    this.#win?.reset();
  }
}

/** Saved settings plus per-session overrides; tray changes are saved and win over overrides. */
interface Prefs {
  current(): Settings;
  update(change: { overlay?: Partial<OverlayConfig>; displayMode?: DisplayMode; pack?: PackChoice; catalog?: { enabled: boolean } }): void;
}

function createPrefs(saved: Settings, overrides: SettingsOverrides, store: SettingsStore | undefined, apply: (s: Settings) => void): Prefs {
  let base = saved;
  let over = overrides;
  return {
    current: () => effectiveSettings(base, over),
    update(change) {
      for (const key of Object.keys(change.overlay ?? {}) as (keyof OverlayConfig)[]) over = withoutOverride(over, key);
      if (change.displayMode) over = withoutOverride(over, 'displayMode');
      if (change.pack) over = withoutOverride(over, 'pack');
      base = {
        ...base,
        overlay: sanitizeConfig({ ...base.overlay, ...change.overlay }),
        ...(change.displayMode ? { displayMode: change.displayMode } : {}),
        ...(change.pack ? { pack: change.pack } : {}),
        ...(change.catalog ? { catalog: change.catalog } : {}),
      };
      void store?.save(base).catch((e: unknown) => console.warn(`[settings] could not save: ${String(e)}`));
      apply(effectiveSettings(base, over));
    },
  };
}

/** Preview for the Appearance tab: a few Photoshop shortcuts through the real engine, without the keyboard. */
function showSampleCards(overlay: Overlay, store: PackStore, platform: Platform): void {
  const engine = new Engine({ platform });
  engine.setPack(store.active('adobe.photoshop') ?? null);
  const mod: KeyName = platform === 'mac' ? 'Meta' : 'Ctrl';
  let t = performance.now();
  const key = (type: 'down' | 'up', name: KeyName): void => {
    for (const badge of engine.handle({ type, keycode: KEYCODES[name], time: (t += 40) })) overlay.send(badge);
  };
  const chord = (...names: KeyName[]): void => {
    for (const n of names) key('down', n);
    for (const n of [...names].reverse()) key('up', n);
  };
  chord(mod, 'J');
  chord(mod, 'T');
  key('down', 'BracketRight');
  key('down', 'BracketRight');
  key('down', 'BracketRight');
  key('up', 'BracketRight');
}

function loadStore(): { store: PackStore; bundled: Pack[] } {
  const store = new PackStore();
  const bundled = loadBundledPacks();
  store.setLayer('bundled', bundled.packs);
  for (const issue of bundled.issues) console.warn(`[packs] ${issue.app ?? '?'} ${issue.where}: ${issue.message}`);
  return { store, bundled: bundled.packs };
}

function trayPacks(store: PackStore): TrayPack[] {
  return store
    .appIds()
    .map((id) => store.get(id))
    .filter((p) => p !== undefined)
    .map((p) => ({ id: p.app.id, name: p.app.name, draft: p.draft }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function runDemo(
  overlay: Overlay,
  pointer: PointerHost,
  store: PackStore,
  platform: Platform,
  shotsDir: string | undefined,
  prefs: Prefs,
  onApply: (fn: (s: Settings) => void) => void,
): Promise<void> {
  if (!shotsDir) {
    const tray = new AppTray();
    const refresh = (): void => {
      const s = prefs.current();
      tray.update(
        { mode: 'demo', choice: { mode: 'auto' }, packs: [], status: 'Demo', activeAppName: 'demo packs', displayMode: s.displayMode, theme: s.overlay.theme, accent: s.overlay.accent },
        {
          choose: () => {},
          importFile: () => {},
          openManager: () => {},
          openAppearance: () => {},
          openFolder: () => {},
          setDisplayMode: () => {},
          setTheme: (theme) => prefs.update({ overlay: { theme } }),
          setAccent: (accent) => prefs.update({ overlay: { accent } }),
          checkCatalog: () => {},
          setCatalogEnabled: () => {},
          togglePause: () => {},
          restartHook: () => {},
          quit: () => app.quit(),
        },
      );
    };
    onApply(refresh);
    refresh();
  }
  if (shotsDir) await mkdir(shotsDir, { recursive: true });
  const demo = startDemo({
    platform,
    store,
    send: (badge) => overlay.send(badge),
    pointer: (signal) => pointer.signal(signal),
    placePointer: (x, y) => pointer.placeAt(x, y),
    loop: !shotsDir,
    ...(shotsDir
      ? {
          onShot: async (name: string, target: 'overlay' | 'pointer') => {
            const win = target === 'pointer' ? pointer.window : overlay.window;
            if (!win) return;
            const image = await win.webContents.capturePage();
            const file = join(shotsDir, `${name}.png`);
            await writeFile(file, image.toPNG());
            console.info(`[screenshot] ${file}`);
          },
        }
      : {}),
  });
  console.info(shotsDir ? `Capturing demo screenshots to ${shotsDir}` : 'Demo mode: replaying sample shortcuts. Quit from the tray icon or with Ctrl+C.');
  if (shotsDir) {
    await demo.done;
    app.quit();
  }
}

async function runLive(
  overlay: Overlay,
  pointer: PointerHost,
  store: PackStore,
  bundled: readonly Pack[],
  platform: Platform,
  prefs: Prefs,
  onApply: (fn: (s: Settings) => void) => void,
  diagnostics = false,
  managerShots?: string,
  catalogUrl: string = DEFAULT_CATALOG_URL,
): Promise<void> {
  const choice = prefs.current().pack;
  if (choice.mode === 'pinned' && choice.packId !== null && !store.get(choice.packId)) {
    console.warn(`[packs] unknown pack "${choice.packId}"; showing keycaps without labels`);
  }
  const selector = new PackSelector(store, choice, process.pid);
  const session = new LiveSession({
    platform,
    store,
    packId: selector.current.packId,
    send: (b) => overlay.send(b),
    displayMode: prefs.current().displayMode,
    pointer: (signal) => pointer.signal(signal),
  });
  const hook = new KeyboardHook();
  const tray = new AppTray();
  const packs = trayPacks(store);
  let status = 'Starting';
  let catalogVersion: string | undefined;
  let catalogStatus = '';
  let restartHook: () => Promise<void> = async () => {};

  const refreshTray = (): void => {
    const s = prefs.current();
    tray.update(
      {
        mode: 'live',
        choice: selector.choice,
        packs,
        status,
        activeAppName: selector.current.appName,
        displayMode: s.displayMode,
        theme: s.overlay.theme,
        accent: s.overlay.accent,
        catalog: { enabled: s.catalog.enabled, version: catalogVersion, status: catalogStatus },
        paused: session.paused,
      },
      {
        choose: (next) => {
          applySelection(selector.setChoice(next));
          prefs.update({ pack: next });
        },
        importFile: () => void pickAndImport(),
        openManager: () => manager.open(),
        openAppearance: () => manager.open('appearance'),
        openFolder: () => void shell.openPath(userPacks.dir),
        setDisplayMode: (displayMode) => prefs.update({ displayMode }),
        setTheme: (theme) => prefs.update({ overlay: { theme } }),
        setAccent: (accent) => prefs.update({ overlay: { accent } }),
        checkCatalog: () => void checkCatalog(true),
        setCatalogEnabled: (enabled) => prefs.update({ catalog: { enabled } }),
        togglePause: () => session.setPaused(!session.paused),
        restartHook: () => void restartHook(),
        quit: () => app.quit(),
      },
    );
  };
  onApply((s) => {
    session.setDisplayMode(s.displayMode);
    refreshTray();
    manager.notifyChanged();
  });
  const applySelection = (selection: ReturnType<PackSelector['setChoice']>): void => {
    session.setPack(selection.packId);
    console.info(`[pack] ${selection.appName ?? 'none (keycaps only)'} — ${selection.source}`);
    refreshTray();
  };
  const setStatus = (next: string): void => {
    status = next;
    refreshTray();
  };

  // User layer (D24b): one pack per app in userData/packs, written by the Shortcut Manager or by hand.
  const manager = new ManagerWindow();
  const userPacks = new UserPacks(join(app.getPath('userData'), 'packs'), nodeIo);
  const applyUser = (): void => {
    store.setLayer('user', userPacks.packs());
    session.setPack(selector.current.packId);
    if (userPacks.issues.length) console.warn(`[packs] user folder: ${userPacks.issues.length} entries skipped`);
    manager.notifyChanged();
  };
  const userFolder = new FolderWatcher(userPacks.dir, () => {
    void userPacks.load().then(applyUser);
  });
  await userPacks.load();
  applyUser();
  await userFolder.start();

  // Shortcut Manager IPC: answers only the manager window; edits are validated again here.
  const fromManager = (event: Electron.IpcMainInvokeEvent): void => {
    if (!manager.isSender(event.sender)) throw new Error('Not allowed');
  };
  ipcMain.handle(IPC.managerApps, (event) => {
    fromManager(event);
    return buildManagerApps(store);
  });
  ipcMain.handle(IPC.managerLook, (event): ManagerLook => {
    fromManager(event);
    const o = prefs.current().overlay;
    return { theme: o.theme, accent: o.accent };
  });
  ipcMain.handle(IPC.managerEdit, async (event, appId: unknown, rawEdit: unknown): Promise<EditOutcome> => {
    fromManager(event);
    const pack = typeof appId === 'string' ? store.get(appId) : undefined;
    const edit = sanitizeEdit(rawEdit);
    if (!pack || !edit) return { ok: false, message: 'That change could not be read.' };
    userFolder.ignoreOwnWrite();
    const outcome = await userPacks.edit({ id: pack.app.id, name: pack.app.name }, edit);
    if (outcome.ok) {
      applyUser();
      console.info(`[packs] saved your change to ${pack.app.name}`);
    }
    return outcome;
  });
  ipcMain.handle(IPC.managerOpenFolder, async (event) => {
    fromManager(event);
    await shell.openPath(userPacks.dir);
  });

  // Appearance settings (D25): read, change (validated), reset, and preview with sample cards.
  const displays = (): { id: number; label: string }[] => {
    const primary = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, i) => ({
      id: d.id,
      label: `Display ${i + 1} — ${d.size.width}×${d.size.height}${d.id === primary ? ' (primary)' : ''}`,
    }));
  };
  const settingsView = () => ({ overlay: prefs.current().overlay, displayMode: prefs.current().displayMode, displays: displays() });
  ipcMain.handle(IPC.settingsGet, (event) => {
    fromManager(event);
    return settingsView();
  });
  ipcMain.handle(IPC.settingsUpdate, (event, patch: unknown) => {
    fromManager(event);
    const raw = (typeof patch === 'object' && patch !== null ? patch : {}) as { overlay?: unknown; displayMode?: unknown };
    const overlayPatch = sanitizeOverlayPatch(raw.overlay);
    const displayMode = raw.displayMode === 'all' || raw.displayMode === 'shortcuts' ? raw.displayMode : undefined;
    prefs.update({ overlay: overlayPatch, ...(displayMode ? { displayMode } : {}) });
    return settingsView();
  });
  ipcMain.handle(IPC.settingsReset, (event) => {
    fromManager(event);
    prefs.update({ overlay: Object.fromEntries(APPEARANCE_KEYS.map((k) => [k, DEFAULT_OVERLAY_CONFIG[k]])) as Partial<OverlayConfig> });
    return settingsView();
  });
  ipcMain.handle(IPC.settingsSample, (event) => {
    fromManager(event);
    showSampleCards(overlay, store, platform);
  });

  // Imported layer: apps' own shortcut files (PLAN §6.3), re-read when they change.
  const imports = new ImportManager({
    dir: join(app.getPath('userData'), 'imported'),
    platform,
    io: nodeIo,
    autoSources: defaultImportSources(platform, process.env, homedir()),
    knownIds: (appId) => {
      const pack = bundled.find((p) => p.app.id === appId);
      return pack ? new Set(shortcutsOf(pack).flatMap((b) => (b.id ? [b.id] : []))) : undefined;
    },
  });
  const applyImports = (): void => {
    const packs = imports.packs();
    store.setLayer('imported', packs);
    session.setPack(selector.current.packId); // rebuild the lookup with the new layer
    const summary = packs.map((p) => `${p.app.name} (${p.bindings.length})`).join(', ') || 'none';
    console.info(`[import] imported shortcuts: ${summary}${imports.issues.length ? `; ${imports.issues.length} skipped` : ''}`);
    refreshTray();
    manager.notifyChanged();
  };
  const files = new FileWatcher((path) => {
    void imports.refresh(path).then((ours) => {
      if (ours) applyImports();
    });
  });
  const pickAndImport = async (): Promise<void> => {
    const picked = await dialog.showOpenDialog({
      title: 'Import shortcuts',
      properties: ['openFile'],
      filters: [
        { name: 'Shortcut files (VS Code, Blender)', extensions: ['json', 'jsonc', 'py'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    const path = picked.filePaths[0];
    if (picked.canceled || !path) return;
    const outcome = await imports.importFile(path);
    if (outcome.ok) {
      applyImports();
      files.setPaths(imports.watchedPaths());
      await dialog.showMessageBox({
        type: 'info',
        title: 'Shortcuts imported',
        message: `Imported ${outcome.count} shortcuts for ${outcome.appName}.`,
        detail: outcome.issues.length ? `${outcome.issues.length} entries were skipped (chords or unknown keys).` : 'nKeys will update them when the file changes.',
      });
    } else {
      await dialog.showMessageBox({ type: 'warning', title: 'Import failed', message: outcome.message });
    }
  };
  await imports.load();
  applyImports();
  files.setPaths(imports.watchedPaths());

  // Catalog layer (PLAN §6.4): verified downloads from the public release; the only network use.
  const catalog = new CatalogUpdater({
    dir: join(app.getPath('userData'), 'catalog'),
    indexUrl: catalogUrl,
    io: nodeIo,
    fetch: (url, init) => net.fetch(url, init),
    hash: (text) => createHash('sha256').update(text, 'utf8').digest('hex'),
  });
  const applyCatalog = async (): Promise<void> => {
    const cached = await catalog.loadCached();
    catalogVersion = cached.version;
    store.setLayer('catalog', cached.packs);
    session.setPack(selector.current.packId);
    manager.notifyChanged();
    refreshTray();
  };
  let checking = false;
  const checkCatalog = async (manual: boolean): Promise<void> => {
    if (checking) return;
    checking = true;
    catalogStatus = 'Checking…';
    refreshTray();
    const result = await catalog.check();
    checking = false;
    if (result.status === 'updated') {
      await applyCatalog();
      catalogStatus = `Updated to ${result.version}`;
      console.info(`[catalog] updated to ${result.version} (${result.packs} packs)`);
    } else if (result.status === 'unchanged') {
      catalogStatus = 'Up to date';
    } else {
      catalogStatus = 'Last check failed';
      console.warn(`[catalog] ${result.message}`);
      if (manual) void dialog.showMessageBox({ type: 'warning', title: 'Shortcut updates', message: 'Could not check for shortcut updates.', detail: result.message });
    }
    refreshTray();
  };
  await applyCatalog();
  const maybeCheck = async (): Promise<void> => {
    if (prefs.current().catalog.enabled && (await catalog.isDue())) await checkCatalog(false);
  };
  setTimeout(() => void maybeCheck(), 15_000);
  setInterval(() => void maybeCheck(), 6 * 60 * 60 * 1000);

  if (managerShots) {
    await mkdir(managerShots, { recursive: true });
    manager.open();
    const shots: [string, string | undefined][] = [
      ['manager-all', undefined],
      ['manager-search', "(() => { const s = document.getElementById('search'); s.value = 'undo'; s.dispatchEvent(new Event('input')); })()"],
      ['manager-edit', "(() => { const s = document.getElementById('search'); s.value = ''; s.dispatchEvent(new Event('input')); document.querySelector('button[data-app=\"adobe.photoshop\"]').click(); document.querySelector('tr[data-app]').click(); })()"],
      ['manager-appearance', "document.getElementById('tab-btn-appearance').click()"],
    ];
    for (const [name, script] of shots) {
      const png = await manager.capture(script);
      if (png) {
        await writeFile(join(managerShots, `${name}.png`), png);
        console.info(`[screenshot] ${name}`);
      }
    }
    // A styled overlay, set through the same validated settings path the Appearance tab uses.
    prefs.update({ overlay: { position: 'top-right', scale: 1.25, fontFamily: 'serif', italic: true, textColor: '#ffd166', opacity: 0.8 } });
    await new Promise((r) => setTimeout(r, 400));
    showSampleCards(overlay, store, platform);
    await new Promise((r) => setTimeout(r, 900));
    await writeFile(join(managerShots, 'overlay-styled.png'), (await overlay.window.webContents.capturePage()).toPNG());
    console.info('[screenshot] overlay-styled');
    app.quit();
    return;
  }

  const watcher = new ActiveAppWatcher({
    detect: detectForeground,
    onChange: (app) => {
      const changed = selector.foreground(app);
      if (changed) applySelection(changed);
    },
    onError: (message) => console.warn(`[active-app] ${message}`),
  });

  for (const event of ['lock-screen', 'unlock-screen', 'suspend', 'resume'] as const) {
    powerMonitor.on(event as 'lock-screen', () => session.reset());
  }
  app.on('will-quit', () => {
    userFolder.close();
    manager.close();
    files.close();
    watcher.stop();
    hook.stop();
    tray.destroy();
  });
  refreshTray();

  const preflight = hookPreflight({ platform, env: process.env, accessibilityTrusted: accessibilityTrusted(false) });
  if (preflight.kind === 'mac-permission') {
    setStatus('Waiting for permission');
    accessibilityTrusted(true); // macOS shows its own prompt as well
    void showGuidance(guidanceFor(preflight));
    console.info('Waiting for Accessibility access…');
    await waitForAccessibility();
  } else if (preflight.kind === 'wayland') {
    void showGuidance(guidanceFor(preflight));
    if (!preflight.canTry) {
      setStatus('Not available on Wayland');
      return;
    }
  }

  const onMouse = (event: Omit<RawMouseEvent, 'time'>): void => {
    session.mouse(event);
    if (event.type === 'move' && !session.paused) pointer.moved();
  };
  const result = await hook.start((type, keycode) => session.key(type, keycode), onMouse);
  if (!result.ok) {
    console.error(`[hook] failed to start: ${result.error}`);
    setStatus('Keyboard hook failed');
    void showGuidance(guidanceFor({ kind: 'start-failed', error: result.error, platform }));
    return;
  }

  watcher.start();

  // D26: a modifier tapped with Sticky Keys on waits for the next key, as the OS does.
  watchStickyKeys(platform, (on) => {
    session.setStickyKeys(on);
    console.info(`[sticky keys] ${on ? 'on' : 'off'} in the OS settings`);
  });

  // Phase 9: pause (tray or Ctrl+Alt+Shift+F12) and restarting the hook.
  const listening = preflight.kind === 'wayland' ? 'Listening (XWayland apps only)' : 'Listening';
  session.onPauseChange((paused) => {
    pointer.reset();
    setStatus(paused ? 'Paused' : listening);
    console.info(paused ? '[pause] paused' : '[pause] resumed');
  });
  restartHook = async (): Promise<void> => {
    hook.stop();
    session.reset();
    pointer.reset();
    const again = await hook.start((type, keycode) => session.key(type, keycode), onMouse);
    if (again.ok) {
      setStatus(session.paused ? 'Paused' : listening);
      console.info('[hook] restarted');
    } else {
      setStatus('Keyboard hook failed');
      console.error(`[hook] restart failed: ${again.error}`);
      void showGuidance(guidanceFor({ kind: 'start-failed', error: again.error, platform }));
    }
  };
  if (diagnostics) {
    let last = '';
    setInterval(() => {
      const { keyEvents, badgesSent, mouse, mouseCards } = session.counts;
      const line = `[diagnostics] key events ${keyEvents}, mouse down/up/move/wheel ${mouse.down}/${mouse.up}/${mouse.move}/${mouse.wheel} (${mouseCards} mouse cards), cards sent ${badgesSent}, hook ${hook.running ? 'running' : 'stopped'}, pack ${selector.current.appName ?? 'none'}`;
      if (line !== last) console.info(line);
      last = line;
    }, 5_000);
  }
  setStatus(preflight.kind === 'wayland' ? 'Listening (XWayland apps only)' : 'Listening');
  console.info('Keyboard hook running; packs follow the focused app. Keystrokes are never logged or saved. Quit from the tray icon or with Ctrl+C.');
  // Diagnose a silent hook (e.g. missing macOS Input Monitoring) without recording any keys.
  setTimeout(() => {
    if (!session.receivedAny) console.info('[hook] no key events yet — if you have been typing, check the OS permissions.');
  }, 30_000);
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv);
  const platform = currentPlatform();
  const { store, bundled } = loadStore();

  // Screenshots use defaults (plus flags) so they don't depend on this machine's saved settings.
  const settingsStore =
    flags.screenshotsDir || flags.managerShots ? undefined : new SettingsStore(nodeIo, join(app.getPath('userData'), 'settings.json'));
  const saved = settingsStore ? await settingsStore.load() : DEFAULT_SETTINGS;

  const overlay = new Overlay(flags.screenshotsDir ? { rendererQuery: { backdrop: flags.backdrop } } : {});
  await overlay.ready;
  const pointer = new PointerHost(
    overlay,
    flags.screenshotsDir ? { fixedBounds: { x: 0, y: 0, width: 440, height: 300 }, rendererQuery: { backdrop: flags.backdrop } } : {},
  );
  const listeners: ((s: Settings) => void)[] = [];
  const prefs = createPrefs(saved, flags.overrides, settingsStore, (s) => {
    overlay.sendConfig(s.overlay);
    overlay.applyPlacement(s.overlay);
    pointer.apply(s.overlay);
    for (const l of listeners) l(s);
  });
  overlay.sendConfig(prefs.current().overlay);
  overlay.applyPlacement(prefs.current().overlay);
  pointer.apply(prefs.current().overlay);
  await pointer.ready();
  console.info(`nKeys overlay ready on ${platform} at ${JSON.stringify(overlay.window.getBounds())}`);

  if (flags.demo) await runDemo(overlay, pointer, store, flags.demoPlatform ?? platform, flags.screenshotsDir, prefs, (fn) => listeners.push(fn));
  else await runLive(overlay, pointer, store, bundled, platform, prefs, (fn) => listeners.push(fn), flags.diagnostics, flags.managerShots, flags.catalogUrl);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(main);
  app.on('window-all-closed', () => app.quit());
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.quit());
}
