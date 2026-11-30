import { Classifier, DEFAULT_SINGLE_KEYS, type ClassifierOptions, type ClassifyContext } from './classify.ts';
import { isPrintableKey, typedChar, type KeyName } from './keymap.ts';
import { columnsFor, type BadgeColumns, type ResolvedBinding, type ShortcutLookup } from './resolve.ts';
import { KeyTracker, type KeyPress, type KeyRelease } from './tracker.ts';
import { comboId, makeCombo, neutralFromPhysical, type Combo } from './translate.ts';
import type { Platform, RawKeyEvent } from './types.ts';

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
}

/** Shortcuts only (default) or every key press, with typing collected into one card (D22). */
export type DisplayMode = 'shortcuts' | 'all';

const TYPING_ID = 'typing';
const MAX_TYPED = 30;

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
}

interface VisibleBadge {
  model: BadgeModel;
  /** Key whose release ends the hold, when held. */
  holdKey: KeyName | undefined;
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

  constructor(options: EngineOptions) {
    this.#platform = options.platform;
    this.#holdMs = options.holdMs ?? 2_000;
    this.#maxBadges = options.maxBadges ?? 3;
    this.#classifier = new Classifier(options);
    this.#displayMode = options.displayMode ?? 'shortcuts';
    this.#context = this.#makeContext();
  }

  setDisplayMode(mode: DisplayMode): void {
    this.#displayMode = mode;
  }

  get displayMode(): DisplayMode {
    return this.#displayMode;
  }

  setPack(pack: ActivePack | null): void {
    this.#pack = pack;
    this.#context = this.#makeContext();
  }

  handle(event: RawKeyEvent): BadgeModel[] {
    const out = this.#tracker.handle(event);
    if (!out) return [];
    return out.kind === 'press' ? this.#press(out) : this.#release(out);
  }

  /** Clear all held state (lock, unlock, suspend, resume). Held cards are released and start their timer. */
  reset(time: number): BadgeModel[] {
    this.#tracker.reset();
    this.#classifier.reset();
    const changed: BadgeModel[] = [];
    for (const badge of this.#visible.values()) {
      if (badge.model.held) changed.push(this.#update(badge, { held: false, time }, undefined));
    }
    return changed;
  }

  #press(press: KeyPress): BadgeModel[] {
    const decision = this.#classifier.classify(press, this.#context);
    if (decision.show) return this.#showCombo(decision.combo, press);
    if (this.#displayMode !== 'all' || decision.reason === 'altgr') return [];

    const shiftOnly = press.mods.every((m) => m === 'Shift' || m === 'ShiftRight');
    if (shiftOnly && isPrintableKey(press.key)) return this.#type(press);
    // Held Ctrl/Cmd/Alt combos still show once; plain keys (Backspace, arrows) count up.
    if (press.repeat && !shiftOnly) return [];
    return this.#showCombo(makeCombo(neutralFromPhysical(press.mods, this.#platform), press.key), press);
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

  #showCombo(combo: Combo, press: KeyPress): BadgeModel[] {
    this.#expire(press.time);
    const id = comboId(combo);
    const resolved = this.#pack?.lookup.find(combo, this.#platform);
    const holds = this.#holds(combo, resolved);

    const existing = this.#visible.get(id);
    if (existing) {
      this.#visible.delete(id);
      this.#visible.set(id, existing); // move to newest
      return [
        this.#update(
          existing,
          { repeat: existing.model.repeat + 1, held: existing.model.held || holds, time: press.time },
          holds ? press.key : existing.holdKey,
        ),
      ];
    }

    const model = this.#newModel(id, combo, resolved, holds, press.time);
    this.#add(id, { model, holdKey: holds ? press.key : undefined });
    return [model];
  }

  #add(id: string, badge: VisibleBadge): void {
    this.#visible.set(id, badge);
    while (this.#visible.size > this.#maxBadges) {
      const oldest = this.#visible.keys().next().value;
      if (oldest === undefined) break;
      this.#visible.delete(oldest);
    }
  }

  #release(release: KeyRelease): BadgeModel[] {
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
    holdKey: KeyName | undefined,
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
