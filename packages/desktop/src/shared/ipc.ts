/** IPC channel names shared by main, preload and renderer. Main → renderer only. */
export const IPC = {
  badge: 'nkeys:badge',
  config: 'nkeys:config',
} as const;
