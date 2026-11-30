import { describe, expect, it } from 'vitest';
import { Classifier, DEFAULT_SINGLE_KEYS, type ClassifyContext } from '../src/classify.ts';
import type { KeyName, PhysicalModifier } from '../src/keymap.ts';
import { comboId, parseCombo } from '../src/translate.ts';
import type { KeyPress } from '../src/tracker.ts';
import type { Platform } from '../src/types.ts';

const press = (key: KeyName, mods: PhysicalModifier[] = [], time = 0, repeat = false): KeyPress => ({
  kind: 'press',
  key,
  mods,
  repeat,
  time,
});

const ctx = (listed: string[] = [], singleKeys: readonly KeyName[] = DEFAULT_SINGLE_KEYS): ClassifyContext => {
  const ids = new Set(listed.map((t) => comboId(parseCombo(t, 'neutral'))));
  return { singleKeys: new Set(singleKeys), isListed: (c) => ids.has(comboId(c)) };
};

const shows = (c: Classifier, p: KeyPress, context = ctx()): boolean => c.classify(p, context).show;
const reason = (c: Classifier, p: KeyPress, context = ctx()): string | undefined => {
  const d = c.classify(p, context);
  return d.show ? undefined : d.reason;
};

const make = (platform: Platform = 'win', ignoreAltGr = true) => new Classifier({ platform, ignoreAltGr });

describe('§7.2 which keys show', () => {
  it('Ctrl, Cmd or Alt + any non-modifier key → show', () => {
    expect(shows(make('win'), press('J', ['Ctrl']))).toBe(true);
    expect(shows(make('linux'), press('J', ['CtrlRight']))).toBe(true);
    expect(shows(make('mac'), press('J', ['Meta']))).toBe(true);
    expect(shows(make('win'), press('Backspace', ['Alt']))).toBe(true);
    expect(shows(make('mac'), press('Q', ['Alt']))).toBe(true);
    expect(shows(make('mac'), press('F', ['Ctrl', 'Meta']))).toBe(true);
  });

  it('the shown combo is neutral', () => {
    const d = make('mac').classify(press('J', ['Meta', 'Shift']), ctx());
    expect(d.show && comboId(d.combo)).toBe('Mod+Shift+J');
  });

  it('Shift + F-key, Tab, arrows or other non-printing key → show', () => {
    for (const k of ['F5', 'Tab', 'ArrowLeft', 'Enter', 'Escape', 'Delete', 'PageDown'] as const) {
      expect(shows(make(), press(k, ['Shift']))).toBe(true);
    }
  });

  it('Shift + printable key → show only if the active pack lists it (D1)', () => {
    const c = make();
    const context = ctx(['Shift+BracketRight']);
    expect(shows(c, press('BracketRight', ['Shift']), context)).toBe(true);
    expect(reason(c, press('A', ['Shift'], 5_000), context)).toBe('shift-typing');
    expect(reason(c, press('Space', ['ShiftRight'], 10_000), context)).toBe('shift-typing');
  });

  it("pack's singleKeys alone → show", () => {
    const c = make();
    const context = ctx([], ['Space', 'B']);
    expect(shows(c, press('B', [], 0), context)).toBe(true);
    expect(reason(c, press('F', [], 5_000), context)).toBe('single-key');
  });

  it('no pack active → default single keys Space, Tab, F, [, ]', () => {
    expect(DEFAULT_SINGLE_KEYS).toEqual(['Space', 'Tab', 'F', 'BracketLeft', 'BracketRight']);
    let t = 0;
    for (const k of DEFAULT_SINGLE_KEYS) {
      expect(shows(make(), press(k, [], (t += 5_000)))).toBe(true);
    }
  });

  it('single keys are suppressed during a typing burst (D2)', () => {
    const c = make();
    // "the " — t, h, e typed quickly, then Space
    c.classify(press('T', [], 0), ctx());
    c.classify(press('H', [], 80), ctx());
    c.classify(press('E', [], 160), ctx());
    expect(reason(c, press('Space', [], 240))).toBe('typing-burst');
  });

  it('one printable key before a single key is not a burst (B then ] still shows)', () => {
    const c = make();
    c.classify(press('B', [], 0), ctx());
    expect(shows(c, press('BracketRight', [], 300))).toBe(true);
  });

  it('typing burst ends after the 1 s window', () => {
    const c = make();
    c.classify(press('T', [], 0), ctx());
    c.classify(press('H', [], 100), ctx());
    expect(shows(c, press('Space', [], 1_200))).toBe(true);
  });

  it('shifted capitals count as typing', () => {
    const c = make();
    c.classify(press('H', ['Shift'], 0), ctx());
    c.classify(press('I', [], 100), ctx());
    expect(reason(c, press('Space', [], 200))).toBe('typing-burst');
  });

  it('shortcuts do not count as typing', () => {
    const c = make();
    c.classify(press('J', ['Ctrl'], 0), ctx());
    c.classify(press('T', ['Ctrl'], 100), ctx());
    expect(shows(c, press('Space', [], 200))).toBe(true);
  });

  it('typing burst never hides combos with Ctrl/Cmd/Alt', () => {
    const c = make();
    c.classify(press('A', [], 0), ctx());
    c.classify(press('B', [], 50), ctx());
    expect(shows(c, press('Z', ['Ctrl'], 100))).toBe(true);
  });

  it('any other single key → ignore', () => {
    expect(reason(make(), press('J'))).toBe('single-key');
    expect(reason(make(), press('F5'))).toBe('single-key');
    expect(reason(make(), press('Enter'))).toBe('single-key');
  });

  it('AltGr (right Alt + left Ctrl on Windows) → ignore', () => {
    expect(reason(make('win'), press('Q', ['Ctrl', 'AltRight']))).toBe('altgr');
  });

  it('AltGr rule can be turned off', () => {
    expect(shows(make('win', false), press('Q', ['Ctrl', 'AltRight']))).toBe(true);
  });

  it('AltGr rule only applies on Windows; right Ctrl + right Alt is a real shortcut', () => {
    expect(shows(make('mac'), press('Q', ['Ctrl', 'AltRight']))).toBe(true);
    expect(shows(make('win'), press('Q', ['CtrlRight', 'AltRight']))).toBe(true);
  });

  it('auto-repeat: [, ] and arrows pass through; others show once', () => {
    const c = make();
    expect(shows(c, press('BracketRight', [], 0, true))).toBe(true);
    expect(shows(c, press('ArrowUp', ['Shift'], 0, true))).toBe(true);
    expect(reason(c, press('J', ['Ctrl'], 0, true))).toBe('auto-repeat');
    expect(reason(c, press('Space', [], 0, true))).toBe('auto-repeat');
  });

  it('reset clears typing history', () => {
    const c = make();
    c.classify(press('A', [], 0), ctx());
    c.classify(press('B', [], 50), ctx());
    c.reset();
    expect(shows(c, press('Space', [], 100))).toBe(true);
  });
});
