import { describe, expect, it } from 'vitest';
import { parseBooleanSetting, parseWindowsStickyKeys } from '../src/main/stickyKeys.ts';

describe('Sticky Keys setting (D26)', () => {
  const reg = (value: string) =>
    `\r\nHKEY_CURRENT_USER\\Control Panel\\Accessibility\\StickyKeys\r\n    Flags    REG_SZ    ${value}\r\n\r\n`;

  it('reads the Windows flags: bit 1 means on', () => {
    expect(parseWindowsStickyKeys(reg('510'))).toBe(false); // Windows default: hotkey allowed, feature off
    expect(parseWindowsStickyKeys(reg('511'))).toBe(true);
    expect(parseWindowsStickyKeys('    Flags    REG_DWORD    0x1fb')).toBe(true);
  });

  it('gives up on output it does not understand', () => {
    expect(parseWindowsStickyKeys('ERROR: The system was unable to find the specified registry key or value.')).toBeUndefined();
    expect(parseWindowsStickyKeys(reg('abc'))).toBeUndefined();
  });

  it('reads macOS defaults and GNOME gsettings booleans', () => {
    expect(parseBooleanSetting('1\n')).toBe(true);
    expect(parseBooleanSetting('0\n')).toBe(false);
    expect(parseBooleanSetting('true\n')).toBe(true);
    expect(parseBooleanSetting('false')).toBe(false);
    expect(parseBooleanSetting('The domain/default pair does not exist')).toBeUndefined();
  });
});
