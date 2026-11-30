import { PLATFORMS, isPlatform, type Platform } from '@nkeys/core';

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
}

export const DEFAULT_OVERLAY_CONFIG: OverlayConfig = {
  columns: ['win', 'mac'],
  holdMs: 2_000,
  fadeMs: 300,
  enterMs: 140,
  maxCards: 3,
  showApp: false,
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
  };
}
