import { isPrintableKey, isRepeatCountable, type KeyName, type PhysicalModifier } from './keymap.ts';
import type { KeyPress } from './tracker.ts';
import { makeCombo, neutralFromPhysical, type Combo } from './translate.ts';
import type { Platform } from './types.ts';

/** Single keys shown without a modifier when no pack is active (PLAN §7.2). */
export const DEFAULT_SINGLE_KEYS: readonly KeyName[] = ['Space', 'Tab', 'F', 'BracketLeft', 'BracketRight'];

export interface ClassifyContext {
  /** Keys shown on their own: the active pack's `singleKeys`, or `DEFAULT_SINGLE_KEYS`. */
  readonly singleKeys: ReadonlySet<KeyName>;
  /** Whether the active pack defines this combo on the capture platform. */
  isListed(combo: Combo): boolean;
}

export type IgnoreReason = 'auto-repeat' | 'altgr' | 'shift-typing' | 'typing-burst' | 'single-key';

export type Decision = { readonly show: true; readonly combo: Combo } | { readonly show: false; readonly reason: IgnoreReason };

export interface ClassifierOptions {
  readonly platform: Platform;
  /** Ignore AltGr typing on Windows (right Alt + synthetic left Ctrl). Default true. */
  readonly ignoreAltGr?: boolean;
  /** D2: a single key is suppressed if at least `typingBurstMinKeys` other typing keys came within this window. */
  readonly typingBurstWindowMs?: number;
  readonly typingBurstMinKeys?: number;
}

const SHIFT_ONLY: ReadonlySet<PhysicalModifier> = new Set(['Shift', 'ShiftRight']);

/** Decides whether a key press is a shortcut worth showing. Keeps only timestamps of recent typing, never the keys. */
export class Classifier {
  readonly #platform: Platform;
  readonly #ignoreAltGr: boolean;
  readonly #burstWindow: number;
  readonly #burstMin: number;
  #typingTimes: number[] = [];

  constructor(options: ClassifierOptions) {
    this.#platform = options.platform;
    this.#ignoreAltGr = options.ignoreAltGr ?? true;
    this.#burstWindow = options.typingBurstWindowMs ?? 1_000;
    this.#burstMin = options.typingBurstMinKeys ?? 2;
  }

  classify(press: KeyPress, context: ClassifyContext): Decision {
    const decision = this.#decide(press, context);
    if (!press.repeat && isTypingKey(press)) this.#typingTimes.push(press.time);
    return decision;
  }

  reset(): void {
    this.#typingTimes = [];
  }

  #decide(press: KeyPress, context: ClassifyContext): Decision {
    const { key, mods } = press;

    if (press.repeat && !isRepeatCountable(key)) return { show: false, reason: 'auto-repeat' };

    if (this.#ignoreAltGr && this.#platform === 'win' && mods.includes('AltRight') && mods.includes('Ctrl')) {
      return { show: false, reason: 'altgr' };
    }

    const combo = makeCombo(neutralFromPhysical(mods, this.#platform), key);
    const hasCommandModifier = combo.mods.some((m) => m !== 'Shift');

    if (hasCommandModifier) return { show: true, combo };

    if (combo.mods.includes('Shift')) {
      if (!isPrintableKey(key) || context.isListed(combo)) return { show: true, combo };
      return { show: false, reason: 'shift-typing' };
    }

    if (!context.singleKeys.has(key)) return { show: false, reason: 'single-key' };
    if (this.#inTypingBurst(press.time)) return { show: false, reason: 'typing-burst' };
    return { show: true, combo };
  }

  #inTypingBurst(now: number): boolean {
    this.#typingTimes = this.#typingTimes.filter((t) => now - t < this.#burstWindow);
    return this.#typingTimes.length >= this.#burstMin;
  }
}

/** A key press that types text: printable, with no modifier other than Shift. */
function isTypingKey(press: KeyPress): boolean {
  return isPrintableKey(press.key) && press.mods.every((m) => SHIFT_ONLY.has(m));
}
