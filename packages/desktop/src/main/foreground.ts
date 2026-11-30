import type { WindowLike } from './activeApp';

/**
 * Native focused-window lookup via get-windows (MIT): a prebuilt addon on Windows, a bundled helper on macOS,
 * `xprop` on Linux X11. Loaded lazily; on macOS it is told not to ask for Screen Recording or Accessibility,
 * since nKeys only needs the bundle id, never window titles.
 */
let loaded: Promise<typeof import('get-windows')> | undefined;

export async function detectForeground(): Promise<WindowLike | undefined> {
  loaded ??= import('get-windows');
  const { activeWindow } = await loaded;
  return activeWindow({ accessibilityPermission: false, screenRecordingPermission: false });
}
