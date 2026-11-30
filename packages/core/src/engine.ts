import { Classifier, DEFAULT_SINGLE_KEYS, type ClassifierOptions, type ClassifyContext } from './classify.ts';
import { isModifierKey, isPrintableKey, keyNameFromCode, typedChar, type KeyName, type MouseGesture, type PhysicalModifier } from './keymap.ts';
import { columnsFor, type BadgeColumns, type ResolvedBinding, type ShortcutLookup } from './resolve.ts';
import { KeyTracker, type KeyPress, type KeyRelease } from './tracker.ts';
import { comboId, makeCombo, neutralFromPhysical, renderModifiers, type Combo, type NeutralModifier } from './translate.ts';
import { PLATFORMS } from './types.ts';
import type { Platform, RawKeyEvent, RawMouseEvent } from './types.ts';

/** What the renderer draws (PLAN §4). One card per combo. */
export interface BadgeModel {
  readonly id: string;
  /** Canonical neutral combo, e.g. `Mod+J`. */
  readonly combo: string;
  readonly columns: BadgeColumns;
  readonly action?: string;
  readonly app?: string;
  /** ×N counter: presses or auto-repeats while the card was visible. */
  readonly repeat: number;
  /** True while a hold key (Space for the Hand tool) is down; the fade timer starts on release. */
  readonly held: boolean;
  /** Time of the last change; the renderer's hold timer runs from here. */
  readonly time: number;
  /** All-keys mode only: the recent text typed (US layout), shown instead of keycaps. */
  readonly typed?: string;
  /** The waiting card (D26): modifiers held or latched, waiting for a key or click. */
  readonly pending?: boolean;
  /** Remove this card now (a waiting card was completed or let go, a click became a double-click). */
  readonly dismiss?: boolean;
}

/** Shortcuts only (default) or every key press, with typing collected into one card (D22). */
export type DisplayMode = 'shortcuts' | 'all';

const TYPING_ID = 'typing';
const MOUSE_HOLD = 'mouse';
/** Movement (px) before a press with a modifier becomes a drag rather than a click. */
const DRAG_THRESHOLD_PX = 6;
const MAX_TYPED = 30;
/** Two clicks of the same button and modifiers within this time make a double-click. */
const DOUBLE_CLICK_MS = 400;

type BaseModifier = 'Ctrl' | 'Alt' | 'Shift' | 'Meta';
const baseOf = (m: PhysicalModifier): BaseModifier => m.replace(/Right$/, '') as BaseModifier;

export interface ActivePack {
  readonly app?: string;
  readonly singleKeys?: readonly KeyName[];
  readonly lookup: ShortcutLookup;
}

export interface EngineOptions extends ClassifierOptions {
  /** How long a card stays after its last press or release. Default 2000 ms (PLAN §7.4). */
  readonly holdMs?: number;
  /** Most cards visible at once; the oldest is dropped. Default 3. */
  readonly maxBadges?: number;
  /** Default 'shortcuts'. */
  readonly displayMode?: DisplayMode;
  /** Sticky Keys (D26): a modifier tapped alone waits for the next key; tapped twice it locks. Default off. */
  readonly stickyKeys?: boolean;
}

interface VisibleBadge {
  model: BadgeModel;
  /** Key (or `mouse`) whose release ends the hold. */
  holdKey: string | undefined;
}

/**
 * The whole key pipeline for one capture platform: tracker → classifier → pack lookup → translation → badges.
 * Pure and clock-free: every input carries its own time, and output is the list of badges that changed.
 */
export class Engine {
  readonly #platform: Platform;
  readonly #holdMs: number;
  readonly #maxBadges: number;
  readonly #tracker = new KeyTracker();
  readonly #classifier: Classifier;
  readonly #visible = new Map<string, VisibleBadge>();
  #pack: ActivePack | null = null;
  #context: ClassifyContext;
  #nextId = 1;
  #displayMode: DisplayMode;
  /** A mouse button pressed with a modifier held, until it is released. */
  #mouse: { button: number; x: number; y: number; mods: readonly NeutralModifier[]; dragging: boolean } | undefined;
  #lastClick: { sig: string; time: number; id: string } | undefined;
  #sticky: boolean;
  /** Sticky Keys: modifiers tapped once (used by the next key) and tapped twice (until tapped again). */
  readonly #latched = new Set<BaseModifier>();
  readonly #locked = new Set<BaseModifier>();
  /** Modifiers pressed since the last other key: a release of one of these is a "tap". */
  readonly #taps = new Set<BaseModifier>();
  #pending: { model: BadgeModel; sig: string } | undefined;
  /** After a shortcut, no waiting card until all modifiers are let go. */
  #pendingSuppressed = false;

