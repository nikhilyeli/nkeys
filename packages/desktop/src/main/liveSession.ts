import type { PackStore } from '@nkeys/catalog';
import { Engine, type BadgeModel, type DisplayMode, type Platform } from '@nkeys/core';

export interface LiveSessionOptions {
  readonly platform: Platform;
  readonly store: PackStore;
  /** Pack to label shortcuts with. Phase 6 replaces this with the focused-app detector. */
  readonly packId: string | null;
  readonly send: (badge: BadgeModel) => void;
  /** Monotonic milliseconds; injectable for tests. */
  readonly now?: () => number;
  /** Shortcuts only (default) or every key press (D22). */
  readonly displayMode?: DisplayMode;
}

/**
 * Glue between the keyboard hook and the engine. Kept free of Electron and native imports so it can be tested;
 * it never stores or logs which keys were pressed.
 */
export class LiveSession {
  readonly #engine: Engine;
  readonly #store: PackStore;
  readonly #send: (badge: BadgeModel) => void;
  readonly #now: () => number;
  #receivedAny = false;
  #keyEvents = 0;
  #badgesSent = 0;

  constructor(options: LiveSessionOptions) {
    this.#engine = new Engine({ platform: options.platform, displayMode: options.displayMode ?? 'shortcuts' });
    this.#store = options.store;
    this.#send = options.send;
    this.#now = options.now ?? (() => performance.now());
    this.setPack(options.packId);
  }

  setDisplayMode(mode: DisplayMode): void {
    this.#engine.setDisplayMode(mode);
  }

  setPack(packId: string | null): void {
    this.#engine.setPack(packId === null ? null : (this.#store.active(packId) ?? null));
  }

  /** Called from the hook's event handler; keep it small (Windows drops slow low-level hooks). */
  key(type: 'down' | 'up', keycode: number): void {
    this.#receivedAny = true;
    this.#keyEvents++;
    for (const badge of this.#engine.handle({ type, keycode, time: this.#now() })) {
      this.#badgesSent++;
      this.#send(badge);
    }
  }

  /** Lock, unlock, suspend, resume: forget held keys so nothing sticks. */
  reset(): void {
    for (const badge of this.#engine.reset(this.#now())) this.#send(badge);
  }

  /** Counts only, for `--diagnostics`: how many key events arrived and how many card updates went out. */
  get counts(): { readonly keyEvents: number; readonly badgesSent: number } {
    return { keyEvents: this.#keyEvents, badgesSent: this.#badgesSent };
  }

  /** True once any key event arrived (used only to diagnose missing permissions). */
  get receivedAny(): boolean {
    return this.#receivedAny;
  }
}
