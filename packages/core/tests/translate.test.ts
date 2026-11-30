import { describe, expect, it } from 'vitest';
import type { PhysicalModifier } from '../src/keymap.ts';
import { ComboParseError, comboId, formatCombo, keyLabel, makeCombo, neutralFromPhysical, parseCombo, renderColumn } from '../src/translate.ts';
import type { Platform } from '../src/types.ts';

// §7.3: neutral modifier ← key captured on Windows / macOS / Linux (null = no such key there)
describe('§7.3 neutral modifiers from captured keys', () => {
  const rows: [string, PhysicalModifier | null, PhysicalModifier | null, PhysicalModifier | null][] = [
    ['Mod', 'Ctrl', 'Meta', 'Ctrl'],
    ['Alt', 'Alt', 'Alt', 'Alt'],
    ['Shift', 'Shift', 'Shift', 'Shift'],
    ['MacCtrl', null, 'Ctrl', null],
    ['Super', 'Meta', null, 'Meta'],
  ];
  for (const [neutral, win, mac, linux] of rows) {
    const captured: [Platform, PhysicalModifier | null][] = [
      ['win', win],
      ['mac', mac],
      ['linux', linux],
    ];
    for (const [platform, physical] of captured) {
      if (!physical) continue;
      it(`${physical} on ${platform} → ${neutral}`, () => {
        expect(neutralFromPhysical([physical], platform)).toEqual([neutral]);
      });
    }
  }

  it('treats right-hand modifiers like left-hand ones', () => {
    expect(neutralFromPhysical(['CtrlRight', 'ShiftRight'], 'win')).toEqual(['Mod', 'Shift']);
    expect(neutralFromPhysical(['MetaRight', 'AltRight'], 'mac')).toEqual(['Mod', 'Alt']);
  });

  it('dedupes left + right of the same modifier', () => {
    expect(neutralFromPhysical(['Ctrl', 'CtrlRight'], 'linux')).toEqual(['Mod']);
  });
});

describe('§7.3 labels per platform', () => {
  // combo, Windows, macOS, Linux ("–" = no equivalent on that platform, D7)
  const rows: [string, string, string, string][] = [
    ['Mod+J', 'Ctrl J', '⌘ J', 'Ctrl J'],
    ['Alt+J', 'Alt J', '⌥ J', 'Alt J'],
    ['Shift+F5', 'Shift F5', '⇧ F5', 'Shift F5'],
    ['MacCtrl+J', '–', '⌃ J', '–'],
    ['Super+J', '⊞ J', '–', 'Super J'],
    ['Backspace', 'Backspace', '⌫', 'Backspace'],
    ['Enter', 'Enter', '↩', 'Enter'],
  ];
  const show = (c: readonly string[] | null): string => (c ? c.join(' ') : '–');
  for (const [text, win, mac, linux] of rows) {
    it(text, () => {
      const combo = parseCombo(text, 'neutral');
      expect(show(renderColumn(combo, 'win'))).toBe(win);
      expect(show(renderColumn(combo, 'mac'))).toBe(mac);
      expect(show(renderColumn(combo, 'linux'))).toBe(linux);
    });
  }

  it('orders modifiers Ctrl, Alt, Shift on Windows/Linux and ⌃ ⌥ ⇧ ⌘ on macOS', () => {
    const combo = makeCombo(['Shift', 'Mod', 'Alt'], 'E');
    expect(renderColumn(combo, 'win')).toEqual(['Ctrl', 'Alt', 'Shift', 'E']);
    expect(renderColumn(combo, 'linux')).toEqual(['Ctrl', 'Alt', 'Shift', 'E']);
    expect(renderColumn(combo, 'mac')).toEqual(['⌥', '⇧', '⌘', 'E']);
    expect(renderColumn(makeCombo(['Mod', 'MacCtrl', 'Shift', 'Alt'], 'F'), 'mac')).toEqual(['⌃', '⌥', '⇧', '⌘', 'F']);
  });

  it('labels punctuation, arrows and numpad keys', () => {
    expect(keyLabel('BracketLeft', 'win')).toBe('[');
    expect(keyLabel('BracketRight', 'mac')).toBe(']');
    expect(keyLabel('ArrowUp', 'linux')).toBe('↑');
    expect(keyLabel('Escape', 'mac')).toBe('Esc');
    expect(keyLabel('Delete', 'win')).toBe('Del');
    expect(keyLabel('Delete', 'mac')).toBe('⌦');
    expect(keyLabel('Numpad5', 'win')).toBe('Num 5');
    expect(keyLabel('F12', 'mac')).toBe('F12');
  });
});

