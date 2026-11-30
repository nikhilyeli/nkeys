import { formatCombo, makeCombo, type KeyName, type NeutralModifier, type Platform } from '@nkeys/core';
import { parse as parseJsonc, type ParseError } from 'jsonc-parser';
import { humanizeCommand, type ImportIssue, type ImportResult, type RawBinding, type RawPack } from './types';

export { humanizeCommand };

/** VS Code `keybindings.json` (PLAN §6.3). `when` clauses and `args` are ignored in v1; chords are skipped. */

const KEY_TOKENS: Record<string, KeyName> = {
  '`': 'Backquote',
  '-': 'Minus',
  '=': 'Equal',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  ';': 'Semicolon',
  "'": 'Quote',
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  end: 'End',
  home: 'Home',
  tab: 'Tab',
  enter: 'Enter',
  escape: 'Escape',
  space: 'Space',
  backspace: 'Backspace',
  delete: 'Delete',
  insert: 'Insert',
  numpad_multiply: 'NumpadMultiply',
  numpad_add: 'NumpadAdd',
  numpad_subtract: 'NumpadSubtract',
  numpad_decimal: 'NumpadDecimal',
  numpad_divide: 'NumpadDivide',
};

function keyFromToken(token: string): KeyName | undefined {
  if (Object.hasOwn(KEY_TOKENS, token)) return KEY_TOKENS[token];
  if (/^[a-z]$/.test(token)) return token.toUpperCase() as KeyName;
  if (/^[0-9]$/.test(token)) return token as KeyName;
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(token)) return token.toUpperCase() as KeyName;
  const numpad = /^numpad([0-9])$/.exec(token);
  if (numpad) return `Numpad${numpad[1]}` as KeyName;
  return undefined;
}

function modifierFromToken(token: string, platform: Platform): NeutralModifier | undefined {
  switch (token) {
    case 'shift':
      return 'Shift';
    case 'alt':
      return 'Alt';
    case 'ctrl':
      return platform === 'mac' ? 'MacCtrl' : 'Mod';
    case 'cmd':
    case 'meta':
    case 'win':
      return platform === 'mac' ? 'Mod' : 'Super';
    default:
      return undefined;
  }
}

/** `ctrl+shift+p` → platform notation (`Ctrl+Shift+P`, `Shift+Cmd+P`); throws a readable message on failure. */
function convertKey(key: string, platform: Platform): string {
  const text = key.trim().toLowerCase();
  if (/\s/.test(text)) throw new Error(`Chords aren't supported yet: "${key}"`);
  const tokens = text.split('+');
  const keyToken = tokens.pop() ?? '';
  const mods: NeutralModifier[] = [];
  for (const t of tokens) {
    const mod = modifierFromToken(t, platform);
    if (!mod) throw new Error(`Unknown modifier "${t}" in "${key}"`);
    mods.push(mod);
  }
  const name = keyFromToken(keyToken);
  if (!name) throw new Error(`Unknown key "${keyToken}" in "${key}"`);
  const written = formatCombo(makeCombo(mods, name), platform);
  if (!written) throw new Error(`"${key}" has no equivalent on ${platform}`);
  return written;
}

const APP = { id: 'microsoft.vscode', name: 'Visual Studio Code' } as const;

export function importVSCodeKeybindings(text: string, platform: Platform): ImportResult {
  const issues: ImportIssue[] = [];
  const errors: ParseError[] = [];
  const data: unknown = parseJsonc(text, errors, { allowTrailingComma: true, disallowComments: false });
  const pack = (bindings: RawBinding[]): RawPack => ({ schema: 1, app: APP, bindings, source: {} });

  if (errors.length > 0 || !Array.isArray(data)) {
    return { pack: pack([]), issues: [{ where: 'file', message: 'Not a VS Code keybindings.json (expected a JSON array of {key, command})' }], skipped: 0 };
  }

  const entries = data as unknown[];
  const commandOf = (e: unknown): string | undefined =>
    typeof e === 'object' && e !== null && typeof (e as { command?: unknown }).command === 'string' ? (e as { command: string }).command : undefined;
  const boundCommands = new Set(entries.map(commandOf).filter((c): c is string => c !== undefined && !c.startsWith('-')));

  const bindings: RawBinding[] = [];
  const seen = new Map<string, number>();
  let skipped = 0;

  entries.forEach((entry, index) => {
    const where = `[${index}]`;
    const command = commandOf(entry);
    const key = (entry as { key?: unknown } | null)?.key;
    if (command === undefined || typeof key !== 'string') {
      issues.push({ where, message: 'Entry needs a "key" and a "command"' });
      return;
    }

    if (command.startsWith('-')) {
      const target = command.slice(1);
      // An unbinding next to a new binding for the same command is just the "move" VS Code writes; the new key wins.
      if (boundCommands.has(target)) skipped++;
      else bindings.push({ id: target, remove: true });
      return;
    }

    let written: string;
    try {
      written = convertKey(key, platform);
    } catch (error) {
      issues.push({ where, message: error instanceof Error ? error.message : String(error) });
      return;
    }
    const count = (seen.get(command) ?? 0) + 1;
    seen.set(command, count);
    bindings.push({
      id: count === 1 ? command : `${command}#${count}`,
      action: humanizeCommand(command),
      keys: { [platform]: written },
      keysOnly: true,
    });
  });

  return { pack: pack(bindings), issues, skipped };
}
