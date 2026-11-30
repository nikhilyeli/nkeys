/** IPC channel names shared by main, preloads and renderers. */
export const IPC = {
  // main → overlay
  badge: 'nkeys:badge',
  config: 'nkeys:config',
  /** main → overlay and pointer window: mouse ring and widget signals (D27). */
  pointer: 'nkeys:pointer',
  /** main → pointer window: where the pointer is, relative to the window. */
  pointerAt: 'nkeys:pointer:at',
  // manager window ↔ main
  managerApps: 'nkeys:manager:apps',
  managerLook: 'nkeys:manager:look',
  managerEdit: 'nkeys:manager:edit',
  managerOpenFolder: 'nkeys:manager:open-folder',
  managerChanged: 'nkeys:manager:changed',
  /** main → manager window: switch to a tab ('shortcuts' | 'appearance'). */
  managerTab: 'nkeys:manager:tab',
  // Appearance settings (D25)
  settingsGet: 'nkeys:settings:get',
  settingsUpdate: 'nkeys:settings:update',
  settingsReset: 'nkeys:settings:reset-appearance',
  settingsSample: 'nkeys:settings:sample',
} as const;
