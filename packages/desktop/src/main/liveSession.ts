import type { PackStore } from '@nkeys/catalog';
import { Engine, KEYCODES, PointerTracker, type BadgeModel, type DisplayMode, type Platform, type PointerSignal, type RawMouseEvent } from '@nkeys/core';

/** Pause hotkey (D2): Ctrl+Alt+Shift+F12, which is Control+Option+Shift+F12 on a Mac. */
const PAUSE_KEY = KEYCODES.F12;
const CTRL = new Set<number>([KEYCODES.Ctrl, KEYCODES.CtrlRight]);
const ALT = new Set<number>([KEYCODES.Alt, KEYCODES.AltRight]);
const SHIFT = new Set<number>([KEYCODES.Shift, KEYCODES.ShiftRight]);
const PAUSE_COLUMNS = {
  win: ['Ctrl', 'Alt', 'Shift', 'F12'],
  mac: ['⌃', '⌥', '⇧', 'F12'],
  linux: ['Ctrl', 'Alt', 'Shift', 'F12'],
} as const;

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
  /** Mouse ring and widget signals (D27): every click, scroll and drag direction, never positions. */
  readonly pointer?: (signal: PointerSignal) => void;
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
  readonly #mouseEvents = { down: 0, up: 0, move: 0, wheel: 0 };
  #mouseCards = 0;
  #paused = false;
  /** Modifier keycodes held, tracked here too so the pause hotkey works while the engine is paused. */
  readonly #held = new Set<number>();
  readonly #pauseListeners: ((paused: boolean) => void)[] = [];
  readonly #pointerTracker = new PointerTracker();
  readonly #pointer: ((signal: PointerSignal) => void) | undefined;

  constructor(options: LiveSessionOptions) {
    this.#engine = new Engine({ platform: options.platform, displayMode: options.displayMode ?? 'shortcuts' });
    this.#store = options.store;
    this.#send = options.send;
    this.#now = options.now ?? (() => performance.now());
    this.#pointer = options.pointer;
    this.setPack(options.packId);
  }

  /** Follow the OS Sticky Keys setting (D26). */
  setStickyKeys(on: boolean): void {
    this.#engine.setStickyKeys(on);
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
    if (type === 'down') this.#held.add(keycode);
    else this.#held.delete(keycode);

    if (type === 'down' && keycode === PAUSE_KEY && this.#holds(CTRL) && this.#holds(ALT) && this.#holds(SHIFT)) {
      this.setPaused(!this.#paused);
      return; // the hotkey itself is never shown
    }
    if (this.#paused) return;
    for (const badge of this.#engine.handle({ type, keycode, time: this.#now() })) {
      this.#badgesSent++;
      this.#send(badge);
    }
  }

  get paused(): boolean {
    return this.#paused;
  }

  /** Pause or resume (tray or hotkey). Shows a short status card; resuming forgets keys held while paused. */
  setPaused(paused: boolean): void {
    if (paused === this.#paused) return;
    this.#paused = paused;
    this.#pointerTracker.reset();
    // Pausing clears the waiting card the hotkey itself raised; resuming forgets keys held while paused.
    const cleared = this.#engine.reset(this.#now());
    if (paused) for (const badge of cleared) this.#send(badge);
    this.#send({
      id: 'nkeys-pause',
      combo: 'nkeys-pause',
      columns: PAUSE_COLUMNS,
      action: paused ? 'nKeys paused — press again to resume' : 'nKeys resumed',
      repeat: 1,
      held: false,
      time: this.#now(),
    });
    for (const listener of this.#pauseListeners) listener(paused);
  }

  onPauseChange(listener: (paused: boolean) => void): void {
    this.#pauseListeners.push(listener);
  }

  #holds(codes: ReadonlySet<number>): boolean {
    for (const c of codes) if (this.#held.has(c)) return true;
    return false;
  }

  /** Mouse input from the hook (phase 9b): modifier + click, drag or scroll. Ignored while paused. */
  mouse(event: Omit<RawMouseEvent, 'time'>): void {
    this.#mouseEvents[event.type]++;
    if (this.#paused) return;
    const raw = { ...event, time: this.#now() };
    if (this.#pointer) {
      // Ctrl + wheel is zoom, and how Windows delivers a trackpad pinch.
      for (const signal of this.#pointerTracker.handle(raw, { zoom: this.#holds(CTRL) })) this.#pointer(signal);
    }
    for (const badge of this.#engine.handleMouse(raw)) {
      this.#badgesSent++;
      this.#mouseCards++;
      this.#send(badge);
    }
  }

  /** Lock, unlock, suspend, resume: forget held keys so nothing sticks. */
  reset(): void {
    this.#held.clear();
    this.#pointerTracker.reset();
    for (const badge of this.#engine.reset(this.#now())) this.#send(badge);
  }

  /** Counts only, for `--diagnostics`: how many key events arrived and how many card updates went out. */
  get counts(): { readonly keyEvents: number; readonly badgesSent: number; readonly mouse: Readonly<Record<'down' | 'up' | 'move' | 'wheel', number>>; readonly mouseCards: number } {
    return { keyEvents: this.#keyEvents, badgesSent: this.#badgesSent, mouse: { ...this.#mouseEvents }, mouseCards: this.#mouseCards };
  }

  /** True once any key event arrived (used only to diagnose missing permissions). */
  get receivedAny(): boolean {
    return this.#receivedAny;
  }
}
