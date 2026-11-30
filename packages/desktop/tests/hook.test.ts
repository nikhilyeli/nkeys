import { describe, expect, it } from 'vitest';
import { toMouseEvent } from '../src/main/hook.ts';

describe('toMouseEvent (uiohook → nKeys)', () => {
  it('maps presses, releases, moves, drags and wheel; ignores everything else', () => {
    expect(toMouseEvent({ type: 7, button: 2, x: 5, y: 6 })).toEqual({ type: 'down', button: 2, x: 5, y: 6 });
    expect(toMouseEvent({ type: 8, button: 1, x: 5, y: 6 })).toEqual({ type: 'up', button: 1, x: 5, y: 6 });
    expect(toMouseEvent({ type: 9, x: 1, y: 2 })).toEqual({ type: 'move', x: 1, y: 2 });
    expect(toMouseEvent({ type: 10, x: 3, y: 4 })).toEqual({ type: 'move', x: 3, y: 4 }); // dragged: only on 'input'
    expect(toMouseEvent({ type: 11, rotation: -1 })).toEqual({ type: 'wheel', rotation: -1 });
    expect(toMouseEvent({ type: 11, rotation: -1, direction: 3 })).toEqual({ type: 'wheel', rotation: -1 });
    expect(toMouseEvent({ type: 11, rotation: 2, direction: 4 })).toEqual({ type: 'wheel', rotation: 2, axis: 'horizontal' });
    expect(toMouseEvent({ type: 6, button: 1 })).toBeUndefined(); // "clicked" duplicates press/release
    expect(toMouseEvent({ type: 4, keycode: 30 })).toBeUndefined();
  });
});
