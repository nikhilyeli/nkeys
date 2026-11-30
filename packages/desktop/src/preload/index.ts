import { contextBridge } from 'electron';
import type { NkeysApi } from './api';

// Only this small, typed surface reaches the renderer. Badge events are added in phase 3.
const api: NkeysApi = {
  platform: process.platform,
};

contextBridge.exposeInMainWorld('nkeys', api);
