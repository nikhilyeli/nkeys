import type { BadgeModel } from '@nkeys/core';
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC } from '../shared/ipc';
import type { NkeysApi } from './api';

// The renderer gets only this small, typed surface (PLAN §4): badge updates in, nothing out.
const api: NkeysApi = {
  platform: process.platform,
  onBadge(callback) {
    const listener = (_event: IpcRendererEvent, badge: BadgeModel): void => callback(badge);
    ipcRenderer.on(IPC.badge, listener);
    return () => ipcRenderer.off(IPC.badge, listener);
  },
};

contextBridge.exposeInMainWorld('nkeys', api);
