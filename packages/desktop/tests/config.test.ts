import { describe, expect, it } from 'vitest';
import { ACCENTS, DEFAULT_OVERLAY_CONFIG, POSITIONS, appearanceStyle, parseColumns, sanitizeConfig, themeAttributes } from '../src/shared/config.ts';

describe('overlay config', () => {
  it('defaults to Windows + macOS columns, 2 s hold, 300 ms fade, 3 cards (D13, PLAN §7.4)', () => {
    expect(DEFAULT_OVERLAY_CONFIG).toEqual({
      columns: ['win', 'mac'],
      holdMs: 2_000,
      fadeMs: 300,
      enterMs: 140,
      maxCards: 3,
      showApp: false,
      theme: 'auto',
      accent: 'blue',
      opacity: 0.94,
      position: 'bottom-center',
      offsetX: 0,
      offsetY: 0,
      displayId: null,
      scale: 1,
      textColor: '',
      fontFamily: 'system',
      customFont: '',
      fontWeight: 600,
      italic: false,
      mouseRing: 'clicks',
      mouseWidget: false,
    });
  });

  it('accepts the mouse ring and widget settings, rejecting unknown ring modes (D27)', () => {
    expect(sanitizeConfig({ mouseRing: 'always', mouseWidget: true })).toMatchObject({ mouseRing: 'always', mouseWidget: true });
    expect(sanitizeConfig({ mouseRing: 'sometimes', mouseWidget: 'yes' })).toMatchObject({ mouseRing: 'clicks', mouseWidget: false });
  });

  it('accepts placement, size, transparency, text colour and font settings (D25)', () => {
    expect(
      sanitizeConfig({
        position: 'top-left',
        offsetX: 40,
        offsetY: -20,
        displayId: 2779098405,
        scale: 1.5,
        opacity: 0.3,
        textColor: '#FFCC00',
        fontFamily: 'custom',
        customFont: 'Roboto Condensed',
        fontWeight: 700,
        italic: true,
      }),
    ).toMatchObject({
      position: 'top-left',
      offsetX: 40,
      offsetY: -20,
      displayId: 2779098405,
      scale: 1.5,
      opacity: 0.3,
      textColor: '#ffcc00',
      fontFamily: 'custom',
      customFont: 'Roboto Condensed',
      fontWeight: 700,
      italic: true,
    });
  });

  it('rejects or clamps bad appearance values', () => {
    const c = sanitizeConfig({
      position: 'middle',
      offsetX: 99_999,
      offsetY: -99_999,
      displayId: 'x',
      scale: 9,
      opacity: 0.05,
      textColor: 'red; background: url(x)',
      fontFamily: 'comic',
      customFont: 'Evil"; } body { color: red',
      fontWeight: 650,
      italic: 'yes',
    });
    expect(c).toMatchObject({
      position: 'bottom-center',
      offsetX: 600,
      offsetY: -600,
      displayId: null,
      scale: 1.75,
      opacity: 0.3,
      textColor: '',
      fontFamily: 'system',
      customFont: '',
      fontWeight: 600,
      italic: false,
    });
    expect(sanitizeConfig({ scale: 0.1 }).scale).toBe(0.75);
  });

  it('lists the placement presets', () => {
    expect(POSITIONS).toEqual(['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']);
  });

  it('accepts themes, colour presets and opacity, falling back for unknown values (D15)', () => {
    expect(sanitizeConfig({ theme: 'light', accent: 'rose', opacity: 0.8 })).toMatchObject({ theme: 'light', accent: 'rose', opacity: 0.8 });
    expect(sanitizeConfig({ theme: 'neon', accent: 'plaid', opacity: 3 })).toMatchObject({ theme: 'auto', accent: 'blue', opacity: 1 });
    expect(sanitizeConfig({ opacity: 0.1 }).opacity).toBe(0.3);
    expect(ACCENTS).toEqual(['blue', 'violet', 'green', 'amber', 'rose', 'graphite']);
  });

  it('turns a config into document theme attributes (auto leaves it to the OS)', () => {
    expect(themeAttributes(DEFAULT_OVERLAY_CONFIG)).toEqual({ accent: 'blue', opacity: '0.94' });
    expect(themeAttributes({ ...DEFAULT_OVERLAY_CONFIG, theme: 'dark', accent: 'green' })).toEqual({ theme: 'dark', accent: 'green', opacity: '0.94' });
  });

  it('parses a columns list in the given order (primary platform first), ignoring unknowns and repeats', () => {
    expect(parseColumns('linux,win,mac,win')).toEqual(['linux', 'win', 'mac']);
    expect(parseColumns('mac,win')).toEqual(['mac', 'win']);
    expect(parseColumns(' mac ')).toEqual(['mac']);
    expect(parseColumns('ios,nope')).toBeUndefined();
    expect(parseColumns('')).toBeUndefined();
  });

  it('keeps valid fields and falls back to defaults for the rest', () => {
    expect(sanitizeConfig({ columns: ['linux', 'win'], showApp: true, holdMs: 'x' })).toEqual({
      ...DEFAULT_OVERLAY_CONFIG,
      columns: ['linux', 'win'],
      showApp: true,
    });
    expect(sanitizeConfig(null)).toEqual(DEFAULT_OVERLAY_CONFIG);
    expect(sanitizeConfig({ columns: [] }).columns).toEqual(['win', 'mac']);
  });

  it('clamps timings and card count to sane ranges', () => {
    const c = sanitizeConfig({ holdMs: 50, fadeMs: 99_999, enterMs: -5, maxCards: 40 });
    expect(c.theme).toBe('auto');
    expect(c).toMatchObject({ holdMs: 500, fadeMs: 2_000, enterMs: 0, maxCards: 5 });
  });
});

