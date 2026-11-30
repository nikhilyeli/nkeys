export const PLATFORMS = ['win', 'mac', 'linux'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Platforms a pack may mention. Only `Platform` is used for capture in v1; the rest are reserved (PLAN §6.1). */
export type PackPlatform = Platform | 'ios' | 'ipados' | 'android';

export function isPlatform(value: string): value is Platform {
  return (PLATFORMS as readonly string[]).includes(value);
}

/** A key event as delivered by the hook (uiohook keycode), with a millisecond timestamp. */
/** A mouse event from the hook (phase 9b). `move` covers moves with or without a button held. */
export interface RawMouseEvent {
  readonly type: 'down' | 'up' | 'move' | 'wheel';
  /** 1 = left, 2 = right, 3 = middle (libuiohook numbering). */
  readonly button?: number;
  readonly x?: number;
  readonly y?: number;
  readonly rotation?: number;
  /** Wheel axis; vertical when absent. Trackpads and tilt wheels send horizontal. */
  readonly axis?: 'vertical' | 'horizontal';
  readonly time: number;
}

export interface RawKeyEvent {
  readonly type: 'down' | 'up';
  readonly keycode: number;
  readonly time: number;
}