  constructor(options: EngineOptions) {
    this.#platform = options.platform;
    this.#holdMs = options.holdMs ?? 2_000;
    this.#maxBadges = options.maxBadges ?? 3;
    this.#classifier = new Classifier(options);
    this.#displayMode = options.displayMode ?? 'shortcuts';
    this.#sticky = options.stickyKeys ?? false;
    this.#context = this.#makeContext();
  }

  setDisplayMode(mode: DisplayMode): void {
    this.#displayMode = mode;
  }

  get displayMode(): DisplayMode {
    return this.#displayMode;
  }

  setStickyKeys(on: boolean): void {
    this.#sticky = on;
    if (!on) {
      this.#latched.clear();
      this.#locked.clear();
    }
  }

  setPack(pack: ActivePack | null): void {
    this.#pack = pack;
    this.#context = this.#makeContext();
  }

  handle(event: RawKeyEvent): BadgeModel[] {
    const name = keyNameFromCode(event.keycode);
    if (name && isModifierKey(name)) return this.#modifier(name, event);
    if (name && event.type === 'down') this.#taps.clear();
    const out = this.#tracker.handle(event);
    if (!out) return [];
    return out.kind === 'press' ? this.#press(out) : this.#release(out);
  }

  /**
   * Mouse input (phase 9b): with a modifier held, a click, drag or scroll becomes a card (`Alt+Drag`, `Mod+Click`).
   * Plain mouse use never shows. A drag card stays held until the button is released.
   */
  handleMouse(event: RawMouseEvent): BadgeModel[] {
    switch (event.type) {
      case 'down': {
        this.#taps.clear();
        const mods = this.#effectiveMods();
        this.#latched.clear();
        this.#mouse = mods.length > 0 ? { button: event.button ?? 1, x: event.x ?? 0, y: event.y ?? 0, mods, dragging: false } : undefined;
        return [];
      }
      case 'move': {
        const m = this.#mouse;
        if (!m || m.dragging) return [];
        if (Math.hypot((event.x ?? m.x) - m.x, (event.y ?? m.y) - m.y) < DRAG_THRESHOLD_PX) return [];
        m.dragging = true;
        const gesture: MouseGesture = m.button === 2 ? 'RightDrag' : m.button === 3 ? 'MiddleDrag' : 'Drag';
        return this.#showCombo(makeCombo(m.mods, gesture), event.time, MOUSE_HOLD, true, true);
      }
      case 'up': {
        const m = this.#mouse;
        this.#mouse = undefined;
        if (!m) return [];
        if (m.dragging) return this.#release({ key: MOUSE_HOLD, time: event.time });
        const gesture: MouseGesture = m.button === 2 ? 'RightClick' : m.button === 3 ? 'MiddleClick' : 'Click';
        const sig = `${m.mods.join('+')}:${m.button}`;
        const last = this.#lastClick;
        if (gesture === 'Click' && last && last.sig === sig && event.time - last.time <= DOUBLE_CLICK_MS) {
          this.#lastClick = undefined;
          const prev = this.#visible.get(last.id);
          const out: BadgeModel[] = [];
          if (prev) {
            this.#visible.delete(last.id);
            out.push({ ...prev.model, dismiss: true, held: false, time: event.time });
          }
          return [...out, ...this.#showCombo(makeCombo(m.mods, 'DoubleClick'), event.time, 'DoubleClick')];
        }
        const combo = makeCombo(m.mods, gesture);
        this.#lastClick = gesture === 'Click' ? { sig, time: event.time, id: comboId(combo) } : undefined;
        return this.#showCombo(combo, event.time, gesture);
      }
      case 'wheel': {
        const mods = this.#effectiveMods();
        if (mods.length === 0) return [];
        this.#latched.clear();
        return this.#showCombo(makeCombo(mods, 'Scroll'), event.time, 'Scroll', false, true);
      }
    }
  }

  /** Clear all held state (lock, unlock, suspend, resume). Held cards are released and start their timer. */
  reset(time: number): BadgeModel[] {
    this.#mouse = undefined;
    this.#lastClick = undefined;
    this.#latched.clear();
    this.#locked.clear();
    this.#taps.clear();
    this.#pendingSuppressed = false;
    const dismissed = this.#dismissPending(time);
    this.#tracker.reset();
    this.#classifier.reset();
    const changed: BadgeModel[] = [];
    for (const badge of this.#visible.values()) {
      if (badge.model.held) changed.push(this.#update(badge, { held: false, time }, undefined));
    }
    return [...dismissed, ...changed];
  }

  #press(raw: KeyPress): BadgeModel[] {
    const sticky = [...this.#latched, ...this.#locked];
    const press: KeyPress = sticky.length > 0 ? { ...raw, mods: [...new Set([...raw.mods, ...sticky])] } : raw;
    const usedLatch = this.#latched.size > 0 && !raw.repeat;
    if (usedLatch) this.#latched.clear();
    const result = this.#pressInner(press);
    // Locked Sticky Keys stay: show them waiting again.
    return usedLatch || this.#locked.size > 0 ? [...result, ...this.#updatePending(raw.time)] : result;
  }

  #pressInner(press: KeyPress): BadgeModel[] {
    const decision = this.#classifier.classify(press, this.#context);
    if (decision.show) return this.#showCombo(decision.combo, press.time, press.key);
    if (this.#displayMode !== 'all' || decision.reason === 'altgr') return [];

    const shiftOnly = press.mods.every((m) => m === 'Shift' || m === 'ShiftRight');
    if (shiftOnly && isPrintableKey(press.key)) return this.#type(press);
    // Held Ctrl/Cmd/Alt combos still show once; plain keys (Backspace, arrows) count up.
    if (press.repeat && !shiftOnly) return [];
    return this.#showCombo(makeCombo(neutralFromPhysical(press.mods, this.#platform), press.key), press.time, press.key);
  }

  /** All-keys mode: append typed text to the single typing card. */
  #type(press: KeyPress): BadgeModel[] {
    const char = typedChar(press.key, press.mods.length > 0);
    if (char === undefined) return [];
    this.#expire(press.time);
    const existing = this.#visible.get(TYPING_ID);
    const typed = ((existing?.model.typed ?? '') + char).slice(-MAX_TYPED);
    const columns = { win: [typed], mac: [typed], linux: [typed] };
    if (existing) {
      this.#visible.delete(TYPING_ID);
      this.#visible.set(TYPING_ID, existing);
      return [this.#update(existing, { typed, columns, time: press.time }, undefined)];
    }
    const model: BadgeModel = { id: `b${this.#nextId++}`, combo: TYPING_ID, columns, repeat: 1, held: false, time: press.time, typed };
    this.#add(TYPING_ID, { model, holdKey: undefined });
    return [model];
  }

  #showCombo(combo: Combo, time: number, holdKey: string, forceHold = false, noCount = false): BadgeModel[] {
    const dismissed = this.#dismissPending(time);
    if (this.#tracker.heldModifiers.length > 0) this.#pendingSuppressed = true;
    this.#expire(time);
    const id = comboId(combo);
    const resolved = this.#pack?.lookup.find(combo, this.#platform);
    const holds = forceHold || this.#holds(combo, resolved);

    const existing = this.#visible.get(id);
    if (existing) {
      this.#visible.delete(id);
      this.#visible.set(id, existing); // move to newest
      return [
        ...dismissed,
        this.#update(
          existing,
          { repeat: noCount ? existing.model.repeat : existing.model.repeat + 1, held: existing.model.held || holds, time },
          holds ? holdKey : existing.holdKey,
        ),
      ];
    }

    const model = this.#newModel(id, combo, resolved, holds, time);
    this.#add(id, { model, holdKey: holds ? holdKey : undefined });
    return [...dismissed, model];
  }

  /** Modifier key events: track them, handle Sticky Keys taps, and update the waiting card. */
  #modifier(name: PhysicalModifier, event: RawKeyEvent): BadgeModel[] {
    const base = baseOf(name);
    const heldBefore = this.#tracker.heldModifiers.some((m) => baseOf(m) === base);
    this.#tracker.handle(event);
    if (event.type === 'down') {
      if (!heldBefore) this.#taps.add(base);
    } else {
      const stillHeld = this.#tracker.heldModifiers.some((m) => baseOf(m) === base);
      if (this.#sticky && this.#taps.has(base) && !stillHeld) this.#toggleLatch(base);
      this.#taps.delete(base);
    }
    return this.#updatePending(event.time);
  }

  /** Sticky Keys: tap once to latch, twice to lock, again to release (as Windows and macOS do). */
  #toggleLatch(base: BaseModifier): void {
    if (this.#locked.has(base)) {
      this.#locked.delete(base);
    } else if (this.#latched.has(base)) {
      this.#latched.delete(base);
      this.#locked.add(base);
    } else {
      this.#latched.add(base);
    }
  }

