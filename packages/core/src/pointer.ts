/**
 * Pointer signals for the mouse ring and mouse widget (D27): which button went down, double-clicks, scroll and zoom
 * direction, and drag direction. Unlike shortcut cards, plain mouse use counts here. Positions are not part of a
 * signal: the desktop app reads the pointer position itself, and nothing is ever stored.
 */

import type { RawMouseEvent } from './types.ts';

export type PointerButton = 'left' | 'right' | 'middle';
export type ScrollDirection = 'up' | 'down' | 'left' | 'right';

export type PointerSignal =
  | { readonly kind: 'press' | 'release' | 'double'; readonly button: PointerButton; readonly time: number }
  | { readonly kind: 'scroll'; readonly direction: ScrollDirection; readonly time: number }
  /** Ctrl + wheel: zoom in most apps, and how Windows delivers a trackpad pinch. */
  | { readonly kind: 'zoom'; readonly direction: 'in' | 'out'; readonly time: number }
  /** Drag direction in degrees: 0 = right, 90 = down, ±180 = left, −90 = up. */
  | { readonly kind: 'drag'; readonly button: PointerButton; readonly angle: number; readonly time: number };

const DOUBLE_CLICK_MS = 400;
const DOUBLE_CLICK_PX = 8;
/** Movement before a press counts as a drag (same as the engine's drag cards). */
const DRAG_START_PX = 6;
/** Movement between direction updates while dragging. */
const DRAG_STEP_PX = 8;

const BUTTONS: Record<number, PointerButton> = { 1: 'left', 2: 'right', 3: 'middle' };

export class PointerTracker {
  #down: { button: PointerButton; x: number; y: number; lastX: number; lastY: number; dragging: boolean } | undefined;
  #lastPress: { button: PointerButton; x: number; y: number; time: number } | undefined;

  handle(event: RawMouseEvent, options: { readonly zoom?: boolean } = {}): PointerSignal[] {
    const { time } = event;
    switch (event.type) {
      case 'down': {
        const button = BUTTONS[event.button ?? 1] ?? 'left';
        const x = event.x ?? 0;
        const y = event.y ?? 0;
        this.#down = { button, x, y, lastX: x, lastY: y, dragging: false };
        const last = this.#lastPress;
        const double =
          last !== undefined &&
          last.button === button &&
          time - last.time <= DOUBLE_CLICK_MS &&
          Math.hypot(x - last.x, y - last.y) <= DOUBLE_CLICK_PX;
        this.#lastPress = double ? undefined : { button, x, y, time };
        return [{ kind: double ? 'double' : 'press', button, time }];
      }
      case 'up': {
        const down = this.#down;
        this.#down = undefined;
        const button = BUTTONS[event.button ?? 1] ?? down?.button ?? 'left';
        if (down?.dragging) this.#lastPress = undefined;
        return [{ kind: 'release', button, time }];
      }
      case 'move': {
        const d = this.#down;
        if (!d || event.x === undefined || event.y === undefined) return [];
        const step = Math.hypot(event.x - d.lastX, event.y - d.lastY);
        if (step < (d.dragging ? DRAG_STEP_PX : DRAG_START_PX)) return [];
        const angle = Math.round((Math.atan2(event.y - d.lastY, event.x - d.lastX) * 180) / Math.PI);
        d.dragging = true;
        d.lastX = event.x;
        d.lastY = event.y;
        return [{ kind: 'drag', button: d.button, angle, time }];
      }
      case 'wheel': {
        const r = event.rotation ?? 0;
        if (r === 0) return [];
        if (event.axis === 'horizontal') return [{ kind: 'scroll', direction: r < 0 ? 'left' : 'right', time }];
        if (options.zoom) return [{ kind: 'zoom', direction: r < 0 ? 'in' : 'out', time }];
        return [{ kind: 'scroll', direction: r < 0 ? 'up' : 'down', time }];
      }
    }
  }

  reset(): void {
    this.#down = undefined;
    this.#lastPress = undefined;
  }
}
