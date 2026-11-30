/**
 * @nkeys/core — pure key logic (keymap, tracker, classify, translate, resolve).
 * Implemented in phase 1 (docs/PLAN.md §8). No Electron, native or Node I/O imports.
 */

export const PLATFORMS = ['win', 'mac', 'linux'] as const;
export type Platform = (typeof PLATFORMS)[number];

export function isPlatform(value: string): value is Platform {
  return (PLATFORMS as readonly string[]).includes(value);
}
