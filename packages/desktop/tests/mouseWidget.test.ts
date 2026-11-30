// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MouseWidget, WIDGET_LINGER_MS } from '../src/renderer/mouseWidget.ts';

describe('MouseWidget (D27)', () => {
  let widget: MouseWidget;
  const has = (cls: string) => widget.el.classList.contains(cls);

  beforeEach(() => {
    vi.useFakeTimers();
    widget = new MouseWidget(document, document.createElement('main'));
    widget.setEnabled(true);
  });
  afterEach(() => vi.useRealTimers());

  it('stays hidden while turned off', () => {
    widget.setEnabled(false);
    widget.signal({ kind: 'press', button: 'left', time: 0 });
    expect(has('visible')).toBe(false);
  });

  it('lights the pressed button, then fades after the button is let go', () => {
    widget.signal({ kind: 'press', button: 'right', time: 0 });
    expect(has('visible')).toBe(true);
    expect(has('press-right')).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(has('visible')).toBe(true);
    widget.signal({ kind: 'release', button: 'right', time: 10_000 });
    expect(has('press-right')).toBe(false);
    vi.advanceTimersByTime(WIDGET_LINGER_MS + 1);
    expect(has('visible')).toBe(false);
  });

  it('shows 2× for a double-click and + / − for zoom', () => {
    widget.signal({ kind: 'double', button: 'left', time: 0 });
    expect(has('show-badge')).toBe(true);
    expect(widget.el.querySelector('.m-badge')?.textContent).toBe('2×');
    widget.signal({ kind: 'zoom', direction: 'in', time: 10 });
    expect(widget.el.querySelector('.m-badge')?.textContent).toBe('+');
  });

  it('points an arrow for scroll and drag direction', () => {
    widget.signal({ kind: 'scroll', direction: 'up', time: 0 });
    expect(has('show-arrow')).toBe(true);
    expect(widget.el.querySelector('.arrow')?.getAttribute('transform')).toBe('rotate(-90)');
    widget.signal({ kind: 'press', button: 'left', time: 10 });
    widget.signal({ kind: 'drag', button: 'left', angle: 30, time: 20 });
    expect(widget.el.querySelector('.arrow')?.getAttribute('transform')).toBe('rotate(30)');
    expect(has('scrolling')).toBe(false);
  });
});