describe('combo parsing', () => {
  it('parses neutral notation into canonical order', () => {
    expect(comboId(parseCombo('Shift+Mod+J', 'neutral'))).toBe('Mod+Shift+J');
  });

  it('reads platform notation', () => {
    expect(comboId(parseCombo('Ctrl+Alt+K', 'win'))).toBe('Mod+Alt+K');
    expect(comboId(parseCombo('Win+Shift+S', 'win'))).toBe('Super+Shift+S');
    expect(comboId(parseCombo('Cmd+Option+K', 'mac'))).toBe('Mod+Alt+K');
    expect(comboId(parseCombo('Ctrl+Cmd+F', 'mac'))).toBe('Mod+MacCtrl+F');
    expect(comboId(parseCombo('⌘+⇧+Z', 'mac'))).toBe('Mod+Shift+Z');
  });

  it('accepts key aliases and lower-case letters', () => {
    expect(comboId(parseCombo('Shift+]', 'neutral'))).toBe('Shift+BracketRight');
    expect(comboId(parseCombo('mod+j', 'neutral'))).toBe('Mod+J');
    expect(comboId(parseCombo('Esc', 'neutral'))).toBe('Escape');
  });

  it('rejects invalid combos', () => {
    expect(() => parseCombo('', 'neutral')).toThrow(ComboParseError);
    expect(() => parseCombo('Mod+Shift', 'neutral')).toThrow(ComboParseError);
    expect(() => parseCombo('Mod+J+K', 'neutral')).toThrow(ComboParseError);
    expect(() => parseCombo('Ctrl+J', 'neutral')).toThrow(/Mod/);
    expect(() => parseCombo('Mod+Banana', 'neutral')).toThrow(ComboParseError);
  });
});

describe('formatCombo', () => {
  it('writes each platform notation in display order', () => {
    const combo = parseCombo('Mod+Alt+Shift+K', 'neutral');
    expect(formatCombo(combo, 'win')).toBe('Ctrl+Alt+Shift+K');
    expect(formatCombo(combo, 'linux')).toBe('Ctrl+Alt+Shift+K');
    expect(formatCombo(combo, 'mac')).toBe('Option+Shift+Cmd+K');
    expect(formatCombo(combo, 'neutral')).toBe('Mod+Alt+Shift+K');
    expect(formatCombo(parseCombo('Super+S', 'neutral'), 'win')).toBe('Win+S');
    expect(formatCombo(parseCombo('MacCtrl+F', 'neutral'), 'mac')).toBe('Ctrl+F');
  });

  it('returns undefined when the platform lacks a modifier (D7)', () => {
    expect(formatCombo(parseCombo('MacCtrl+F', 'neutral'), 'win')).toBeUndefined();
    expect(formatCombo(parseCombo('Super+S', 'neutral'), 'mac')).toBeUndefined();
  });

  it('round-trips through parseCombo', () => {
    for (const text of ['Mod+J', 'Shift+BracketRight', 'Mod+Alt+G', 'Alt+Backspace', 'Space', 'Mod+Shift+Backquote']) {
      const combo = parseCombo(text, 'neutral');
      for (const n of ['win', 'mac', 'linux', 'neutral'] as const) {
        const written = formatCombo(combo, n);
        expect(written && comboId(parseCombo(written, n))).toBe(comboId(combo));
      }
    }
  });
});

describe('mouse gestures in combos (phase 9b)', () => {
  it('parses gestures as the "key" of a combo, in any notation', () => {
    expect(comboId(parseCombo('Alt+Drag', 'neutral'))).toBe('Alt+Drag');
    expect(comboId(parseCombo('Mod+Click', 'neutral'))).toBe('Mod+Click');
    expect(comboId(parseCombo('Ctrl+Option+Drag', 'mac'))).toBe('MacCtrl+Alt+Drag');
    expect(comboId(parseCombo('Alt+right-click', 'win'))).toBe('Alt+RightClick');
    expect(comboId(parseCombo('Ctrl+scroll', 'linux'))).toBe('Mod+Scroll');
  });

  it('labels gestures for people', () => {
    expect(renderColumn(parseCombo('Alt+RightDrag', 'neutral'), 'win')).toEqual(['Alt', 'Right-drag']);
    expect(renderColumn(parseCombo('Mod+Click', 'neutral'), 'mac')).toEqual(['⌘', 'Click']);
    expect(keyLabel('Scroll', 'linux')).toBe('Scroll');
    expect(keyLabel('MiddleClick', 'win')).toBe('Middle-click');
  });

  it('round-trips through formatCombo', () => {
    const combo = parseCombo('Alt+Shift+Drag', 'neutral');
    expect(formatCombo(combo, 'mac')).toBe('Option+Shift+Drag');
    expect(comboId(parseCombo(formatCombo(combo, 'mac') ?? '', 'mac'))).toBe('Alt+Shift+Drag');
  });
});

describe('renderModifiers (waiting card)', () => {
  it('labels modifiers alone in each platform order; null where one is missing', async () => {
    const { renderModifiers } = await import('../src/translate.ts');
    expect(renderModifiers(['Shift', 'Mod', 'Alt'], 'win')).toEqual(['Ctrl', 'Alt', 'Shift']);
    expect(renderModifiers(['Shift', 'Mod', 'Alt'], 'mac')).toEqual(['⌥', '⇧', '⌘']);
    expect(renderModifiers(['MacCtrl'], 'win')).toBeNull();
  });
});
