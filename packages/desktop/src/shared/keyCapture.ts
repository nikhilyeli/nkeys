import { formatCombo, isKeyName, isModifierKey, makeCombo, type KeyName, type NeutralModifier, type Platform } from '@nkeys/core';

/** The parts of a DOM KeyboardEvent the Shortcut Manager's "Record" button reads. */
export interface KeyEventLike {
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

function keyFromCode(code: string): KeyName | undefined {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1] as KeyName;
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit) return digit[1] as KeyName;
  // DOM codes for punctuation, F-keys, arrows and the numpad match nKeys' key names.
  return isKeyName(code) && !isModifierKey(code) ? code : undefined;
}

/**
 * Turn a recorded key press into the target platform's notation, e.g. Ctrl+J (Windows) or Cmd+J (macOS).
 * The Meta key is Cmd for macOS and Win/Super elsewhere. Undefined for modifier-only presses and unknown keys.
 */
export function comboTextFromEvent(event: KeyEventLike, platform: Platform): string | undefined {
  const key = keyFromCode(event.code);
  if (!key) return undefined;
  const mods: NeutralModifier[] = [];
  if (event.ctrlKey) mods.push(platform === 'mac' ? 'MacCtrl' : 'Mod');
  if (event.metaKey) mods.push(platform === 'mac' ? 'Mod' : 'Super');
  if (event.altKey) mods.push('Alt');
  if (event.shiftKey) mods.push('Shift');
  return formatCombo(makeCombo(mods, key), platform);
}
