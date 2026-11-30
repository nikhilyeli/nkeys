import { isPlatform, type Platform } from '@nkeys/core';

/** Light, Dark, or follow the OS (default; D15). */
export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Colour presets for accents (held border, ×N, highlights). */
export const ACCENTS = ['blue', 'violet', 'green', 'amber', 'rose', 'graphite'] as const;
export type Accent = (typeof ACCENTS)[number];

/** Where the overlay sits on its display (D25). Cards stack away from the edge they're anchored to. */
export const POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const;
export type Position = (typeof POSITIONS)[number];

export const FONT_FAMILIES = ['system', 'rounded', 'mono', 'serif', 'custom'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

/** Mouse ring at the pointer (D27): off, only while clicking/scrolling/dragging, or always following. */
export const MOUSE_RING_MODES = ['off', 'clicks', 'always'] as const;
export type MouseRingMode = (typeof MOUSE_RING_MODES)[number];

export const FONT_WEIGHTS = [400, 500, 600, 700, 800] as const;
export type FontWeight = (typeof FONT_WEIGHTS)[number];

/** How the overlay draws badges. Sent from main to renderer and saved in settings.json. */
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
  /** Card background opacity (transparency), 0.3–1. */
  readonly opacity: number;
  readonly position: Position;
  /** Nudge from the preset position, in pixels (−600…600). */
  readonly offsetX: number;
  readonly offsetY: number;
  /** Display to show on (Electron display id); null = primary. */
  readonly displayId: number | null;
  /** Size of everything on the overlay, 0.75–1.75. */
  readonly scale: number;
  /** Custom text colour (#rrggbb); empty = the theme's. */
  readonly textColor: string;
  readonly fontFamily: FontFamily;
  /** Installed font name when fontFamily is "custom". */
  readonly customFont: string;
  readonly fontWeight: FontWeight;
  readonly italic: boolean;
  /** Ring around the pointer that flashes on clicks and shows scroll and drag direction (D27). */
  readonly mouseRing: MouseRingMode;
  /** Mouse drawing beside the cards that mirrors buttons, scroll and drag (D27). */
  readonly mouseWidget: boolean;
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
};

/** Valid platforms in the given order (the first is the primary column), without repeats. */
function canonicalColumns(values: readonly unknown[]): Platform[] | undefined {
  const columns = [...new Set(values.filter((v): v is Platform => typeof v === 'string' && isPlatform(v)))];
  return columns.length > 0 ? columns : undefined;
}

/** Parse `mac,win,linux`, keeping the order (primary platform first). Undefined if nothing valid. */
export function parseColumns(text: string): Platform[] | undefined {
  return canonicalColumns(text.split(',').map((s) => s.trim()));
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampFraction(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100));
}

