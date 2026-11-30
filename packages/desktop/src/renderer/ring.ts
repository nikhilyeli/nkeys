import type { PointerButton, PointerSignal } from '@nkeys/core';
import type { MouseRingMode } from '../shared/config';

/**
 * The mouse ring (D27): a circle around the pointer that fills on the pressed side (left, right, middle), ripples on
 * a double-click, shows a chevron for scroll direction, + / − for zoom, and a "pogo stick" pointing the way a drag
 * moves. DOM built with createElement and textContent only.
 */

/** How long the ring stays after the last click, scroll or drag in "clicks" mode. */
export const RING_LINGER_MS = 700;
/** How long a scroll or zoom mark stays. */
const MARK_MS = 450;
const RIPPLE_MS = 500;

const SCROLL_ANGLE = { right: 0, down: 90, left: 180, up: -90 } as const;

export interface RingTimers {
  readonly set: (fn: () => void, ms: number) => unknown;
  readonly clear: (handle: unknown) => void;
}

const defaultTimers: RingTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

function div(doc: Document, className: string, text?: string): HTMLDivElement {
  const el = doc.createElement('div');
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export class Ring {
  readonly el: HTMLDivElement;
  readonly #doc: Document;
  readonly #timers: RingTimers;
  readonly #scroll: HTMLDivElement;
  readonly #zoom: HTMLDivElement;
  readonly #stick: HTMLDivElement;
  #mode: MouseRingMode = 'clicks';
  readonly #pressed = new Set<PointerButton>();
  #hideTimer: unknown;
  #markTimer: unknown;

  constructor(doc: Document, root: HTMLElement, timers: RingTimers = defaultTimers) {
    this.#doc = doc;
    this.#timers = timers;
    this.el = div(doc, 'ring');
    this.el.setAttribute('aria-hidden', 'true');
    this.#scroll = div(doc, 'ring-scroll');
    this.#scroll.append(div(doc, 'chevron'));
    this.#zoom = div(doc, 'ring-zoom');
    this.#stick = div(doc, 'ring-stick');
    this.#stick.append(div(doc, 'stick-line'), div(doc, 'stick-ball'));
    this.el.append(div(doc, 'ring-fill fill-left'), div(doc, 'ring-fill fill-right'), div(doc, 'ring-fill fill-middle'), div(doc, 'ring-circle'), this.#scroll, this.#zoom, this.#stick);
    root.append(this.el);
  }

  setMode(mode: MouseRingMode): void {
    this.#mode = mode;
    this.el.classList.toggle('always', mode === 'always');
    this.#updateVisible();
  }

  /** Pointer position in CSS pixels of this window. */
  moveTo(x: number, y: number): void {
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  signal(signal: PointerSignal): void {
    if (this.#mode === 'off') return;
    switch (signal.kind) {
      case 'press':
      case 'double':
        this.#pressed.add(signal.button);
        if (signal.kind === 'double') this.#ripple();
        break;
      case 'release':
        this.#pressed.delete(signal.button);
        this.el.classList.remove('dragging');
        break;
      case 'drag':
        this.el.classList.add('dragging');
        this.#stick.style.transform = `rotate(${signal.angle}deg)`;
        break;
      case 'scroll':
        this.#scroll.style.transform = `rotate(${SCROLL_ANGLE[signal.direction]}deg)`;
        this.#mark('scrolling');
        break;
      case 'zoom':
        this.#zoom.textContent = signal.direction === 'in' ? '+' : '−';
        this.#mark('zooming');
        break;
    }
    for (const b of ['left', 'right', 'middle'] as const) this.el.classList.toggle(`press-${b}`, this.#pressed.has(b));
    this.el.classList.add('active');
    this.#scheduleHide();
  }

  /** Forget pressed buttons (pause, hook restart). */
  reset(): void {
    this.#pressed.clear();
    this.el.classList.remove('press-left', 'press-right', 'press-middle', 'dragging', 'scrolling', 'zooming', 'active');
    this.#updateVisible();
  }

  #ripple(): void {
    const ripple = div(this.#doc, 'ring-ripple');
    this.el.append(ripple);
    this.#timers.set(() => ripple.remove(), RIPPLE_MS);
  }

  #mark(cls: 'scrolling' | 'zooming'): void {
    this.el.classList.remove('scrolling', 'zooming');
    this.el.classList.add(cls);
    if (this.#markTimer !== undefined) this.#timers.clear(this.#markTimer);
    this.#markTimer = this.#timers.set(() => this.el.classList.remove('scrolling', 'zooming'), MARK_MS);
  }

  #scheduleHide(): void {
    if (this.#hideTimer !== undefined) this.#timers.clear(this.#hideTimer);
    this.#hideTimer = undefined;
    if (this.#pressed.size === 0) {
      this.#hideTimer = this.#timers.set(() => {
        this.el.classList.remove('active');
        this.#updateVisible();
      }, RING_LINGER_MS);
    }
    this.#updateVisible();
  }

  #updateVisible(): void {
    const visible = this.#mode === 'always' || (this.#mode === 'clicks' && this.el.classList.contains('active'));
    this.el.classList.toggle('visible', visible);
  }
}
