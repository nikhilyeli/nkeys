import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { PLATFORMS } from '@nkeys/core';

// Phase 0 placeholder window. The real frameless, click-through overlay is phase 3 (docs/PLAN.md §7.1).
function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 900,
    height: 220,
    show: false,
    backgroundColor: '#111318',
    title: 'nKeys',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }
  return win;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(() => {
    console.info(`nKeys starting (platforms: ${PLATFORMS.join(', ')})`);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
