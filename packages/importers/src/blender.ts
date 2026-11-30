import { comboId, formatCombo, makeCombo, type KeyName, type NeutralModifier, type Platform } from '@nkeys/core';
import { humanizeCommand, type ImportIssue, type ImportResult, type RawBinding } from './types';

/**
 * Blender keymap export (Preferences › Keymap › Export, a .py file). Only the `keyconfig_data = …` literal is read,
 * with a parser for Python literals; nothing in the file is ever executed (PLAN §6.3, CLAUDE.md).
 */

// ── Python literal parser ────────────────────────────────────────────────────

export type PyValue = string | number | boolean | null | PyValue[] | { [key: string]: PyValue };

class LiteralParser {
  #pos: number;
  constructor(
    readonly text: string,
    start = 0,
  ) {
    this.#pos = start;
  }

  get pos(): number {
    return this.#pos;
  }

  #fail(message: string): never {
    throw new Error(`${message} at offset ${this.#pos}`);
  }

  skip(): void {
    for (;;) {
      const c = this.text[this.#pos];
      if (c === undefined) return;
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') this.#pos++;
      else if (c === '\\' && /^\\\r?\n/.test(this.text.slice(this.#pos, this.#pos + 3))) this.#pos += this.text[this.#pos + 1] === '\r' ? 3 : 2;
      else if (c === '#') while (this.#pos < this.text.length && this.text[this.#pos] !== '\n') this.#pos++;
      else return;
    }
  }

  value(): PyValue {
    this.skip();
    const c = this.text[this.#pos];
    if (c === '(' || c === '[') return this.#sequence(c === '(' ? ')' : ']');
    if (c === '{') return this.#dict();
    if (c === "'" || c === '"') return this.#string(c);
    if (c !== undefined && /[-+0-9.]/.test(c)) return this.#number();
    for (const [word, v] of [
      ['True', true],
      ['False', false],
      ['None', null],
    ] as const) {
      if (this.text.startsWith(word, this.#pos) && !/[A-Za-z0-9_]/.test(this.text[this.#pos + word.length] ?? '')) {
        this.#pos += word.length;
        return v;
      }
    }
    return this.#fail('Expected a literal (only tuples, lists, dicts, strings, numbers, True, False and None are read)');
  }

  #sequence(close: string): PyValue[] {
    this.#pos++;
    const items: PyValue[] = [];
    for (;;) {
      this.skip();
      if (this.text[this.#pos] === close) {
        this.#pos++;
        return items;
      }
      items.push(this.value());
      this.skip();
      const c = this.text[this.#pos];
      if (c === ',') this.#pos++;
      else if (c !== close) this.#fail(`Expected "," or "${close}"`);
    }
  }

  #dict(): { [key: string]: PyValue } {
    this.#pos++;
    const out: { [key: string]: PyValue } = {};
    for (;;) {
      this.skip();
      if (this.text[this.#pos] === '}') {
        this.#pos++;
        return out;
      }
      const key = this.value();
      if (typeof key !== 'string' && typeof key !== 'number') this.#fail('Dict keys must be strings or numbers');
      this.skip();
      if (this.text[this.#pos] !== ':') this.#fail('Expected ":"');
      this.#pos++;
      out[String(key)] = this.value();
      this.skip();
      const c = this.text[this.#pos];
      if (c === ',') this.#pos++;
      else if (c !== '}') this.#fail('Expected "," or "}"');
    }
  }

  #string(quote: string): string {
    this.#pos++;
    let out = '';
    for (;;) {
      const c = this.text[this.#pos++];
      if (c === undefined || c === '\n') this.#fail('Unterminated string');
      if (c === quote) return out;
      if (c === '\\') {
        const e = this.text[this.#pos++];
        out += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : (e ?? '');
      } else {
        out += c;
      }
    }
  }

  #number(): number {
    const match = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(this.text.slice(this.#pos));
    if (!match) this.#fail('Bad number');
    this.#pos += match[0].length;
    return Number(match[0]);
  }
}

/** Parse a whole string as one Python literal. Throws on anything else. */
export function parsePythonLiteral(text: string): PyValue {
  const parser = new LiteralParser(text);
  const value = parser.value();
  parser.skip();
  if (parser.pos !== text.length) throw new Error(`Unexpected text after the literal at offset ${parser.pos}`);
  return value;
}

// ── Keymap import ────────────────────────────────────────────────────────────

const NAMED_TYPES: Record<string, KeyName> = {
  SPACE: 'Space',
  TAB: 'Tab',
  RET: 'Enter',
  ESC: 'Escape',
  DEL: 'Delete',
  BACK_SPACE: 'Backspace',
  LEFT_BRACKET: 'BracketLeft',
  RIGHT_BRACKET: 'BracketRight',
  MINUS: 'Minus',
  EQUAL: 'Equal',
  SEMI_COLON: 'Semicolon',
  QUOTE: 'Quote',
  COMMA: 'Comma',
  PERIOD: 'Period',
  SLASH: 'Slash',
  BACK_SLASH: 'Backslash',
  ACCENT_GRAVE: 'Backquote',
  LEFT_ARROW: 'ArrowLeft',
  RIGHT_ARROW: 'ArrowRight',
  UP_ARROW: 'ArrowUp',
  DOWN_ARROW: 'ArrowDown',
  HOME: 'Home',
  END: 'End',
  PAGE_UP: 'PageUp',
  PAGE_DOWN: 'PageDown',
  INSERT: 'Insert',
  NUMPAD_PLUS: 'NumpadAdd',
  NUMPAD_MINUS: 'NumpadSubtract',
  NUMPAD_ASTERIX: 'NumpadMultiply',
  NUMPAD_SLASH: 'NumpadDivide',
  NUMPAD_PERIOD: 'NumpadDecimal',
  NUMPAD_ENTER: 'NumpadEnter',
};
const DIGITS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

function keyFromType(type: string): KeyName | undefined {
  if (Object.hasOwn(NAMED_TYPES, type)) return NAMED_TYPES[type];
  if (/^[A-Z]$/.test(type)) return type as KeyName;
  const digit = DIGITS.indexOf(type);
  if (digit >= 0) return String(digit) as KeyName;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(type)) return type as KeyName;
  const numpad = /^NUMPAD_([0-9])$/.exec(type);
  if (numpad) return `Numpad${numpad[1]}` as KeyName;
  return undefined; // mouse buttons, NDOF, timers…
}

/** Keymaps a tutorial viewer sees most; other editors reuse the same keys for different things. */
export const DEFAULT_BLENDER_KEYMAPS: readonly string[] = [
  'Window',
  'Screen',
  'Frames',
  'Object Mode',
  'Object Non-modal',
  'Mesh',
  '3D View',
  '3D View Generic',
];

export interface BlenderImportOptions {
  /** Keymap names to read, in priority order of appearance. Default `DEFAULT_BLENDER_KEYMAPS`. */
  readonly keymaps?: readonly string[];
  /** Only import these operator ids (e.g. those in the bundled pack). */
  readonly knownIds?: ReadonlySet<string>;
}

const held = (v: PyValue | undefined): boolean => v === true || v === 1;
const isDict = (v: PyValue | undefined): v is { [key: string]: PyValue } => typeof v === 'object' && v !== null && !Array.isArray(v);

const APP = { id: 'blender.blender', name: 'Blender' } as const;

export function importBlenderKeymap(text: string, platform: Platform, options: BlenderImportOptions = {}): ImportResult {
  const empty = (message: string): ImportResult => ({
    pack: { schema: 1, app: APP, bindings: [], source: {} },
    issues: [{ where: 'file', message }],
    skipped: 0,
  });

  const start = /\bkeyconfig_data\s*=\s*/.exec(text);
  if (!start) return empty('No keyconfig_data found; export the keymap from Blender (Preferences › Keymap › Export)');

  let data: PyValue;
  try {
    data = new LiteralParser(text, start.index + start[0].length).value();
  } catch (error) {
    return empty(`Could not read keyconfig_data: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!Array.isArray(data)) return empty('keyconfig_data is not a list of keymaps');

  const keymaps = new Set(options.keymaps ?? DEFAULT_BLENDER_KEYMAPS);
  const issues: ImportIssue[] = [];
  const bindings: RawBinding[] = [];
  const ids = new Set<string>();
  const combos = new Set<string>();
  let skipped = 0;

  for (const keymap of data) {
    if (!Array.isArray(keymap) || typeof keymap[0] !== 'string') continue;
    const name = keymap[0];
    const items = isDict(keymap[2]) ? keymap[2]['items'] : undefined;
    if (!Array.isArray(items)) continue;
    if (!keymaps.has(name)) {
      skipped += items.length;
      continue;
    }

    for (const item of items) {
      if (!Array.isArray(item) || typeof item[0] !== 'string' || !isDict(item[1])) {
        issues.push({ where: name, message: 'Unrecognised keymap item' });
        continue;
      }
      const [idname, event] = item as [string, { [key: string]: PyValue }];
      const where = `${name} › ${idname}`;
      const type = event['type'];
      const value = event['value'];
      const key = typeof type === 'string' ? keyFromType(type) : undefined;
      if (!key || (value !== 'PRESS' && value !== 'CLICK') || ids.has(idname) || (options.knownIds && !options.knownIds.has(idname))) {
        skipped++;
        continue;
      }

      const mods: NeutralModifier[] = [];
      if (held(event['shift'])) mods.push('Shift');
      if (held(event['alt'])) mods.push('Alt');
      if (held(event['ctrl'])) mods.push(platform === 'mac' ? 'MacCtrl' : 'Mod');
      if (held(event['oskey'])) mods.push(platform === 'mac' ? 'Mod' : 'Super');
      const combo = makeCombo(mods, key);
      const written = formatCombo(combo, platform);
      if (!written) {
        issues.push({ where, message: `No ${platform} equivalent` });
        continue;
      }
      if (combos.has(comboId(combo))) {
        skipped++;
        continue;
      }
      ids.add(idname);
      combos.add(comboId(combo));
      bindings.push({ id: idname, action: humanizeCommand(idname), keys: { [platform]: written }, keysOnly: true });
    }
  }

  return { pack: { schema: 1, app: APP, bindings, source: {} }, issues, skipped };
}
