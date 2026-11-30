import type { BadgeModel, Platform } from '@nkeys/core';

// Timings from PLAN §7.4. Phase 5 makes these and the columns configurable.
const ENTER_MS = 140;
const HOLD_MS = 2_000;
const FADE_MS = 300;
const MAX_CARDS = 3;

const PLATFORM_LABEL: Record<Platform, string> = { win: 'Windows', mac: 'macOS', linux: 'Linux' };

const params = new URLSearchParams(location.search);
if (params.get('backdrop') === '1') document.body.classList.add('backdrop');

/** D13: Windows + macOS by default; Linux only when asked for and different from Windows. */
const requested = (params.get('columns') ?? 'win,mac').split(',').filter((c): c is Platform => c === 'win' || c === 'mac' || c === 'linux');

const stack = document.getElementById('stack') as HTMLElement;

interface Card {
  readonly el: HTMLElement;
  timer: ReturnType<typeof setTimeout> | undefined;
}
const cards = new Map<string, Card>();

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function sameKeys(a: readonly string[] | null, b: readonly string[] | null): boolean {
  return a !== null && b !== null && a.length === b.length && a.every((v, i) => v === b[i]);
}

function columnsFor(badge: BadgeModel): Platform[] {
  return requested.filter((p) => !(p === 'linux' && requested.includes('win') && sameKeys(badge.columns.linux, badge.columns.win)));
}

function renderColumn(platform: Platform, keys: readonly string[] | null): HTMLElement {
  const col = el('div', `col col-${platform}`);
  col.append(el('span', 'platform', PLATFORM_LABEL[platform]));
  const caps = el('div', 'caps');
  if (keys === null) {
    caps.append(el('span', 'none', '–'));
  } else {
    keys.forEach((k, i) => {
      if (i > 0) caps.append(el('span', 'plus', '+'));
      caps.append(el('kbd', 'cap', k));
    });
  }
  col.append(caps);
  return col;
}

function fill(card: HTMLElement, badge: BadgeModel): void {
  card.replaceChildren();
  const row = el('div', 'row');
  columnsFor(badge).forEach((platform, i) => {
    if (i > 0) row.append(el('span', 'divider'));
    row.append(renderColumn(platform, badge.columns[platform]));
  });
  card.append(row);
  if (badge.action !== undefined) card.append(el('div', 'action', badge.action));
  if (badge.repeat > 1) card.append(el('span', 'repeat', `×${badge.repeat}`));
  card.classList.toggle('held', badge.held);
  card.classList.toggle('unknown', badge.action === undefined);
}

function remove(id: string): void {
  const card = cards.get(id);
  if (!card) return;
  cards.delete(id);
  if (card.timer) clearTimeout(card.timer);
  card.el.classList.add('leaving');
  card.el.classList.remove('in');
  setTimeout(() => card.el.remove(), FADE_MS);
}

function schedule(id: string, badge: BadgeModel): void {
  const card = cards.get(id);
  if (!card) return;
  if (card.timer) clearTimeout(card.timer);
  card.timer = badge.held ? undefined : setTimeout(() => remove(id), HOLD_MS);
}

function show(badge: BadgeModel): void {
  const existing = cards.get(badge.id);
  if (existing) {
    fill(existing.el, badge);
    existing.el.classList.remove('bump');
    void existing.el.offsetWidth; // restart the bump animation
    existing.el.classList.add('bump');
    schedule(badge.id, badge);
    return;
  }

  const node = el('section', 'card');
  node.setAttribute('role', 'status');
  fill(node, badge);
  stack.append(node); // newest at the bottom
  cards.set(badge.id, { el: node, timer: undefined });
  requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('in')));
  schedule(badge.id, badge);

  while (cards.size > MAX_CARDS) {
    const oldest = cards.keys().next().value;
    if (oldest === undefined) break;
    remove(oldest);
  }
}

document.documentElement.style.setProperty('--enter-ms', `${ENTER_MS}ms`);
document.documentElement.style.setProperty('--fade-ms', `${FADE_MS}ms`);
window.nkeys.onBadge(show);
