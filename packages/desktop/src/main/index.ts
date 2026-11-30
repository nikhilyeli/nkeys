import { loadBundledPacks, PackStore, shortcutsOf, type Pack } from '@nkeys/catalog';
import type { Platform } from '@nkeys/core';
import { app, dialog, powerMonitor } from 'electron';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_OVERLAY_CONFIG, parseColumns, type OverlayConfig } from '../shared/config';
import { ActiveAppWatcher } from './activeApp';
import { startDemo } from './demo';
import { FileWatcher, nodeIo } from './fileWatcher';
import { detectForeground } from './foreground';
import { KeyboardHook } from './hook';
import { ImportManager, defaultImportSources } from './imports';
import { LiveSession } from './liveSession';
import { Overlay } from './overlayWindow';
import { PackSelector, type PackChoice } from './packSelector';
import { accessibilityTrusted, showGuidance, waitForAccessibility } from './permissions';
import { guidanceFor, hookPreflight } from './preflight';
import { AppTray } from './tray';
import type { TrayPack } from './trayMenu';

function currentPlatform(): Platform {
  if (process.platform === 'win32') return 'win';
  if (process.platform === 'darwin') return 'mac';
  return 'linux';
}

interface Flags {
  readonly demo: boolean;
  /** Write one PNG per demo scene to this folder, then quit. */
  readonly screenshotsDir: string | undefined;
  /** Default: follow the focused app. `--pack=<app id>` pins a pack, `--pack=none` shows keycaps only. */
  readonly pack: PackChoice;
  /** `--columns=win,mac,linux` and `--show-app`, until the settings window (phase 9). */
  readonly overlay: OverlayConfig;
  /** `--diagnostics`: log event and card counts (never which keys) every 5 s. */
  readonly diagnostics: boolean;
}

function parseFlags(argv: readonly string[]): Flags {
  const value = (name: string): string | undefined => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const shots = value('screenshots');
  const pack = value('pack');
  return {
    demo: argv.includes('--demo') || shots !== undefined,
    screenshotsDir: shots ? resolve(process.cwd(), shots) : undefined,
    pack: pack === undefined || pack === 'auto' ? { mode: 'auto' } : { mode: 'pinned', packId: pack === 'none' ? null : pack },
    overlay: {
      ...DEFAULT_OVERLAY_CONFIG,
      columns: parseColumns(value('columns') ?? '') ?? DEFAULT_OVERLAY_CONFIG.columns,
      showApp: argv.includes('--show-app'),
    },
    diagnostics: argv.includes('--diagnostics'),
  };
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

async function runDemo(overlay: Overlay, store: PackStore, platform: Platform, shotsDir: string | undefined): Promise<void> {
  if (!shotsDir) {
    const tray = new AppTray();
    tray.update(
      { mode: 'demo', choice: { mode: 'auto' }, packs: [], status: 'Demo', activeAppName: 'demo packs' },
      { choose: () => {}, importFile: () => {}, quit: () => app.quit() },
    );
  }
  if (shotsDir) await mkdir(shotsDir, { recursive: true });
  const demo = startDemo({
    platform,
    store,
    send: (badge) => overlay.send(badge),
    loop: !shotsDir,
    ...(shotsDir
      ? {
          onShot: async (name: string) => {
            const image = await overlay.window.webContents.capturePage();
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

async function runLive(overlay: Overlay, store: PackStore, bundled: readonly Pack[], platform: Platform, choice: PackChoice, diagnostics = false): Promise<void> {
  if (choice.mode === 'pinned' && choice.packId !== null && !store.get(choice.packId)) {
    console.warn(`[packs] unknown pack "${choice.packId}"; showing keycaps without labels`);
  }
  const selector = new PackSelector(store, choice, process.pid);
  const session = new LiveSession({ platform, store, packId: selector.current.packId, send: (b) => overlay.send(b) });
  const hook = new KeyboardHook();
  const tray = new AppTray();
  const packs = trayPacks(store);
  let status = 'Starting';

  const refreshTray = (): void => {
    tray.update(
      { mode: 'live', choice: selector.choice, packs, status, activeAppName: selector.current.appName },
      {
        choose: (next) => {
          applySelection(selector.setChoice(next));
        },
        importFile: () => void pickAndImport(),
        quit: () => app.quit(),
      },
    );
  };
  const applySelection = (selection: ReturnType<PackSelector['setChoice']>): void => {
    session.setPack(selection.packId);
    console.info(`[pack] ${selection.appName ?? 'none (keycaps only)'} — ${selection.source}`);
    refreshTray();
  };
  const setStatus = (next: string): void => {
    status = next;
    refreshTray();
  };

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

  const result = await hook.start((type, keycode) => session.key(type, keycode));
  if (!result.ok) {
    console.error(`[hook] failed to start: ${result.error}`);
    setStatus('Keyboard hook failed');
    void showGuidance(guidanceFor({ kind: 'start-failed', error: result.error, platform }));
    return;
  }

  watcher.start();
  if (diagnostics) {
    let last = '';
    setInterval(() => {
      const { keyEvents, badgesSent } = session.counts;
      const line = `[diagnostics] key events ${keyEvents}, cards sent ${badgesSent}, hook ${hook.running ? 'running' : 'stopped'}, pack ${selector.current.appName ?? 'none'}`;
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

  const overlay = new Overlay(flags.screenshotsDir ? { rendererQuery: { backdrop: '1' } } : {});
  await overlay.ready;
  overlay.sendConfig(flags.overlay);
  console.info(`nKeys overlay ready on ${platform} at ${JSON.stringify(overlay.window.getBounds())}`);

  if (flags.demo) await runDemo(overlay, store, platform, flags.screenshotsDir);
  else await runLive(overlay, store, bundled, platform, flags.pack, flags.diagnostics);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(main);
  app.on('window-all-closed', () => app.quit());
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.quit());
}
