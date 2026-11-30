/** Pure overlay placement maths (PLAN §7.1). No Electron imports so it can be unit-tested anywhere. */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 280 px fits three stacked cards; the plan's ~220 px clipped the top one (docs/decisions.md, phase 3). */
export const OVERLAY_SIZE = { width: 900, height: 280 } as const;
const BOTTOM_MARGIN = 24;
const SIDE_MARGIN = 16;

/** Centre the overlay horizontally in a display's work area, `BOTTOM_MARGIN` px above its bottom edge. */
export function overlayBounds(workArea: Rect, size: { width: number; height: number } = OVERLAY_SIZE): Rect {
  const width = Math.min(size.width, workArea.width - 2 * SIDE_MARGIN);
  const height = Math.min(size.height, workArea.height);
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + workArea.height - height - BOTTOM_MARGIN),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** The display to use: the preferred one if still connected, else the primary. */
export function pickDisplay<T extends { readonly id: number }>(displays: readonly T[], preferredId: number | undefined, primary: T): T {
  return displays.find((d) => d.id === preferredId) ?? primary;
}
