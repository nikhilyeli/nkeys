import type { BadgeModel, PointerSignal } from '@nkeys/core';
import { BrowserWindow, screen } from 'electron';
import { join } from 'node:path';
import type { OverlayConfig } from '../shared/config';
import { IPC } from '../shared/ipc';
import { overlayBounds, pickDisplay, type Placement } from './geometry';

export interface OverlayOptions {
  /** Placement and display from the appearance settings (D25). */
  readonly config?: OverlayConfig;
  /** Query string passed to the renderer, e.g. `backdrop=1` for screenshots. */
  readonly rendererQuery?: Record<string, string>;
}

/**
 * The frameless, transparent, always-on-top, click-through overlay (PLAN §7.1).
 * It never takes focus and follows the chosen display's work area.
 */
export class Overlay {
  readonly window: BrowserWindow;
  readonly ready: Promise<void>;
  #preferredDisplayId: number | undefined;
  #placement: Partial<Placement> = {};
  readonly #reposition = (): void => this.reposition();

  constructor(options: OverlayOptions = {}) {
    if (options.config) this.#setPlacement(options.config);
    this.window = new BrowserWindow({
      ...this.#bounds(),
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
      title: 'nKeys overlay',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        // The overlay is never focused; keep its fade timers running.
        backgroundThrottling: false,
      },
    });

    const win = this.window;
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
    // Never call setContentProtection: it would hide the overlay from screen recordings.

    screen.on('display-added', this.#reposition);
    screen.on('display-removed', this.#reposition);
    screen.on('display-metrics-changed', this.#reposition);
    win.on('closed', () => this.#detach());

    // Development only: surface renderer warnings and errors in the terminal.
    if (process.env['ELECTRON_RENDERER_URL']) {
      win.webContents.on('console-message', (details) => {
        if (details.level === 'warning' || details.level === 'error') {
          console.warn(`[renderer ${details.level}] ${details.message} (${details.sourceId}:${details.lineNumber})`);
        }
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
      const url = new URL(devUrl);
      for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
      void win.loadURL(url.toString());
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'), { query });
    }
  }

  /** Move and resize to the configured position, offsets, size and display (D25). */
  applyPlacement(config: OverlayConfig): void {
    this.#setPlacement(config);
    this.reposition();
    // Size: zoom the page so every card, keycap and gap scales together inside the resized window.
    if (!this.window.isDestroyed()) this.window.webContents.setZoomFactor(config.scale);
  }

  #setPlacement(config: OverlayConfig): void {
    this.#preferredDisplayId = config.displayId ?? undefined;
    this.#placement = { position: config.position, offsetX: config.offsetX, offsetY: config.offsetY, scale: config.scale };
  }

  reposition(): void {
    if (this.window.isDestroyed()) return;
    this.window.setBounds(this.#bounds());
  }

  /** Push the overlay config (columns, timings, theme, appearance) to the renderer. */
  sendConfig(config: OverlayConfig): void {
    if (!this.window.isDestroyed()) this.window.webContents.send(IPC.config, config);
  }

  /** Mouse widget signals (D27). */
  sendPointer(signal: PointerSignal): void {
    if (!this.window.isDestroyed()) this.window.webContents.send(IPC.pointer, signal);
  }

  send(badge: BadgeModel): void {
    if (!this.window.isDestroyed()) this.window.webContents.send(IPC.badge, badge);
  }

  #bounds() {
    const display = pickDisplay(screen.getAllDisplays(), this.#preferredDisplayId, screen.getPrimaryDisplay());
    return overlayBounds(display.workArea, this.#placement);
  }

  #detach(): void {
    screen.off('display-added', this.#reposition);
    screen.off('display-removed', this.#reposition);
    screen.off('display-metrics-changed', this.#reposition);
  }
}
