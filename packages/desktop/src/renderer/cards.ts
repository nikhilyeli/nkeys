import type { BadgeModel, Platform } from '@nkeys/core';
import type { OverlayConfig } from '../shared/config';

/** Badge cards (PLAN §7.4). DOM is built with textContent only; no markup from labels ever reaches the page. */

const PLATFORM_TITLE: Record<Platform, string> = { win: 'Windows', mac: 'macOS', linux: 'Linux' };

export interface ColumnView {
  /** `all`: every visible platform has these keys, shown once without a label (D13). */
  readonly platform: Platform | 'all';
  readonly title?: string;
  /** Keycap labels, or null when the platform has no equivalent (D7). */
  readonly keys: readonly string[] | null;
}

export interface CardView {
  readonly columns: readonly ColumnView[];
  readonly action?: string;
  readonly app?: string;
  /** Present only when above 1. */
  readonly repeat?: number;
  readonly held: boolean;
  readonly unknown: boolean;
  /** All-keys mode typing card: the text, shown instead of keycaps (D22). */
  readonly typed?: string;
  /** Waiting card: modifiers held or latched, waiting for a key or click (D26). */
  readonly pending: boolean;
}

const sameKeys = (a: readonly string[] | null, b: readonly string[] | null): boolean =>
  a !== null && b !== null && a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * D13: the configured columns in order, minus a Windows/Linux column that repeats the other one shown earlier
 * (Windows-first hides a matching Linux; Linux-first hides a matching Windows).
 */
export function visibleColumns(badge: BadgeModel, columns: readonly Platform[]): Platform[] {
  const twin: Partial<Record<Platform, Platform>> = { win: 'linux', linux: 'win' };
  return columns.filter((p, i) => {
    const other = twin[p];
    return !(other && columns.indexOf(other) !== -1 && columns.indexOf(other) < i && sameKeys(badge.columns[p], badge.columns[other]));
  });
}

export function cardView(badge: BadgeModel, config: OverlayConfig): CardView {
  if (badge.typed !== undefined) {
    return { columns: [], typed: badge.typed, held: false, unknown: false, pending: false };
  }
  const platforms = visibleColumns(badge, config.columns);
  const first = platforms[0] ? badge.columns[platforms[0]] : null;
  const identical = platforms.length > 1 && first !== null && platforms.every((p) => sameKeys(badge.columns[p], first));
  return {
    columns: identical
      ? [{ platform: 'all', keys: first }]
      : platforms.map((platform) => ({ platform, title: PLATFORM_TITLE[platform], keys: badge.columns[platform] })),
    ...(badge.action !== undefined ? { action: badge.action } : {}),
    ...(config.showApp && badge.app !== undefined ? { app: badge.app } : {}),
    ...(badge.repeat > 1 ? { repeat: badge.repeat } : {}),
    held: badge.held,
    unknown: badge.action === undefined && badge.pending !== true,
    pending: badge.pending === true,
  };
}

function node<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function ariaLabel(view: CardView): string {
  if (view.typed !== undefined) return `Typed: ${view.typed}`;
  const cols = view.columns
    .map((c) => `${c.title !== undefined ? `${c.title} ` : ''}${c.keys ? c.keys.join('+') : 'none'}`)
    .join(', ');
  return view.action !== undefined ? `${cols}: ${view.action}` : cols;
}

/** Replace `into`'s content with the card for `view`. Leaves `into`'s lifecycle classes (in, leaving) alone. */
export function renderCard(doc: Document, view: CardView, into: HTMLElement): void {
  const row = node(doc, 'div', 'row');
  view.columns.forEach((column, i) => {
    if (i > 0) row.append(node(doc, 'span', 'divider'));
    const col = node(doc, 'div', `col col-${column.platform}`);
    if (column.title !== undefined) col.append(node(doc, 'span', 'platform', column.title));
    const caps = node(doc, 'div', 'caps');
    if (column.keys === null) {
      caps.append(node(doc, 'span', 'none', '–'));
    } else {
      column.keys.forEach((key, k) => {
        if (k > 0) caps.append(node(doc, 'span', 'plus', '+'));
        // The waiting card ends with an ellipsis: the key still to come, drawn as a gap, not a keycap.
        caps.append(key === '…' ? node(doc, 'span', 'wait', '…') : node(doc, 'kbd', 'cap', key));
      });
    }
    col.append(caps);
    row.append(col);
  });

  const parts: HTMLElement[] = view.typed !== undefined ? [node(doc, 'div', 'typed', view.typed)] : [row];
  if (view.action !== undefined) parts.push(node(doc, 'div', 'action', view.action));
  if (view.app !== undefined) parts.push(node(doc, 'div', 'app', view.app));
  if (view.repeat !== undefined) parts.push(node(doc, 'span', 'repeat', `×${view.repeat}`));
  into.replaceChildren(...parts);

  into.classList.toggle('held', view.held);
  into.classList.toggle('unknown', view.unknown);
  into.classList.toggle('typing', view.typed !== undefined);
  into.classList.toggle('pending', view.pending);
  into.setAttribute('aria-label', ariaLabel(view));
}

