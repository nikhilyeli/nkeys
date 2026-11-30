import type { DisplayMode } from '@nkeys/core';
import { DEFAULT_OVERLAY_CONFIG, sanitizeConfig, type OverlayConfig } from '../shared/config';
import type { ImportIo } from './imports';
import type { PackChoice } from './packSelector';

/**
 * Settings saved in userData/settings.json: theme, colours, columns, display mode and the pinned pack.
 * Minimal persistence ahead of the settings window (phase 9). Command-line flags override them per session.
 */
export interface Settings {
  readonly version: 1;
  readonly overlay: OverlayConfig;
  readonly displayMode: DisplayMode;
  readonly pack: PackChoice;
  /** Online catalog updates (D10): on by default, weekly. */
  readonly catalog: { readonly enabled: boolean };
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  overlay: DEFAULT_OVERLAY_CONFIG,
  displayMode: 'shortcuts',
  pack: { mode: 'auto' },
  catalog: { enabled: true },
};

function sanitizePack(raw: unknown): PackChoice {
  const p = (typeof raw === 'object' && raw !== null ? raw : {}) as { mode?: unknown; packId?: unknown };
  if (p.mode === 'pinned' && (p.packId === null || typeof p.packId === 'string')) return { mode: 'pinned', packId: p.packId };
  return { mode: 'auto' };
}

export function sanitizeSettings(raw: unknown): Settings {
  const s = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    version: 1,
    overlay: sanitizeConfig(s['overlay']),
    displayMode: s['displayMode'] === 'all' ? 'all' : 'shortcuts',
    pack: sanitizePack(s['pack']),
    catalog: { enabled: (s['catalog'] as { enabled?: unknown } | undefined)?.enabled !== false },
  };
}

/** Per-session overrides from command-line flags. */
export interface SettingsOverrides {
  readonly overlay?: Partial<OverlayConfig>;
  readonly displayMode?: DisplayMode;
  readonly pack?: PackChoice;
}

export function effectiveSettings(saved: Settings, overrides: SettingsOverrides): Settings {
  return {
    version: 1,
    overlay: overrides.overlay ? { ...saved.overlay, ...overrides.overlay } : saved.overlay,
    displayMode: overrides.displayMode ?? saved.displayMode,
    pack: overrides.pack ?? saved.pack,
    catalog: saved.catalog,
  };
}

/** Drop one override so a change made in the tray takes effect (and is the one saved). */
export function withoutOverride(overrides: SettingsOverrides, key: keyof OverlayConfig | 'displayMode' | 'pack'): SettingsOverrides {
  if (key === 'displayMode' || key === 'pack') {
    const { [key]: _drop, ...rest } = overrides;
    return rest;
  }
  if (!overrides.overlay || !(key in overrides.overlay)) return overrides;
  const { [key]: _drop, ...overlay } = overrides.overlay;
  return { ...overrides, overlay };
}

export class SettingsStore {
  readonly #io: ImportIo;
  readonly #path: string;

  constructor(io: ImportIo, path: string) {
    this.#io = io;
    this.#path = path;
  }

  async load(): Promise<Settings> {
    const text = await this.#io.readText(this.#path);
    if (text === undefined) return DEFAULT_SETTINGS;
    try {
      return sanitizeSettings(JSON.parse(text));
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  async save(settings: Settings): Promise<void> {
    await this.#io.writeText(this.#path, JSON.stringify(settings, null, 2));
  }
}
