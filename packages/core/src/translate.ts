import { KEYCODES, MOUSE_GESTURES, isKeyName, isModifierKey, isMouseGesture, type InputName, type KeyName, type PhysicalModifier } from './keymap.ts';
import type { Platform } from './types.ts';

/**
 * Platform-neutral modifiers (PLAN §7.3).
 * `Mod` is Ctrl on Windows/Linux and Command on macOS. `MacCtrl` (macOS Control) and `Super`
 * (Windows key / Linux Super) have no twin on the other platform.
 */
export const NEUTRAL_MODIFIERS = ['Mod', 'MacCtrl', 'Super', 'Alt', 'Shift'] as const;
export type NeutralModifier = (typeof NEUTRAL_MODIFIERS)[number];

export interface Combo {
  /** Neutral modifiers in canonical `NEUTRAL_MODIFIERS` order, no duplicates. */
  readonly mods: readonly NeutralModifier[];
  /** A key, or a mouse gesture (phase 9b). */
  readonly key: InputName;
}

export function makeCombo(mods: Iterable<NeutralModifier>, key: InputName): Combo {
  const set = new Set(mods);
  return { mods: NEUTRAL_MODIFIERS.filter((m) => set.has(m)), key };
}

/** Canonical string such as `Mod+Shift+J`; equal combos give equal ids. */
export function comboId(combo: Combo): string {
  return [...combo.mods, combo.key].join('+');
}

function baseModifier(mod: PhysicalModifier): 'Ctrl' | 'Alt' | 'Shift' | 'Meta' {
  return mod.replace(/Right$/, '') as 'Ctrl' | 'Alt' | 'Shift' | 'Meta';
}

/** Map the physical modifiers held on the capturing machine to neutral ones. Linux maps like Windows. */
export function neutralFromPhysical(mods: readonly PhysicalModifier[], platform: Platform): NeutralModifier[] {
  const out = new Set<NeutralModifier>();
  for (const mod of mods) {
    switch (baseModifier(mod)) {
      case 'Ctrl':
        out.add(platform === 'mac' ? 'MacCtrl' : 'Mod');
        break;
      case 'Meta':
        out.add(platform === 'mac' ? 'Mod' : 'Super');
        break;
      case 'Alt':
        out.add('Alt');
        break;
      case 'Shift':
        out.add('Shift');
        break;
    }
  }
  return NEUTRAL_MODIFIERS.filter((m) => out.has(m));
}

// ── Rendering ────────────────────────────────────────────────────────────────

const DISPLAY_ORDER: Record<Platform, readonly NeutralModifier[]> = {
  win: ['Super', 'Mod', 'Alt', 'Shift'],
  linux: ['Super', 'Mod', 'Alt', 'Shift'],
  mac: ['MacCtrl', 'Alt', 'Shift', 'Mod'],
};

