import type { PointerButton, PointerSignal } from '@nkeys/core';

/**
 * The mouse widget (D27): a small mouse drawn beside the cards that lights the pressed button, shows "2×" for a
 * double-click, and an arrow for scroll and drag direction (+ / − for zoom). Built with createElementNS and
 * textContent only.
 */

export const WIDGET_LINGER_MS = 1_500;
const SVG = 'http://www.w3.org/2000/svg';
const SCROLL_ANGLE = { right: 0, down: 90, left: 180, up: -90 } as const;

export interface WidgetTimers {
  readonly set: (fn: () => void, ms: number) => unknown;
  readonly clear: (handle: unknown) => void;
}

const defaultTimers: WidgetTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

function svg<K extends keyof SVGElementTagNameMap>(doc: Document, tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export class MouseWidget {
  readonly el: HTMLElement;
  readonly #timers: WidgetTimers;
  readonly #arrow: SVGGElement;
  readonly #badge: HTMLElement;
  #enabled = false;
  readonly #pressed = new Set<PointerButton>();
  #hideTimer: unknown;

  constructor(doc: Document, root: HTMLElement, timers: WidgetTimers = defaultTimers) {
    this.#timers = timers;
    this.el = doc.createElement('aside');
    this.el.className = 'mouse-widget';
    this.el.setAttribute('aria-hidden', 'true');

    const mouse = svg(doc, 'svg', { viewBox: '0 0 48 72', class: 'mouse' });
    mouse.append(
      svg(doc, 'path', { class: 'm-body', d: 'M24 2C12 2 4 10 4 22v26c0 12 8 22 20 22s20-10 20-22V22C44 10 36 2 24 2Z' }),
      svg(doc, 'path', { class: 'm-btn m-left', d: 'M23 3.2C12.6 3.6 5.2 11 5.2 22v6H23Z' }),
      svg(doc, 'path', { class: 'm-btn m-right', d: 'M25 3.2C35.4 3.6 42.8 11 42.8 22v6H25Z' }),
      svg(doc, 'rect', { class: 'm-btn m-middle', x: '20.5', y: '9', width: '7', height: '13', rx: '3.5' }),
    );

    const pointerSvg = svg(doc, 'svg', { viewBox: '-20 -20 40 40', class: 'direction' });
    this.#arrow = svg(doc, 'g', { class: 'arrow' });
    this.#arrow.append(svg(doc, 'line', { x1: '-11', y1: '0', x2: '10', y2: '0' }), svg(doc, 'polyline', { points: '3,-7 11,0 3,7' }));
    pointerSvg.append(this.#arrow);

    this.#badge = doc.createElement('span');
    this.#badge.className = 'm-badge';

    this.el.append(mouse, pointerSvg, this.#badge);
    root.append(this.el);
  }

  setEnabled(on: boolean): void {
    this.#enabled = on;
    if (!on) this.#hide();
  }

  signal(signal: PointerSignal): void {
    if (!this.#enabled) return;
    this.el.classList.remove('show-arrow', 'show-badge');
    switch (signal.kind) {
      case 'press':
        this.#pressed.add(signal.button);
        break;
      case 'double':
        this.#pressed.add(signal.button);
        this.#badge.textContent = '2×';
        this.el.classList.add('show-badge');
        break;
      case 'release':
        this.#pressed.delete(signal.button);
        break;
      case 'drag':
        this.#point(signal.angle);
        break;
      case 'scroll':
        this.#point(SCROLL_ANGLE[signal.direction]);
        this.el.classList.add('scrolling');
        break;
      case 'zoom':
        this.#badge.textContent = signal.direction === 'in' ? '+' : '−';
        this.el.classList.add('show-badge', 'scrolling');
        break;
    }
    if (signal.kind !== 'scroll' && signal.kind !== 'zoom') this.el.classList.remove('scrolling');
    for (const b of ['left', 'right', 'middle'] as const) this.el.classList.toggle(`press-${b}`, this.#pressed.has(b));
    this.el.classList.add('visible');
    if (this.#hideTimer !== undefined) this.#timers.clear(this.#hideTimer);
    this.#hideTimer = this.#pressed.size === 0 ? this.#timers.set(() => this.#hide(), WIDGET_LINGER_MS) : undefined;
  }

  #point(angle: number): void {
    this.#arrow.setAttribute('transform', `rotate(${angle})`);
    this.el.classList.add('show-arrow');
  }

  #hide(): void {
    this.#pressed.clear();
    this.el.classList.remove('visible', 'press-left', 'press-right', 'press-middle', 'show-arrow', 'show-badge', 'scrolling');
  }
}
