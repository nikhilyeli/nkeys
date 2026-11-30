import { loadBundledPacks, PackStore } from '@nkeys/catalog';
import type { Platform } from '@nkeys/core';
import { app } from 'electron';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { startDemo } from './demo';
import { Overlay } from './overlayWindow';

function currentPlatform(): Platform {
  if (process.platform === 'win32') return 'win';
  if (process.platform === 'darwin') return 'mac';
  return 'linux';
}

interface Flags {
  readonly demo: boolean;
  /** Write one PNG per demo scene to this folder, then quit. */
  readonly screenshotsDir: string | undefined;
}

function parseFlags(argv: readonly string[]): Flags {
  const shots = argv.find((a) => a.startsWith('--screenshots='))?.slice('--screenshots='.length);
  return {
    demo: argv.includes('--demo') || shots !== undefined,
    screenshotsDir: shots ? resolve(process.cwd(), shots) : undefined,
  };
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv);
  const platform = currentPlatform();

  const store = new PackStore();
  const bundled = loadBundledPacks();
  store.setLayer('bundled', bundled.packs);
  for (const issue of bundled.issues) console.warn(`[packs] ${issue.app ?? '?'} ${issue.where}: ${issue.message}`);

  const overlay = new Overlay(flags.screenshotsDir ? { rendererQuery: { backdrop: '1' } } : {});
  await overlay.ready;
  console.info(`nKeys overlay ready on ${platform} at ${JSON.stringify(overlay.window.getBounds())}`);

  if (!flags.demo) {
    console.info('No keyboard hook yet (phase 4). Run `npm run demo` to replay sample shortcuts. Quit with Ctrl+C.');
    return;
  }

  const shotsDir = flags.screenshotsDir;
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

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(main);
  app.on('window-all-closed', () => app.quit());
}
