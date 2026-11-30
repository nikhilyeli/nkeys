/** Pure overlay placement maths (PLAN §7.1). No Electron imports so it can be unit-tested anywhere. */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 280 px fits three stacked cards; the plan's ~220 px clipped the top one (docs/decisions.md, phase 3). */
export const OVERLAY_SIZE = { width: 900, height: 280 } as const;
const EDGE_MARGIN = 24;
const SIDE_MARGIN = 16;

export type Placement = {
  readonly position: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
  /** Nudge from the preset, in pixels. */
  readonly offsetX: number;
  readonly offsetY: number;
  /** Size setting; the window grows with it so cards aren't clipped. */
  readonly scale: number;
};

const DEFAULT_PLACEMENT: Placement = { position: 'bottom-center', offsetX: 0, offsetY: 0, scale: 1 };

/**
 * Where the overlay goes in a display's work area (D25): anchored to a preset corner or edge centre with a
 * 24 px margin, nudged by the offsets, scaled by the size setting, and always kept on the display.
 */
export function overlayBounds(workArea: Rect, placement: Partial<Placement> = {}): Rect {
  const p = { ...DEFAULT_PLACEMENT, ...placement };
  const width = Math.round(Math.min(OVERLAY_SIZE.width * p.scale, workArea.width - 2 * SIDE_MARGIN));
  const height = Math.round(Math.min(OVERLAY_SIZE.height * p.scale, workArea.height));
  const [vertical, horizontal] = p.position.split('-') as ['top' | 'bottom', 'left' | 'center' | 'right'];

  const x =
    horizontal === 'left'
      ? workArea.x + EDGE_MARGIN
      : horizontal === 'right'
        ? workArea.x + workArea.width - width - EDGE_MARGIN
        : workArea.x + (workArea.width - width) / 2;
  const y = vertical === 'top' ? workArea.y + EDGE_MARGIN : workArea.y + workArea.height - height - EDGE_MARGIN;

  const clampTo = (v: number, min: number, max: number): number => Math.round(Math.min(Math.max(v, min), max));
  return {
    x: clampTo(x + p.offsetX, workArea.x, workArea.x + workArea.width - width),
    y: clampTo(y + p.offsetY, workArea.y, workArea.y + workArea.height - height),
    width,
    height,
  };
}

/** The display to use: the preferred one if still connected, else the primary. */
export function pickDisplay<T extends { readonly id: number }>(displays: readonly T[], preferredId: number | undefined, primary: T): T {
  return displays.find((d) => d.id === preferredId) ?? primary;
}
