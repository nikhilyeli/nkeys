import type { BadgeModel, PointerSignal } from '@nkeys/core';
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { OverlayConfig } from '../shared/config';
import { IPC } from '../shared/ipc';
import type { NkeysApi } from './api';

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T): void => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.off(channel, listener);
}

// The renderer gets only this small, typed surface (PLAN §4): badges and config in, nothing out.
const api: NkeysApi = {
  platform: process.platform,
  onBadge: (callback) => subscribe<BadgeModel>(IPC.badge, callback),
  onConfig: (callback) => subscribe<OverlayConfig>(IPC.config, callback),
  onPointer: (callback) => subscribe<PointerSignal>(IPC.pointer, callback),
  onPointerAt: (callback) => subscribe<{ x: number; y: number }>(IPC.pointerAt, callback),
};

contextBridge.exposeInMainWorld('nkeys', api);
