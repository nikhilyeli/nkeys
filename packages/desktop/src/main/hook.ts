/**
 * The global keyboard and mouse hook (uiohook-napi). Loaded lazily so a missing or broken native binary becomes
 * a guided error instead of a crash at startup.
 */

import type { RawMouseEvent } from '@nkeys/core';

export type KeyListener = (type: 'down' | 'up', keycode: number) => void;
export type MouseListener = (event: Omit<RawMouseEvent, 'time'>) => void;

/** libuiohook event types for mouse input. uiohook-napi emits "dragged" (10) only on its `input` event. */
const MOUSE_PRESSED = 7;
const MOUSE_RELEASED = 8;
const MOUSE_MOVED = 9;
const MOUSE_DRAGGED = 10;
const MOUSE_WHEEL = 11;
const WHEEL_HORIZONTAL = 4;

interface RawHookEvent {
  readonly type: number;
  readonly keycode?: number;
  readonly button?: unknown;
  readonly x?: number;
  readonly y?: number;
  readonly rotation?: number;
  /** Wheel: 3 = vertical, 4 = horizontal (libuiohook WheelDirection). */
  readonly direction?: number;
}

interface UiohookLike {
  on(event: 'keydown' | 'keyup' | 'input', listener: (e: RawHookEvent) => void): unknown;
  removeAllListeners(event?: string): unknown;
  start(): void;
  stop(): void;
}

/** Map a raw hook event to a mouse event, or undefined for anything else. Pure; exported for tests. */
export function toMouseEvent(e: RawHookEvent): Omit<RawMouseEvent, 'time'> | undefined {
  const button = typeof e.button === 'number' ? e.button : undefined;
  const at = { ...(e.x !== undefined ? { x: e.x } : {}), ...(e.y !== undefined ? { y: e.y } : {}) };
  switch (e.type) {
    case MOUSE_PRESSED:
      return { type: 'down', ...(button !== undefined ? { button } : {}), ...at };
    case MOUSE_RELEASED:
      return { type: 'up', ...(button !== undefined ? { button } : {}), ...at };
    case MOUSE_MOVED:
    case MOUSE_DRAGGED:
      return { type: 'move', ...at };
    case MOUSE_WHEEL:
      return {
        type: 'wheel',
        ...(e.rotation !== undefined ? { rotation: e.rotation } : {}),
        ...(e.direction === WHEEL_HORIZONTAL ? { axis: 'horizontal' as const } : {}),
      };
    default:
      return undefined;
  }
}

export class KeyboardHook {
  #hook: UiohookLike | undefined;
  #running = false;

  get running(): boolean {
    return this.#running;
  }

  /** Start listening. Resolves to an error message instead of throwing. Handlers stay tiny (Windows drops slow hooks). */
  async start(listener: KeyListener, mouse?: MouseListener): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.#running) return { ok: true };
    try {
      const { uIOhook } = (await import('uiohook-napi')) as unknown as { uIOhook: UiohookLike };
      for (const event of ['keydown', 'keyup', 'input']) uIOhook.removeAllListeners(event);
      uIOhook.on('keydown', (e) => listener('down', e.keycode ?? 0));
      uIOhook.on('keyup', (e) => listener('up', e.keycode ?? 0));
      if (mouse) {
        uIOhook.on('input', (e) => {
          if (e.type < MOUSE_PRESSED) return; // key events are handled above
          const m = toMouseEvent(e);
          if (m) mouse(m);
        });
      }
      uIOhook.start();
      this.#hook = uIOhook;
      this.#running = true;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  stop(): void {
    if (!this.#running || !this.#hook) return;
    try {
      this.#hook.stop();
    } catch {
      // Already stopped by the OS; nothing to clean up.
    }
    for (const event of ['keydown', 'keyup', 'input']) this.#hook.removeAllListeners(event);
    this.#running = false;
  }
}
