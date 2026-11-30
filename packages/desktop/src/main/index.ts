import { loadBundledPacks, PackStore } from '@nkeys/catalog';
import type { Platform } from '@nkeys/core';
import { app, powerMonitor } from 'electron';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { startDemo } from './demo';
import { KeyboardHook } from './hook';
import { LiveSession } from './liveSession';
import { DEFAULT_OVERLAY_CONFIG, parseColumns, type OverlayConfig } from '../shared/config';
import { Overlay } from './overlayWindow';
import { accessibilityTrusted, showGuidance, waitForAccessibility } from './permissions';
import { guidanceFor, hookPreflight } from './preflight';

/** Until the focused-app detector lands (phase 6), shortcuts are labelled with this pack. */
const DEFAULT_PACK_ID = 'adobe.photoshop';

function currentPlatform(): Platform {
  if (process.platform === 'win32') return 'win';
  if (process.platform === 'darwin') return 'mac';
  return 'linux';
}

interface Flags {
  readonly demo: boolean;
  /** Write one PNG per demo scene to this folder, then quit. */
  readonly screenshotsDir: string | undefined;
  /** `--pack=<app id>` or `--pack=none`. */
  readonly packId: string | null;
  /** `--columns=win,mac,linux` and `--show-app`, until the settings window (phase 9). */
  readonly overlay: OverlayConfig;
}

function parseFlags(argv: readonly string[]): Flags {
  const value = (name: string): string | undefined => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const shots = value('screenshots');
  const pack = value('pack');
  return {
    demo: argv.includes('--demo') || shots !== undefined,
    screenshotsDir: shots ? resolve(process.cwd(), shots) : undefined,
    packId: pack === 'none' ? null : (pack ?? DEFAULT_PACK_ID),
    overlay: {
      ...DEFAULT_OVERLAY_CONFIG,
      columns: parseColumns(value('columns') ?? '') ?? DEFAULT_OVERLAY_CONFIG.columns,
      showApp: argv.includes('--show-app'),
    },
  };
}

function loadStore(): PackStore {
  const store = new PackStore();
  const bundled = loadBundledPacks();
  store.setLayer('bundled', bundled.packs);
  for (const issue of bundled.issues) console.warn(`[packs] ${issue.app ?? '?'} ${issue.where}: ${issue.message}`);
  return store;
}

async function runDemo(overlay: Overlay, store: PackStore, platform: Platform, shotsDir: string | undefined): Promise<void> {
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
  console.info(shotsDir ? `Capturing demo screenshots to ${shotsDir}` : 'Demo mode: replaying sample Photoshop shortcuts. Quit with Ctrl+C.');
  if (shotsDir) {
    await demo.done;
    app.quit();
  }
}

async function runLive(overlay: Overlay, store: PackStore, platform: Platform, packId: string | null): Promise<void> {
  if (packId !== null && !store.get(packId)) console.warn(`[packs] unknown pack "${packId}"; showing keycaps without labels`);
  const session = new LiveSession({ platform, store, packId: packId !== null && store.get(packId) ? packId : null, send: (b) => overlay.send(b) });
  const hook = new KeyboardHook();

  for (const event of ['lock-screen', 'unlock-screen', 'suspend', 'resume'] as const) {
    powerMonitor.on(event as 'lock-screen', () => session.reset());
  }
  app.on('will-quit', () => hook.stop());

  const preflight = hookPreflight({ platform, env: process.env, accessibilityTrusted: accessibilityTrusted(false) });
  if (preflight.kind === 'mac-permission') {
    accessibilityTrusted(true); // macOS shows its own prompt as well
    void showGuidance(guidanceFor(preflight));
    console.info('Waiting for Accessibility access…');
    await waitForAccessibility();
  } else if (preflight.kind === 'wayland') {
    void showGuidance(guidanceFor(preflight));
    if (!preflight.canTry) return;
  }

  const result = await hook.start((type, keycode) => session.key(type, keycode));
  if (!result.ok) {
    console.error(`[hook] failed to start: ${result.error}`);
    void showGuidance(guidanceFor({ kind: 'start-failed', error: result.error, platform }));
    return;
  }

  const label = packId === null ? 'no pack (keycaps only)' : `pack ${packId}`;
  console.info(`Keyboard hook running with ${label}. Keystrokes are never logged or saved. Quit with Ctrl+C.`);
  // Diagnose a silent hook (e.g. missing macOS Input Monitoring) without recording any keys.
  setTimeout(() => {
    if (!session.receivedAny) console.info('[hook] no key events yet — if you have been typing, check the OS permissions.');
  }, 30_000);
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv);
  const platform = currentPlatform();
  const store = loadStore();

  const overlay = new Overlay(flags.screenshotsDir ? { rendererQuery: { backdrop: '1' } } : {});
  await overlay.ready;
  overlay.sendConfig(flags.overlay);
  console.info(`nKeys overlay ready on ${platform} at ${JSON.stringify(overlay.window.getBounds())}`);

  if (flags.demo) await runDemo(overlay, store, platform, flags.screenshotsDir);
  else await runLive(overlay, store, platform, flags.packId);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(main);
  app.on('window-all-closed', () => app.quit());
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.quit());
}