  /** Held, latched and locked modifiers as neutral modifiers. */
  #effectiveMods(): NeutralModifier[] {
    const physical: PhysicalModifier[] = [...this.#tracker.heldModifiers, ...this.#latched, ...this.#locked];
    return neutralFromPhysical(physical, this.#platform);
  }

  /** The waiting card (D26): shown while a non-Shift modifier is held, or any modifier is latched or locked. */
  #updatePending(time: number): BadgeModel[] {
    if (this.#tracker.heldModifiers.length === 0) this.#pendingSuppressed = false;
    const held = this.#tracker.heldModifiers;
    // AltGr on Windows (right Alt + synthetic left Ctrl) is typing, not a shortcut in progress.
    if (this.#platform === 'win' && held.includes('AltRight') && held.includes('Ctrl')) return this.#dismissPending(time);
    const mods = this.#effectiveMods();
    const sticky = this.#latched.size + this.#locked.size > 0;
    const showable = mods.length > 0 && (sticky || mods.some((m) => m !== 'Shift'));
    if (!showable || (this.#pendingSuppressed && !sticky)) return this.#dismissPending(time);
    const sig = mods.join('+');
    if (this.#pending?.sig === sig) return [];
    const column = (p: (typeof PLATFORMS)[number]): readonly string[] | null => {
      const labels = renderModifiers(mods, p);
      return labels ? [...labels, '…'] : null;
    };
    const model: BadgeModel = {
      id: this.#pending?.model.id ?? `p${this.#nextId++}`,
      combo: 'pending',
      columns: { win: column('win'), mac: column('mac'), linux: column('linux') },
      repeat: 1,
      held: true,
      pending: true,
      time,
    };
    this.#pending = { model, sig };
    return [model];
  }

  #dismissPending(time: number): BadgeModel[] {
    const p = this.#pending;
    if (!p) return [];
    this.#pending = undefined;
    return [{ ...p.model, held: false, dismiss: true, time }];
  }

  #add(id: string, badge: VisibleBadge): void {
    this.#visible.set(id, badge);
    while (this.#visible.size > this.#maxBadges) {
      const oldest = this.#visible.keys().next().value;
      if (oldest === undefined) break;
      this.#visible.delete(oldest);
    }
  }

  #release(release: Pick<KeyRelease, 'key' | 'time'> | { key: string; time: number }): BadgeModel[] {
    const changed: BadgeModel[] = [];
    for (const badge of this.#visible.values()) {
      if (badge.model.held && badge.holdKey === release.key) {
        changed.push(this.#update(badge, { held: false, time: release.time }, undefined));
      }
    }
    return changed;
  }

  #holds(combo: Combo, resolved: ResolvedBinding | undefined): boolean {
    if (resolved) return resolved.binding.hold === true;
    // Without a binding, plain Space holds by default (Hand tool in most creative apps).
    return combo.key === 'Space' && combo.mods.length === 0;
  }

  #newModel(id: string, combo: Combo, resolved: ResolvedBinding | undefined, held: boolean, time: number): BadgeModel {
    const app = this.#pack?.app;
    return {
      id: `b${this.#nextId++}`,
      combo: id,
      columns: columnsFor(combo, resolved),
      ...(resolved ? { action: resolved.binding.action } : {}),
      ...(app !== undefined ? { app } : {}),
      repeat: 1,
      held,
      time,
    };
  }

  #update(
    badge: VisibleBadge,
    patch: Partial<Pick<BadgeModel, 'repeat' | 'held' | 'time' | 'typed' | 'columns'>>,
    holdKey: string | undefined,
  ): BadgeModel {
    badge.model = { ...badge.model, ...patch };
    badge.holdKey = holdKey;
    return badge.model;
  }

  #expire(now: number): void {
    for (const [id, badge] of this.#visible) {
      if (!badge.model.held && now - badge.model.time >= this.#holdMs) this.#visible.delete(id);
    }
  }

  #makeContext(): ClassifyContext {
    const pack = this.#pack;
    return {
      singleKeys: new Set(pack?.singleKeys ?? DEFAULT_SINGLE_KEYS),
      isListed: (combo) => pack?.lookup.find(combo, this.#platform) !== undefined,
    };
  }
}
