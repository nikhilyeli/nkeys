import { describe, expect, it } from 'vitest';
import { DEFAULT_OVERLAY_CONFIG, parseColumns, sanitizeConfig } from '../src/shared/config.ts';

describe('overlay config', () => {
  it('defaults to Windows + macOS columns, 2 s hold, 300 ms fade, 3 cards (D13, PLAN §7.4)', () => {
    expect(DEFAULT_OVERLAY_CONFIG).toEqual({
      columns: ['win', 'mac'],
      holdMs: 2_000,
      fadeMs: 300,
      enterMs: 140,
      maxCards: 3,
      showApp: false,
    });
  });

  it('parses a columns list into canonical order, ignoring unknowns and repeats', () => {
    expect(parseColumns('linux,win,mac,win')).toEqual(['win', 'mac', 'linux']);
    expect(parseColumns(' mac ')).toEqual(['mac']);
    expect(parseColumns('ios,nope')).toBeUndefined();
    expect(parseColumns('')).toBeUndefined();
  });

  it('keeps valid fields and falls back to defaults for the rest', () => {
    expect(sanitizeConfig({ columns: ['linux', 'win'], showApp: true, holdMs: 'x' })).toEqual({
      ...DEFAULT_OVERLAY_CONFIG,
      columns: ['win', 'linux'],
      showApp: true,
    });
    expect(sanitizeConfig(null)).toEqual(DEFAULT_OVERLAY_CONFIG);
    expect(sanitizeConfig({ columns: [] }).columns).toEqual(['win', 'mac']);
  });

  it('clamps timings and card count to sane ranges', () => {
    const c = sanitizeConfig({ holdMs: 50, fadeMs: 99_999, enterMs: -5, maxCards: 40 });
    expect(c).toMatchObject({ holdMs: 500, fadeMs: 2_000, enterMs: 0, maxCards: 5 });
  });
});
