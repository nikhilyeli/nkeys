export const PLATFORMS = ['win', 'mac', 'linux'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Platforms a pack may mention. Only `Platform` is used for capture in v1; the rest are reserved (PLAN §6.1). */
export type PackPlatform = Platform | 'ios' | 'ipados' | 'android';

export function isPlatform(value: string): value is Platform {
  return (PLATFORMS as readonly string[]).includes(value);
}

/** A key event as delivered by the hook (uiohook keycode), with a millisecond timestamp. */
export interface RawKeyEvent {
  readonly type: 'down' | 'up';
  readonly keycode: number;
  readonly time: number;
}
