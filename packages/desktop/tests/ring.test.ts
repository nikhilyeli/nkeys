// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ring, RING_LINGER_MS } from '../src/renderer/ring.ts';

describe('Ring (D27)', () => {
  let root: HTMLElement;
  let ring: Ring;
  const has = (cls: string) => ring.el.classList.contains(cls);

  beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement('main');
    ring = new Ring(document, root);
  });
  afterEach(() => vi.useRealTimers());

  it('in "clicks" mode it appears on a press, stays while held, and leaves after release', () => {
    expect(has('visible')).toBe(false);
    ring.signal({ kind: 'press', button: 'left', time: 0 });
    expect(has('visible')).toBe(true);
    expect(has('press-left')).toBe(true);
    vi.advanceTimersByTime(5_000);
    expect(has('visible')).toBe(true); // still held
    ring.signal({ kind: 'release', button: 'left', time: 5_000 });
    expect(has('press-left')).toBe(false);
    vi.advanceTimersByTime(RING_LINGER_MS + 1);
    expect(has('visible')).toBe(false);
  });

  it('fills the side of the button pressed', () => {
    ring.signal({ kind: 'press', button: 'right', time: 0 });
    expect(has('press-right')).toBe(true);
    expect(has('press-left')).toBe(false);
    ring.signal({ kind: 'press', button: 'middle', time: 10 });
    expect(has('press-middle')).toBe(true);
  });

  it('ripples on a double-click', () => {
    ring.signal({ kind: 'double', button: 'left', time: 0 });
    expect(ring.el.querySelectorAll('.ring-ripple')).toHaveLength(1);
    vi.advanceTimersByTime(600);
    expect(ring.el.querySelectorAll('.ring-ripple')).toHaveLength(0);
  });

  it('points a chevron the way you scroll, and shows + or − for zoom', () => {
    ring.signal({ kind: 'scroll', direction: 'down', time: 0 });
    expect(has('scrolling')).toBe(true);
    expect(ring.el.querySelector<HTMLElement>('.ring-scroll')?.style.transform).toBe('rotate(90deg)');
    ring.signal({ kind: 'zoom', direction: 'out', time: 10 });
    expect(has('zooming')).toBe(true);
    expect(has('scrolling')).toBe(false);
    expect(ring.el.querySelector('.ring-zoom')?.textContent).toBe('−');
  });

  it('points the drag stick along the drag, and drops it on release', () => {
    ring.signal({ kind: 'press', button: 'left', time: 0 });
    ring.signal({ kind: 'drag', button: 'left', angle: -45, time: 10 });
    expect(has('dragging')).toBe(true);
    expect(ring.el.querySelector<HTMLElement>('.ring-stick')?.style.transform).toBe('rotate(-45deg)');
    ring.signal({ kind: 'release', button: 'left', time: 20 });
    expect(has('dragging')).toBe(false);
  });

  it('"always" keeps it visible; "off" ignores signals', () => {
    ring.setMode('always');
    expect(has('visible')).toBe(true);
    ring.setMode('off');
    ring.signal({ kind: 'press', button: 'left', time: 0 });
    expect(has('visible')).toBe(false);
  });

  it('follows the pointer', () => {
    ring.moveTo(120.4, 80.6);
    expect(ring.el.style.transform).toBe('translate(120px, 81px)');
  });
});
