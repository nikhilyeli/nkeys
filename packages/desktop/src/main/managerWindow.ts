import { BrowserWindow, nativeTheme, type WebContents } from 'electron';
import { join } from 'node:path';
import { IPC } from '../shared/ipc';

/**
 * The Shortcut Manager and library window (D23, D24a): an ordinary, focusable window, unlike the overlay.
 * Sandboxed; it talks to the main process only through the manager preload.
 */
export class ManagerWindow {
  #win: BrowserWindow | undefined;

  open(tab: 'shortcuts' | 'appearance' = 'shortcuts'): void {
    if (this.#win && !this.#win.isDestroyed()) {
      this.#win.webContents.send(IPC.managerTab, tab);
      if (this.#win.isMinimized()) this.#win.restore();
      this.#win.show();
      this.#win.focus();
      return;
    }
    const win = new BrowserWindow({
      width: 1080,
      height: 720,
      minWidth: 760,
      minHeight: 480,
      show: false,
      title: 'nKeys — Shortcuts',
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#111318' : '#f6f7f9',
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, '../preload/manager.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    win.once('ready-to-show', () => win.show());
    win.on('closed', () => {
      this.#win = undefined;
    });
    // Links never open inside the app.
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());

    const devUrl = process.env['ELECTRON_RENDERER_URL'];
    if (devUrl) {
      const url = new URL('manager.html', devUrl.endsWith('/') ? devUrl : `${devUrl}/`);
      url.hash = tab;
      void win.loadURL(url.toString());
    } else {
      void win.loadFile(join(__dirname, '../renderer/manager.html'), { hash: tab });
    }
    this.#win = win;
  }

  /** True when an IPC call comes from this window (not the overlay or anything else). */
  isSender(sender: WebContents): boolean {
    return this.#win !== undefined && !this.#win.isDestroyed() && sender === this.#win.webContents;
  }

  /** Tell the window to reload its data (shortcuts or look changed). */
  notifyChanged(): void {
    if (this.#win && !this.#win.isDestroyed()) this.#win.webContents.send(IPC.managerChanged);
  }

  /** Development: wait for the page, optionally run a script in it, then capture it as PNG. */
  async capture(script?: string): Promise<Buffer | undefined> {
    const win = this.#win;
    if (!win || win.isDestroyed()) return undefined;
    if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', () => r(undefined)));
    if (script) await win.webContents.executeJavaScript(script);
    await new Promise((r) => setTimeout(r, 700));
    return (await win.webContents.capturePage()).toPNG();
  }

  close(): void {
    if (this.#win && !this.#win.isDestroyed()) this.#win.close();
  }
}
