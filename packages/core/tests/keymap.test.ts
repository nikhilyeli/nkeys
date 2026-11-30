import { describe, expect, it } from 'vitest';
import { KEYCODES, isKeyName, isModifierKey, isPrintableKey, isRepeatCountable, keyNameFromCode } from '../src/keymap.ts';

describe('keymap', () => {
  it('maps uiohook keycodes to key names', () => {
    expect(keyNameFromCode(0x0024)).toBe('J');
    expect(keyNameFromCode(0x001a)).toBe('BracketLeft');
    expect(keyNameFromCode(0x0e5b)).toBe('Meta');
    expect(keyNameFromCode(0xe04b)).toBe('ArrowLeft');
    expect(keyNameFromCode(0x000b)).toBe('0');
  });

  it('returns undefined for unknown keycodes', () => {
    expect(keyNameFromCode(0xffff)).toBeUndefined();
  });

  it('has no duplicate keycodes', () => {
    const codes = Object.values(KEYCODES);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('recognises left and right modifiers', () => {
    for (const k of ['Ctrl', 'CtrlRight', 'Alt', 'AltRight', 'Shift', 'ShiftRight', 'Meta', 'MetaRight'] as const) {
      expect(isModifierKey(k)).toBe(true);
    }
    expect(isModifierKey('J')).toBe(false);
  });

  it('classifies printable keys', () => {
    for (const k of ['A', '7', 'Space', 'BracketLeft', 'Quote', 'Numpad5'] as const) expect(isPrintableKey(k)).toBe(true);
    for (const k of ['F5', 'Tab', 'Enter', 'ArrowUp', 'Escape', 'Backspace', 'Delete'] as const) {
      expect(isPrintableKey(k)).toBe(false);
    }
  });

  it('marks brackets and arrows as repeat-countable', () => {
    for (const k of ['BracketLeft', 'BracketRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const) {
      expect(isRepeatCountable(k)).toBe(true);
    }
    expect(isRepeatCountable('J')).toBe(false);
    expect(isRepeatCountable('Space')).toBe(false);
  });

  it('validates key names', () => {
    expect(isKeyName('BracketRight')).toBe(true);
    expect(isKeyName('toString')).toBe(false);
    expect(isKeyName('j')).toBe(false);
  });
});

describe('typedChar (US layout)', () => {
  it('types letters, digits and punctuation, with Shift', async () => {
    const { typedChar } = await import('../src/keymap.ts');
    expect(typedChar('A', false)).toBe('a');
    expect(typedChar('A', true)).toBe('A');
    expect(typedChar('1', true)).toBe('!');
    expect(typedChar('0', true)).toBe(')');
    expect(typedChar('Minus', true)).toBe('_');
    expect(typedChar('Quote', false)).toBe("'");
    expect(typedChar('Space', false)).toBe(' ');
    expect(typedChar('Numpad7', false)).toBe('7');
    expect(typedChar('NumpadAdd', false)).toBe('+');
    expect(typedChar('Enter', false)).toBeUndefined();
  });
});