describe('appearanceStyle', () => {
  it('turns appearance settings into data attributes and CSS variables for the overlay', () => {
    expect(appearanceStyle(DEFAULT_OVERLAY_CONFIG)).toEqual({
      position: 'bottom-center',
      vars: {
        '--scale': '1',
        '--font-family': "system-ui, -apple-system, 'Segoe UI', Ubuntu, sans-serif",
        '--font-weight': '600',
        '--font-style': 'normal',
      },
    });
    const custom = appearanceStyle({ ...DEFAULT_OVERLAY_CONFIG, position: 'top-right', scale: 1.25, textColor: '#ffcc00', fontFamily: 'custom', customFont: 'Roboto', italic: true });
    expect(custom).toEqual({
      position: 'top-right',
      vars: {
        '--scale': '1.25',
        '--font-family': '"Roboto", system-ui, sans-serif',
        '--font-weight': '600',
        '--font-style': 'italic',
        '--custom-text': '#ffcc00',
      },
    });
    expect(appearanceStyle({ ...DEFAULT_OVERLAY_CONFIG, fontFamily: 'custom', customFont: '' }).vars['--font-family']).toMatch(/^system-ui/);
  });
});

describe('sanitizeOverlayPatch (changes from the settings window)', () => {
  it('keeps only known settings, each validated', async () => {
    const { sanitizeOverlayPatch } = await import('../src/shared/config.ts');
    expect(sanitizeOverlayPatch({ position: 'top-right', scale: 9, textColor: '#ABCDEF', nope: 1, __proto__: { x: 1 } })).toEqual({
      position: 'top-right',
      scale: 1.75,
      textColor: '#abcdef',
    });
    expect(sanitizeOverlayPatch({ fontFamily: 'comic' })).toEqual({ fontFamily: 'system' });
    expect(sanitizeOverlayPatch('junk')).toEqual({});
    expect(sanitizeOverlayPatch({ displayId: null })).toEqual({ displayId: null });
  });

  it('lists the appearance settings that "Reset appearance" restores', async () => {
    const { APPEARANCE_KEYS } = await import('../src/shared/config.ts');
    expect(APPEARANCE_KEYS).toEqual(['position', 'offsetX', 'offsetY', 'displayId', 'scale', 'opacity', 'textColor', 'fontFamily', 'customFont', 'fontWeight', 'italic', 'mouseRing', 'mouseWidget']);
  });
});
