import { PLATFORMS, isPlatform, type Platform } from '@nkeys/core';

/** Light, Dark, or follow the OS (default; D15). */
export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Colour presets for accents (held border, ×N, highlights). */
export const ACCENTS = ['blue', 'violet', 'green', 'amber', 'rose', 'graphite'] as const;
export type Accent = (typeof ACCENTS)[number];

/** How the overlay draws badges. Sent from main to renderer; persisted by the settings in phase 9. */
export interface OverlayConfig {
  /** Platform columns to show (D13). Linux is hidden on a card when it matches Windows. */
  readonly columns: readonly Platform[];
  /** How long a card stays after its last update (PLAN §7.4). */
  readonly holdMs: number;
  readonly fadeMs: number;
  readonly enterMs: number;
  readonly maxCards: number;
  /** Show the app name on each card. */
  readonly showApp: boolean;
  readonly theme: Theme;
  readonly accent: Accent;
  /** Card background opacity, 0.5–1. */
  readonly opacity: number;
}

export const DEFAULT_OVERLAY_CONFIG: OverlayConfig = {
  columns: ['win', 'mac'],
  holdMs: 2_000,
  fadeMs: 300,
  enterMs: 140,
  maxCards: 3,
  showApp: false,
  theme: 'auto',
  accent: 'blue',
  opacity: 0.94,
};

function canonicalColumns(values: readonly unknown[]): Platform[] | undefined {
  const set = new Set(values.filter((v): v is Platform => typeof v === 'string' && isPlatform(v)));
  const columns = PLATFORMS.filter((p) => set.has(p));
  return columns.length > 0 ? columns : undefined;
}

/** Parse `win,mac,linux` (any order) into canonical order. Undefined if nothing valid. */
export function parseColumns(text: string): Platform[] | undefined {
  return canonicalColumns(text.split(',').map((s) => s.trim()));
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Accept a partial or untrusted config; invalid fields fall back to defaults, numbers are clamped. */
export function sanitizeConfig(input: unknown): OverlayConfig {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const d = DEFAULT_OVERLAY_CONFIG;
  return {
    columns: (Array.isArray(raw['columns']) && canonicalColumns(raw['columns'])) || d.columns,
    holdMs: clamp(raw['holdMs'], 500, 10_000, d.holdMs),
    fadeMs: clamp(raw['fadeMs'], 0, 2_000, d.fadeMs),
    enterMs: clamp(raw['enterMs'], 0, 1_000, d.enterMs),
    maxCards: clamp(raw['maxCards'], 1, 5, d.maxCards),
    showApp: typeof raw['showApp'] === 'boolean' ? raw['showApp'] : d.showApp,
    theme: oneOf(THEMES, raw['theme'], d.theme),
    accent: oneOf(ACCENTS, raw['accent'], d.accent),
    opacity: typeof raw['opacity'] === 'number' && Number.isFinite(raw['opacity']) ? Math.min(1, Math.max(0.5, Math.round(raw['opacity'] * 100) / 100)) : d.opacity,
  };
}

function oneOf<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Attributes for the overlay's <html>: no `theme` means "auto", left to prefers-color-scheme. */
export function themeAttributes(config: OverlayConfig): { theme?: 'light' | 'dark'; accent: Accent; opacity: string } {
  return { ...(config.theme === 'auto' ? {} : { theme: config.theme }), accent: config.accent, opacity: String(config.opacity) };
}
