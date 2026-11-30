import { describe, expect, it } from 'vitest';
import { PointerTracker } from '../src/pointer.ts';
import type { RawMouseEvent } from '../src/types.ts';

const kinds = (signals: readonly { kind: string }[]) => signals.map((s) => s.kind);

describe('PointerTracker (D27)', () => {
  it('names the button on press and release, plain clicks included', () => {
    const p = new PointerTracker();
    expect(p.handle({ type: 'down', button: 1, x: 0, y: 0, time: 0 })).toEqual([{ kind: 'press', button: 'left', time: 0 }]);
    expect(p.handle({ type: 'up', button: 1, x: 0, y: 0, time: 50 })).toEqual([{ kind: 'release', button: 'left', time: 50 }]);
    expect(p.handle({ type: 'down', button: 2, x: 0, y: 0, time: 1_000 })[0]).toMatchObject({ button: 'right' });
    expect(p.handle({ type: 'down', button: 3, x: 0, y: 0, time: 2_000 })[0]).toMatchObject({ button: 'middle' });
  });

  it('a second press of the same button, close in time and place, is a double-click', () => {
    const p = new PointerTracker();
    p.handle({ type: 'down', button: 1, x: 10, y: 10, time: 0 });
    p.handle({ type: 'up', button: 1, x: 10, y: 10, time: 60 });
    expect(p.handle({ type: 'down', button: 1, x: 12, y: 11, time: 250 })).toEqual([{ kind: 'double', button: 'left', time: 250 }]);
    p.handle({ type: 'up', button: 1, x: 12, y: 11, time: 300 });
    // a third quick press starts over
    expect(kinds(p.handle({ type: 'down', button: 1, x: 12, y: 11, time: 450 }))).toEqual(['press']);
  });

  it('not a double-click when too slow, too far, or another button', () => {
    const p = new PointerTracker();
    const click = (button: number, x: number, t: number) => {
      const out = p.handle({ type: 'down', button, x, y: 0, time: t });
      p.handle({ type: 'up', button, x, y: 0, time: t + 30 });
      return kinds(out);
    };
    click(1, 0, 0);
    expect(click(1, 0, 600)).toEqual(['press']); // too slow
    expect(click(1, 60, 700)).toEqual(['press']); // too far
    expect(click(2, 60, 800)).toEqual(['press']); // other button
  });

  it('scroll gives a direction; horizontal wheels and Ctrl-zoom (trackpad pinch on Windows) too', () => {
    const p = new PointerTracker();
    const wheel = (rotation: number, axis?: 'vertical' | 'horizontal'): RawMouseEvent => ({ type: 'wheel', rotation, time: 0, ...(axis ? { axis } : {}) });
    expect(p.handle(wheel(-1))).toEqual([{ kind: 'scroll', direction: 'up', time: 0 }]);
    expect(p.handle(wheel(2))[0]).toMatchObject({ direction: 'down' });
    expect(p.handle(wheel(-1, 'horizontal'))[0]).toMatchObject({ direction: 'left' });
    expect(p.handle(wheel(1, 'horizontal'))[0]).toMatchObject({ direction: 'right' });
    expect(p.handle(wheel(-1), { zoom: true })).toEqual([{ kind: 'zoom', direction: 'in', time: 0 }]);
    expect(p.handle(wheel(1), { zoom: true })[0]).toMatchObject({ kind: 'zoom', direction: 'out' });
    expect(p.handle(wheel(0))).toEqual([]);
  });

  it('a drag reports its direction once it moves, then as it turns, not for every pixel', () => {
    const p = new PointerTracker();
    p.handle({ type: 'down', button: 1, x: 100, y: 100, time: 0 });
    expect(p.handle({ type: 'move', x: 103, y: 100, time: 10 })).toEqual([]); // jitter
    const [right] = p.handle({ type: 'move', x: 110, y: 100, time: 20 });
    expect(right).toMatchObject({ kind: 'drag', button: 'left' });
    expect(right && 'angle' in right ? right.angle : NaN).toBe(0);
    expect(p.handle({ type: 'move', x: 112, y: 100, time: 30 })).toEqual([]); // too small a step
    const [down] = p.handle({ type: 'move', x: 110, y: 120, time: 40 });
    expect(down && 'angle' in down ? down.angle : NaN).toBe(90); // screen y grows downwards
    const [upLeft] = p.handle({ type: 'move', x: 95, y: 105, time: 50 });
    expect(upLeft && 'angle' in upLeft ? upLeft.angle : NaN).toBe(-135);
    expect(p.handle({ type: 'up', button: 1, x: 95, y: 105, time: 60 })).toEqual([{ kind: 'release', button: 'left', time: 60 }]);
  });

  it('moving without a button pressed says nothing, and a drag is never a double-click', () => {
    const p = new PointerTracker();
    expect(p.handle({ type: 'move', x: 50, y: 50, time: 0 })).toEqual([]);
    p.handle({ type: 'down', button: 1, x: 0, y: 0, time: 100 });
    p.handle({ type: 'move', x: 40, y: 0, time: 120 });
    p.handle({ type: 'up', button: 1, x: 40, y: 0, time: 140 });
    expect(kinds(p.handle({ type: 'down', button: 1, x: 40, y: 0, time: 200 }))).toEqual(['press']);
  });

  it('reset forgets a press in progress', () => {
    const p = new PointerTracker();
    p.handle({ type: 'down', button: 1, x: 0, y: 0, time: 0 });
    p.reset();
    expect(p.handle({ type: 'move', x: 50, y: 0, time: 10 })).toEqual([]);
  });
});
