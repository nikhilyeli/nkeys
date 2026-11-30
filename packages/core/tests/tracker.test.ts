import { describe, expect, it } from 'vitest';
import { KeyTracker } from '../src/tracker.ts';
import { down, up } from './helpers.ts';

describe('KeyTracker', () => {
  it('emits nothing for modifiers alone', () => {
    const t = new KeyTracker();
    expect(t.handle(down('Ctrl', 0))).toBeNull();
    expect(t.handle(up('Ctrl', 10))).toBeNull();
  });

  it('reports held modifiers with a key press', () => {
    const t = new KeyTracker();
    t.handle(down('Ctrl', 0));
    t.handle(down('Shift', 1));
    expect(t.handle(down('J', 2))).toEqual({ kind: 'press', key: 'J', mods: ['Ctrl', 'Shift'], repeat: false, time: 2 });
    expect(t.handle(up('J', 3))).toEqual({ kind: 'release', key: 'J', time: 3 });
  });

  it('tracks left and right modifiers separately', () => {
    const t = new KeyTracker();
    t.handle(down('Ctrl', 0));
    t.handle(down('CtrlRight', 1));
    t.handle(up('Ctrl', 2));
    expect(t.handle(down('J', 3))).toMatchObject({ mods: ['CtrlRight'] });
    t.handle(up('CtrlRight', 4));
    expect(t.handle(down('K', 5))).toMatchObject({ mods: [] });
  });

  it('flags OS auto-repeat (keydown while already down)', () => {
    const t = new KeyTracker();
    expect(t.handle(down('BracketRight', 0))).toMatchObject({ repeat: false });
    expect(t.handle(down('BracketRight', 40))).toMatchObject({ repeat: true });
    t.handle(up('BracketRight', 80));
    expect(t.handle(down('BracketRight', 120))).toMatchObject({ repeat: false });
  });

  it('does not treat a key as repeating after a long gap (missed keyup)', () => {
    const t = new KeyTracker();
    t.handle(down('J', 0));
    expect(t.handle(down('J', 5_000))).toMatchObject({ repeat: false });
  });

  it('ignores unknown keycodes', () => {
    const t = new KeyTracker();
    expect(t.handle({ type: 'down', keycode: 0xffff, time: 0 })).toBeNull();
  });

  it('reset clears stuck modifiers and keys (lock, unlock, suspend, resume)', () => {
    const t = new KeyTracker();
    t.handle(down('Ctrl', 0));
    t.handle(down('J', 1));
    t.reset();
    expect(t.heldModifiers).toEqual([]);
    expect(t.handle(down('J', 2))).toEqual({ kind: 'press', key: 'J', mods: [], repeat: false, time: 2 });
  });
});
