import type { PackStore } from '@nkeys/catalog';
import type { ForegroundIdentity } from './activeApp';

/** Automatic (follow the focused app) or a pack pinned from the tray (`null` = keycaps only). */
export type PackChoice = { readonly mode: 'auto' } | { readonly mode: 'pinned'; readonly packId: string | null };

export interface Selection {
  readonly packId: string | null;
  readonly appName?: string;
  readonly source: 'detected' | 'pinned' | 'none';
}

/** Decides which pack labels shortcuts. Pure: give it focused-app changes and tray choices. */
export class PackSelector {
  readonly #store: PackStore;
  readonly #ownPid: number;
  #choice: PackChoice;
  #last: ForegroundIdentity | undefined;
  #current: Selection;

  constructor(store: PackStore, choice: PackChoice, ownPid: number) {
    this.#store = store;
    this.#choice = choice;
    this.#ownPid = ownPid;
    this.#current = this.#compute();
  }

  get choice(): PackChoice {
    return this.#choice;
  }

  get current(): Selection {
    return this.#current;
  }

  setChoice(choice: PackChoice): Selection {
    this.#choice = choice;
    this.#current = this.#compute();
    return this.#current;
  }

  /**
   * Report the focused app. Returns the new selection if it changed, otherwise null.
   * nKeys' own windows and failed lookups keep the previous pack, so opening the tray menu doesn't flicker.
   */
  foreground(app: ForegroundIdentity | undefined): Selection | null {
    if (app === undefined || app.pid === this.#ownPid) return null;
    this.#last = app;
    const next = this.#compute();
    if (next.packId === this.#current.packId && next.source === this.#current.source) return null;
    this.#current = next;
    return next;
  }

  #compute(): Selection {
    const id = this.#choice.mode === 'pinned' ? this.#choice.packId : this.#last ? this.#store.match(this.#last) : undefined;
    const pack = id ? this.#store.get(id) : undefined;
    const source = this.#choice.mode === 'pinned' ? 'pinned' : pack ? 'detected' : 'none';
    return pack ? { packId: pack.app.id, appName: pack.app.name, source } : { packId: null, source };
  }
}
