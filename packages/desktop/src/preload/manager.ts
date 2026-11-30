import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';
import type { BindingEdit, EditOutcome, ManagerApp, ManagerLook } from '../shared/managerTypes';
import type { NkeysManagerApi } from './managerApi';

// The manager window's only bridge to the main process. Every call is validated again in main.
const api: NkeysManagerApi = {
  platform: process.platform,
  apps: () => ipcRenderer.invoke(IPC.managerApps) as Promise<ManagerApp[]>,
  look: () => ipcRenderer.invoke(IPC.managerLook) as Promise<ManagerLook>,
  edit: (appId: string, edit: BindingEdit) => ipcRenderer.invoke(IPC.managerEdit, appId, edit) as Promise<EditOutcome>,
  openFolder: () => ipcRenderer.invoke(IPC.managerOpenFolder) as Promise<void>,
  onChanged(callback) {
    const listener = (): void => callback();
    ipcRenderer.on(IPC.managerChanged, listener);
    return () => ipcRenderer.off(IPC.managerChanged, listener);
  },
};

contextBridge.exposeInMainWorld('nkeysManager', api);
