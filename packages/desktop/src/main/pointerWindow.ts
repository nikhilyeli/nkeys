import type { PointerSignal } from '@nkeys/core';
import { BrowserWindow, screen, type Rectangle } from 'electron';
import { join } from 'node:path';
import type { MouseRingMode, OverlayConfig } from '../shared/config';
import { IPC } from '../shared/ipc';

/**
 * The mouse ring's window (D27): transparent, click-through, never focused, always on top, covering the display the
 * pointer is on and moving with it to other displays. Pointer positions are read from Electron (DIP, so scaling is
 * right on every display), sent at most once a frame, and only while the ring is showing. Nothing is stored.
 */

/** Keep sending positions this long after the last signal ("clicks" mode), a little longer than the ring lingers. */
const ACTIVE_MS = 900;
const FRAME_MS = 16;

export interface PointerWindowOptions {
  /** Screenshots and demo: a fixed window, positions given with `placeAt` instead of read from the cursor. */
  readonly fixedBounds?: Rectangle;
  readonly rendererQuery?: Record<string, string>;
}

export class PointerWindow {
  readonly window: BrowserWindow;
  readonly ready: Promise<void>;
  readonly #fixed: boolean;
  #mode: MouseRingMode = 'clicks';
  #bounds: Rectangle;
  #pressed = 0;
  #activeUntil = 0;
  #frame: ReturnType<typeof setTimeout> | undefined;
  readonly #onDisplays = (): void => this.#flush(true);

  constructor(options: PointerWindowOptions = {}) {
    this.#fixed = options.fixedBounds !== undefined;
    this.#bounds = options.fixedBounds ?? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds;
    this.window = new BrowserWindow({
      ...this.#bounds,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      enableLargerThanScreen: true,
      title: 'nKeys pointer',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    const win = this.window;
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // Never call setContentProtection: the ring must show in screen recordings.
    if (!this.#fixed) {
      screen.on('display-added', this.#onDisplays);
      screen.on('display-removed', this.#onDisplays);
      screen.on('display-metrics-changed', this.#onDisplays);
      win.on('closed', () => {
        screen.off('display-added', this.#onDisplays);
        screen.off('display-removed', this.#onDisplays);
        screen.off('display-metrics-changed', this.#onDisplays);
      });
    }
    this.ready = new Promise((resolve) => {
      win.webContents.once('did-finish-load', () => {
        win.showInactive();
        resolve();
      });
    });
    const query = options.rendererQuery ?? {};
    const devUrl = process.env['ELECTRON_RENDERER_URL'];
    if (devUrl) {
      const url = new URL('pointer.html', devUrl.endsWith('/') ? devUrl : `${devUrl}/`);
      for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
      void win.loadURL(url.toString());
    } else {
      void win.loadFile(join(__dirname, '../renderer/pointer.html'), { query });
    }
  }

  sendConfig(config: OverlayConfig): void {
    this.#mode = config.mouseRing;
    if (!this.window.isDestroyed()) this.window.webContents.send(IPC.config, config);
    this.#flush(true);
  }

  signal(signal: PointerSignal): void {
    if (this.window.isDestroyed()) return;
    if (signal.kind === 'press' || signal.kind === 'double') this.#pressed++;
    if (signal.kind === 'release') this.#pressed = Math.max(0, this.#pressed - 1);
    this.#activeUntil = performance.now() + ACTIVE_MS;
    this.#flush(true); // the ring appears where the pointer is, not where it was
    this.window.webContents.send(IPC.pointer, signal);
  }

  /** The hook saw the mouse move: follow it, at most once a frame, and only while the ring shows. */
  moved(): void {
    if (this.#fixed || this.#frame !== undefined) return;
    if (this.#mode !== 'always' && this.#pressed === 0 && performance.now() > this.#activeUntil) return;
    this.#frame = setTimeout(() => {
      this.#frame = undefined;
      this.#flush(false);
    }, FRAME_MS);
  }

  /** Fixed windows (demo, screenshots): put the ring at a point in the window. */
  placeAt(x: number, y: number): void {
    if (!this.window.isDestroyed()) this.window.webContents.send(IPC.pointerAt, { x, y });
  }

  /** Forget pressed buttons (pause, hook restart). */
  reset(): void {
    this.#pressed = 0;
  }

  destroy(): void {
    if (this.#frame !== undefined) clearTimeout(this.#frame);
    if (!this.window.isDestroyed()) this.window.destroy();
  }

  #flush(force: boolean): void {
    if (this.#fixed || this.window.isDestroyed()) return;
    if (!force && this.#mode === 'off') return;
    const at = screen.getCursorScreenPoint();
    const bounds = screen.getDisplayNearestPoint(at).bounds;
    if (bounds.x !== this.#bounds.x || bounds.y !== this.#bounds.y || bounds.width !== this.#bounds.width || bounds.height !== this.#bounds.height) {
      this.#bounds = bounds;
      this.window.setBounds(bounds);
    }
    this.window.webContents.send(IPC.pointerAt, { x: at.x - bounds.x, y: at.y - bounds.y });
  }
}
