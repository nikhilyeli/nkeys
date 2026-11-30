import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SettingsStore, effectiveSettings, sanitizeSettings, withoutOverride } from '../src/main/settings.ts';
import { DEFAULT_OVERLAY_CONFIG } from '../src/shared/config.ts';

const memoryIo = (files = new Map<string, string>()) => ({
  files,
  io: {
    readText: async (p: string) => files.get(p),
    writeText: async (p: string, t: string) => {
      files.set(p, t);
    },
  },
});

describe('settings', () => {
  it('defaults: follow the system theme, shortcuts only, automatic pack', () => {
    expect(DEFAULT_SETTINGS).toEqual({ version: 1, overlay: DEFAULT_OVERLAY_CONFIG, displayMode: 'shortcuts', pack: { mode: 'auto' }, catalog: { enabled: true } });
    expect(DEFAULT_SETTINGS.overlay.theme).toBe('auto');
  });

  it('sanitizes stored settings field by field', () => {
    expect(sanitizeSettings({ overlay: { theme: 'light', accent: 'nope' }, displayMode: 'all', pack: { mode: 'pinned', packId: 'figma.figma' } })).toEqual({
      version: 1,
      overlay: { ...DEFAULT_OVERLAY_CONFIG, theme: 'light' },
      displayMode: 'all',
      pack: { mode: 'pinned', packId: 'figma.figma' },
      catalog: { enabled: true },
    });
    expect(sanitizeSettings({ catalog: { enabled: false } }).catalog).toEqual({ enabled: false });
    expect(sanitizeSettings({ displayMode: 'everything', pack: { mode: 'pinned', packId: 5 } })).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ pack: { mode: 'pinned', packId: null } }).pack).toEqual({ mode: 'pinned', packId: null });
    expect(sanitizeSettings('junk')).toEqual(DEFAULT_SETTINGS);
  });

  it('loads defaults when there is no file or it is broken, and round-trips a save', async () => {
    const { io, files } = memoryIo();
    const store = new SettingsStore(io, '/u/settings.json');
    expect(await store.load()).toEqual(DEFAULT_SETTINGS);
    files.set('/u/settings.json', '{ not json');
    expect(await store.load()).toEqual(DEFAULT_SETTINGS);
    const changed = { ...DEFAULT_SETTINGS, displayMode: 'all' as const, overlay: { ...DEFAULT_OVERLAY_CONFIG, theme: 'dark' as const, accent: 'rose' as const } };
    await store.save(changed);
    expect(await store.load()).toEqual(changed);
  });

  it('command-line overrides apply on top of saved settings without being saved', () => {
    const saved = { ...DEFAULT_SETTINGS, overlay: { ...DEFAULT_OVERLAY_CONFIG, theme: 'dark' as const } };
    const effective = effectiveSettings(saved, { overlay: { columns: ['win', 'mac', 'linux'] }, displayMode: 'all' });
    expect(effective.overlay).toMatchObject({ theme: 'dark', columns: ['win', 'mac', 'linux'] });
    expect(effective.displayMode).toBe('all');
    expect(effectiveSettings(saved, {})).toEqual(saved);
  });

  it('a tray change clears the matching override so the tray wins', () => {
    const overrides = { overlay: { theme: 'light' as const, columns: ['win' as const] }, displayMode: 'all' as const };
    expect(withoutOverride(overrides, 'theme')).toEqual({ overlay: { columns: ['win'] }, displayMode: 'all' });
    expect(withoutOverride(overrides, 'displayMode')).toEqual({ overlay: { theme: 'light', columns: ['win'] } });
  });
});