export interface StackTimers {
  /** Run after the next paint so the enter transition plays. */
  readonly frame: (fn: () => void) => void;
}

const defaultTimers: StackTimers = {
  frame: (fn) => requestAnimationFrame(() => requestAnimationFrame(fn)),
};

interface Card {
  readonly el: HTMLElement;
  badge: BadgeModel;
  timer: ReturnType<typeof setTimeout> | undefined;
}

/** The visible cards: newest at the bottom, at most `maxCards`, each fading `holdMs` after its last update. */
export class CardStack {
  readonly #doc: Document;
  readonly #root: HTMLElement;
  readonly #timers: StackTimers;
  readonly #cards = new Map<string, Card>();
  #config: OverlayConfig;

  constructor(doc: Document, root: HTMLElement, config: OverlayConfig, timers: StackTimers = defaultTimers) {
    this.#doc = doc;
    this.#root = root;
    this.#timers = timers;
    this.#config = config;
    this.#applyCss();
  }

  setConfig(config: OverlayConfig): void {
    this.#config = config;
    this.#applyCss();
    for (const card of this.#cards.values()) renderCard(this.#doc, cardView(card.badge, config), card.el);
    this.#evict();
  }

  show(badge: BadgeModel): void {
    if (badge.dismiss === true) {
      this.#remove(badge.id);
      return;
    }
    const existing = this.#cards.get(badge.id);
    if (existing) {
      existing.badge = badge;
      renderCard(this.#doc, cardView(badge, this.#config), existing.el);
      if (badge.pending === true) return; // a waiting card grows quietly and has no timer
      existing.el.classList.remove('bump');
      void existing.el.offsetWidth; // restart the bump animation
      existing.el.classList.add('bump');
      this.#schedule(existing);
      return;
    }

    const el = node(this.#doc, 'section', 'card');
    el.setAttribute('role', 'status');
    renderCard(this.#doc, cardView(badge, this.#config), el);
    this.#root.append(el); // newest at the bottom
    const card: Card = { el, badge, timer: undefined };
    this.#cards.set(badge.id, card);
    this.#timers.frame(() => el.classList.add('in'));
    this.#schedule(card);
    this.#evict();
  }

  #schedule(card: Card): void {
    if (card.timer !== undefined) clearTimeout(card.timer);
    card.timer = card.badge.held ? undefined : setTimeout(() => this.#remove(card.badge.id), this.#config.holdMs);
  }

  #remove(id: string): void {
    const card = this.#cards.get(id);
    if (!card) return;
    this.#cards.delete(id);
    if (card.timer !== undefined) clearTimeout(card.timer);
    card.el.classList.remove('in');
    card.el.classList.add('leaving');
    setTimeout(() => card.el.remove(), this.#config.fadeMs);
  }

  /** Keep at most maxCards shortcut cards; the waiting card does not count and is never evicted. */
  #evict(): void {
    const shortcuts = () => [...this.#cards.values()].filter((c) => c.badge.pending !== true);
    let list = shortcuts();
    while (list.length > this.#config.maxCards) {
      const oldest = list[0];
      if (!oldest) break;
      this.#remove(oldest.badge.id);
      list = shortcuts();
    }
  }

  #applyCss(): void {
    this.#root.style.setProperty('--enter-ms', `${this.#config.enterMs}ms`);
    this.#root.style.setProperty('--fade-ms', `${this.#config.fadeMs}ms`);
  }
}
