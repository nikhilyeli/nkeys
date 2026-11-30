import { MODIFIER_KEYS, isModifierKey, keyNameFromCode, type KeyName, type PhysicalModifier } from './keymap.ts';
import type { RawKeyEvent } from './types.ts';

export interface KeyPress {
  readonly kind: 'press';
  readonly key: KeyName;
  /** Physical modifiers held at the time, in `MODIFIER_KEYS` order. */
  readonly mods: readonly PhysicalModifier[];
  /** True for OS auto-repeat: a keydown for a key that is already down. */
  readonly repeat: boolean;
  readonly time: number;
}

export interface KeyRelease {
  readonly kind: 'release';
  readonly key: KeyName;
  readonly time: number;
}

export type TrackerOutput = KeyPress | KeyRelease;

/** A keydown this long after the previous one for the same key is a fresh press, not auto-repeat (guards a missed keyup). */
const MAX_REPEAT_GAP_MS = 1_000;

/**
 * Tracks which keys are down. Modifiers are consumed here; other keys come out as presses and releases.
 * Holds no history of what was typed, only the current set of held keys.
 */
export class KeyTracker {
  readonly #mods = new Set<PhysicalModifier>();
  readonly #keys = new Map<KeyName, number>();

  handle(event: RawKeyEvent): TrackerOutput | null {
    const key = keyNameFromCode(event.keycode);
    if (!key) return null;

    if (isModifierKey(key)) {
      if (event.type === 'down') this.#mods.add(key);
      else this.#mods.delete(key);
      return null;
    }

    if (event.type === 'up') {
      this.#keys.delete(key);
      return { kind: 'release', key, time: event.time };
    }

    const last = this.#keys.get(key);
    const repeat = last !== undefined && event.time - last < MAX_REPEAT_GAP_MS;
    this.#keys.set(key, event.time);
    return { kind: 'press', key, mods: this.heldModifiers, repeat, time: event.time };
  }

  get heldModifiers(): readonly PhysicalModifier[] {
    return MODIFIER_KEYS.filter((m) => this.#mods.has(m));
  }

  /** Forget everything held. Call on lock, unlock, suspend and resume so a missed keyup can't stick. */
  reset(): void {
    this.#mods.clear();
    this.#keys.clear();
  }
}
