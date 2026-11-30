import { PLATFORMS, type BadgeColumns, type Platform } from '@nkeys/core';

/** Shared between the main process, the manager preload and the manager window (D23, D24a). */

export type SourceLayer = 'bundled' | 'catalog' | 'imported' | 'user';

export interface ManagerBinding {
  readonly id?: string;
  readonly action: string;
  /** Keys per platform in that platform's notation, ready to edit (e.g. `Ctrl+J`, `Cmd+J`). */
  readonly keys: Readonly<Partial<Record<Platform, string>>>;
  /** Keycap labels per platform (null: no shortcut there). */
  readonly columns: BadgeColumns;
  /** The highest layer this shortcut comes from. */
  readonly source: SourceLayer;
  readonly hold: boolean;
}

export interface ManagerApp {
  readonly id: string;
  readonly name: string;
  readonly draft: boolean;
  readonly bindings: readonly ManagerBinding[];
}

export type BindingEdit =
  /** Create or replace a shortcut. Without `id`, a new one is added. Blank platform fields are ignored. */
  | {
      readonly kind: 'set';
      readonly id?: string;
      readonly action: string;
      readonly keys: Readonly<Partial<Record<Platform, string>>>;
      readonly hold?: boolean;
    }
  /** Hide a shortcut, including one from a lower layer. */
  | { readonly kind: 'remove'; readonly id: string }
  /** Drop the user's change, going back to the lower layers. */
  | { readonly kind: 'reset'; readonly id: string };

export type EditOutcome = { readonly ok: true } | { readonly ok: false; readonly message: string };

const shortText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** Validate an edit arriving over IPC from the manager window (untrusted input). Undefined if malformed. */
export function sanitizeEdit(input: unknown): BindingEdit | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const e = input as Record<string, unknown>;
  if ((e['kind'] === 'remove' || e['kind'] === 'reset') && shortText(e['id'], 200) && e['id'].length > 0) {
    return { kind: e['kind'], id: e['id'] };
  }
  if (e['kind'] !== 'set' || !shortText(e['action'], 120)) return undefined;
  if (e['id'] !== undefined && !(shortText(e['id'], 200) && e['id'].length > 0)) return undefined;
  if (e['hold'] !== undefined && typeof e['hold'] !== 'boolean') return undefined;
  const rawKeys = e['keys'];
  if (typeof rawKeys !== 'object' || rawKeys === null) return undefined;
  const keys: Partial<Record<Platform, string>> = {};
  for (const [p, v] of Object.entries(rawKeys)) {
    if (!(PLATFORMS as readonly string[]).includes(p) || !shortText(v, 80)) return undefined;
    keys[p as Platform] = v;
  }
  return {
    kind: 'set',
    ...(typeof e['id'] === 'string' ? { id: e['id'] } : {}),
    action: e['action'],
    keys,
    ...(typeof e['hold'] === 'boolean' ? { hold: e['hold'] } : {}),
  };
}

/** What the Appearance tab shows and edits (D25). */
export interface SettingsView {
  readonly overlay: import('./config').OverlayConfig;
  readonly displayMode: 'shortcuts' | 'all';
  readonly displays: readonly { readonly id: number; readonly label: string }[];
}

export interface SettingsPatch {
  readonly overlay?: Partial<import('./config').OverlayConfig>;
  readonly displayMode?: 'shortcuts' | 'all';
}

/** The overlay's look, so the manager window matches it. */
export interface ManagerLook {
  readonly theme: 'auto' | 'light' | 'dark';
  readonly accent: string;
}