function oneOf<T extends string | number>(options: readonly T[], value: unknown, fallback: T): T {
  return (options as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

/** Font names are written into CSS, so only plain names are accepted. */
const SAFE_FONT = /^[A-Za-z0-9][A-Za-z0-9 -]{0,59}$/;
const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

/** Accept a partial or untrusted config; invalid fields fall back to defaults, numbers are clamped. */
export function sanitizeConfig(input: unknown): OverlayConfig {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const d = DEFAULT_OVERLAY_CONFIG;
  const displayId = raw['displayId'];
  return {
    columns: (Array.isArray(raw['columns']) && canonicalColumns(raw['columns'])) || d.columns,
    holdMs: clamp(raw['holdMs'], 500, 10_000, d.holdMs),
    fadeMs: clamp(raw['fadeMs'], 0, 2_000, d.fadeMs),
    enterMs: clamp(raw['enterMs'], 0, 1_000, d.enterMs),
    maxCards: clamp(raw['maxCards'], 1, 5, d.maxCards),
    showApp: typeof raw['showApp'] === 'boolean' ? raw['showApp'] : d.showApp,
    theme: oneOf(THEMES, raw['theme'], d.theme),
    accent: oneOf(ACCENTS, raw['accent'], d.accent),
    opacity: clampFraction(raw['opacity'], 0.3, 1, d.opacity),
    position: oneOf(POSITIONS, raw['position'], d.position),
    offsetX: clamp(raw['offsetX'], -600, 600, d.offsetX),
    offsetY: clamp(raw['offsetY'], -600, 600, d.offsetY),
    displayId: typeof displayId === 'number' && Number.isSafeInteger(displayId) ? displayId : null,
    scale: clampFraction(raw['scale'], 0.75, 1.75, d.scale),
    textColor: typeof raw['textColor'] === 'string' && HEX_COLOUR.test(raw['textColor']) ? raw['textColor'].toLowerCase() : '',
    fontFamily: oneOf(FONT_FAMILIES, raw['fontFamily'], d.fontFamily),
    customFont: typeof raw['customFont'] === 'string' && SAFE_FONT.test(raw['customFont']) ? raw['customFont'] : '',
    fontWeight: oneOf(FONT_WEIGHTS, raw['fontWeight'], d.fontWeight),
    italic: typeof raw['italic'] === 'boolean' ? raw['italic'] : d.italic,
    mouseRing: oneOf(MOUSE_RING_MODES, raw['mouseRing'], d.mouseRing),
    mouseWidget: typeof raw['mouseWidget'] === 'boolean' ? raw['mouseWidget'] : d.mouseWidget,
  };
}

/** Attributes for the overlay's <html>: no `theme` means "auto", left to prefers-color-scheme. */
export function themeAttributes(config: OverlayConfig): { theme?: 'light' | 'dark'; accent: Accent; opacity: string } {
  return { ...(config.theme === 'auto' ? {} : { theme: config.theme }), accent: config.accent, opacity: String(config.opacity) };
}

const FONT_STACKS: Record<Exclude<FontFamily, 'custom'>, string> = {
  system: "system-ui, -apple-system, 'Segoe UI', Ubuntu, sans-serif",
  rounded: "ui-rounded, 'SF Pro Rounded', 'Segoe UI Variable Display', 'Nunito', 'Varela Round', system-ui, sans-serif",
  mono: "ui-monospace, 'Cascadia Mono', 'SF Mono', Menlo, Consolas, monospace",
  serif: "ui-serif, Georgia, 'Times New Roman', serif",
};

/** Placement and type settings as a data attribute and CSS variables for the overlay (D25). */
export function appearanceStyle(config: OverlayConfig): { position: Position; vars: Record<string, string> } {
  const family =
    config.fontFamily === 'custom'
      ? config.customFont
        ? `"${config.customFont}", system-ui, sans-serif`
        : FONT_STACKS.system
      : FONT_STACKS[config.fontFamily];
  return {
    position: config.position,
    vars: {
      '--scale': String(config.scale),
      '--font-family': family,
      '--font-weight': String(config.fontWeight),
      '--font-style': config.italic ? 'italic' : 'normal',
      ...(config.textColor ? { '--custom-text': config.textColor } : {}),
    },
  };
}

/** Settings the Appearance tab's "Reset appearance" restores to defaults (D25). */
export const APPEARANCE_KEYS = [
  'position',
  'offsetX',
  'offsetY',
  'displayId',
  'scale',
  'opacity',
  'textColor',
  'fontFamily',
  'customFont',
  'fontWeight',
  'italic',
  'mouseRing',
  'mouseWidget',
] as const satisfies readonly (keyof OverlayConfig)[];

/** Validate a partial change arriving from the settings window (untrusted): known keys only, each sanitized. */
export function sanitizeOverlayPatch(input: unknown): Partial<OverlayConfig> {
  if (typeof input !== 'object' || input === null) return {};
  const keys = Object.keys(input).filter((k): k is keyof OverlayConfig => Object.hasOwn(DEFAULT_OVERLAY_CONFIG, k));
  const clean = sanitizeConfig(input);
  return Object.fromEntries(keys.map((k) => [k, clean[k]])) as Partial<OverlayConfig>;
}