const MOD_LABELS: Record<Platform, Partial<Record<NeutralModifier, string>>> = {
  win: { Super: '⊞', Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift' },
  linux: { Super: 'Super', Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift' },
  mac: { MacCtrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' },
};

const COMMON_KEY_LABELS: Partial<Record<InputName, string>> = {
  Click: 'Click',
  DoubleClick: 'Double-click',
  RightClick: 'Right-click',
  MiddleClick: 'Middle-click',
  Drag: 'Drag',
  RightDrag: 'Right-drag',
  MiddleDrag: 'Middle-drag',
  Scroll: 'Scroll',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Equal: '=',
  Comma: ',',
  Minus: '-',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  Backslash: '\\',
  Quote: "'",
  Escape: 'Esc',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Insert: 'Ins',
  CapsLock: 'Caps Lock',
  NumLock: 'Num Lock',
  ScrollLock: 'Scroll Lock',
  PrintScreen: 'PrtSc',
  NumpadMultiply: 'Num *',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadDecimal: 'Num .',
  NumpadDivide: 'Num /',
  NumpadEnter: 'Num Enter',
};

const PLATFORM_KEY_LABELS: Record<Platform, Partial<Record<InputName, string>>> = {
  win: { Delete: 'Del' },
  linux: { Delete: 'Del' },
  mac: { Backspace: '⌫', Enter: '↩', Delete: '⌦', NumpadEnter: '⌤' },
};

export function keyLabel(key: InputName, platform: Platform): string {
  const platformLabel = PLATFORM_KEY_LABELS[platform][key];
  if (platformLabel) return platformLabel;
  const common = COMMON_KEY_LABELS[key];
  if (common) return common;
  const numpadDigit = /^Numpad(\d)$/.exec(key);
  if (numpadDigit) return `Num ${numpadDigit[1]}`;
  return key;
}

/**
 * Keycap labels for one platform, modifiers first in that platform's order.
 * Returns null when the combo uses a modifier the platform does not have (D7: shown as a dash).
 */
export function renderColumn(combo: Combo, platform: Platform): string[] | null {
  const labels = MOD_LABELS[platform];
  if (combo.mods.some((m) => labels[m] === undefined)) return null;
  const mods = DISPLAY_ORDER[platform].filter((m) => combo.mods.includes(m));
  return [...mods.map((m) => labels[m] as string), keyLabel(combo.key, platform)];
}

/** Modifier labels alone (the waiting card, D26) in the platform's order; null if one has no equivalent there. */
export function renderModifiers(mods: readonly NeutralModifier[], platform: Platform): string[] | null {
  const labels = MOD_LABELS[platform];
  if (mods.some((m) => labels[m] === undefined)) return null;
  return DISPLAY_ORDER[platform].filter((m) => mods.includes(m)).map((m) => labels[m] as string);
}

// ── Writing ──────────────────────────────────────────────────────────────────

const NOTATION_NAMES: Record<Platform, Partial<Record<NeutralModifier, string>>> = {
  win: { Super: 'Win', Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift' },
  linux: { Super: 'Super', Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift' },
  mac: { MacCtrl: 'Ctrl', Alt: 'Option', Shift: 'Shift', Mod: 'Cmd' },
};

/**
 * Write a combo in a notation `parseCombo` reads back, e.g. `Ctrl+Alt+K` (win) or `Option+Cmd+K` (mac).
 * Undefined when the platform has no such modifier (D7).
 */
export function formatCombo(combo: Combo, notation: ComboNotation): string | undefined {
  if (notation === 'neutral') return comboId(combo);
  const names = NOTATION_NAMES[notation];
  if (combo.mods.some((m) => names[m] === undefined)) return undefined;
  const mods = DISPLAY_ORDER[notation].filter((m) => combo.mods.includes(m));
  return [...mods.map((m) => names[m] as string), combo.key].join('+');
}

// ── Parsing ──────────────────────────────────────────────────────────────────

/** `neutral` uses Mod/MacCtrl/Super; a platform notation uses that platform's own names (Ctrl, Cmd, Win…). */
export type ComboNotation = 'neutral' | Platform;

export class ComboParseError extends Error {
  readonly input: string;

  // Plain field (no constructor parameter property) so Node can run this file with type stripping.
  constructor(input: string, reason: string) {
    super(`Invalid shortcut "${input}": ${reason}`);
    this.input = input;
    this.name = 'ComboParseError';
  }
}

const NEUTRAL_TOKENS: Record<string, NeutralModifier> = {
  mod: 'Mod',
  macctrl: 'MacCtrl',
  super: 'Super',
  alt: 'Alt',
  shift: 'Shift',
};

const WIN_LINUX_TOKENS: Record<string, NeutralModifier> = {
  mod: 'Mod',
  ctrl: 'Mod',
  control: 'Mod',
  alt: 'Alt',
  shift: 'Shift',
  win: 'Super',
  super: 'Super',
  meta: 'Super',
  '⊞': 'Super',
};

const MAC_TOKENS: Record<string, NeutralModifier> = {
  mod: 'Mod',
  cmd: 'Mod',
  command: 'Mod',
  '⌘': 'Mod',
  ctrl: 'MacCtrl',
  control: 'MacCtrl',
  '⌃': 'MacCtrl',
  alt: 'Alt',
  option: 'Alt',
  opt: 'Alt',
  '⌥': 'Alt',
  shift: 'Shift',
  '⇧': 'Shift',
};

const TOKENS: Record<ComboNotation, Record<string, NeutralModifier>> = {
  neutral: NEUTRAL_TOKENS,
  win: WIN_LINUX_TOKENS,
  linux: WIN_LINUX_TOKENS,
  mac: MAC_TOKENS,
};

const KEY_ALIASES: Record<string, InputName> = {
  'left-click': 'Click',
  'double-click': 'DoubleClick',
  'right-click': 'RightClick',
  'middle-click': 'MiddleClick',
  'right-drag': 'RightDrag',
  'middle-drag': 'MiddleDrag',
  wheel: 'Scroll',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  ';': 'Semicolon',
  '=': 'Equal',
  ',': 'Comma',
  '-': 'Minus',
  '.': 'Period',
  '/': 'Slash',
  '`': 'Backquote',
  '\\': 'Backslash',
  "'": 'Quote',
  esc: 'Escape',
  del: 'Delete',
  ins: 'Insert',
  return: 'Enter',
  pgup: 'PageUp',
  pgdn: 'PageDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
};

/** Own-property lookup, so tokens like "constructor" never resolve through the prototype. */
function own<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

/** Lower-case full key names, e.g. "space", "f5", "bracketleft". */
const KEY_NAMES_LOWER: Readonly<Record<string, InputName>> = Object.fromEntries([
  ...(Object.keys(KEYCODES) as KeyName[]).filter((k) => !isModifierKey(k)).map((k) => [k.toLowerCase(), k]),
  ...MOUSE_GESTURES.map((g) => [g.toLowerCase(), g]),
]);

function parseKey(token: string): InputName | undefined {
  if (isKeyName(token) || isMouseGesture(token)) return token;
  const lower = token.toLowerCase();
  return own(KEY_ALIASES, lower) ?? own(KEY_NAMES_LOWER, lower);
}

/** Parse "Mod+Shift+J" (neutral) or "Ctrl+Alt+K" / "Cmd+Option+K" (platform notation) into a combo. */
export function parseCombo(text: string, notation: ComboNotation): Combo {
  const tokens = text.split('+').map((t) => t.trim());
  if (tokens.length === 0 || tokens.some((t) => t === '')) throw new ComboParseError(text, 'empty part');

  const table = TOKENS[notation];
  const mods: NeutralModifier[] = [];
  let key: InputName | undefined;

  for (const token of tokens) {
    const mod = own(table, token.toLowerCase());
    if (mod) {
      if (key) throw new ComboParseError(text, 'modifiers must come before the key');
      mods.push(mod);
      continue;
    }
    if (notation === 'neutral' && /^(ctrl|control|cmd|command|win|option|opt)$/i.test(token)) {
      throw new ComboParseError(text, `"${token}" is platform-specific; use Mod, MacCtrl, Super or Alt in neutral keys`);
    }
    const parsed = parseKey(token);
    if (!parsed || (!isMouseGesture(parsed) && isModifierKey(parsed))) throw new ComboParseError(text, `unknown key "${token}"`);
    if (key) throw new ComboParseError(text, 'more than one non-modifier key');
    key = parsed;
  }

  if (!key) throw new ComboParseError(text, 'no non-modifier key');
  return makeCombo(mods, key);
}
