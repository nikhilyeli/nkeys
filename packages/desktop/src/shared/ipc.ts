/** IPC channel names shared by main, preloads and renderers. */
export const IPC = {
  // main → overlay
  badge: 'nkeys:badge',
  config: 'nkeys:config',
  // manager window ↔ main
  managerApps: 'nkeys:manager:apps',
  managerLook: 'nkeys:manager:look',
  managerEdit: 'nkeys:manager:edit',
  managerOpenFolder: 'nkeys:manager:open-folder',
  managerChanged: 'nkeys:manager:changed',
} as const;
