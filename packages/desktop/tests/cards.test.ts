// @vitest-environment happy-dom
import type { BadgeModel } from '@nkeys/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardStack, cardView, renderCard, visibleColumns } from '../src/renderer/cards.ts';
import { DEFAULT_OVERLAY_CONFIG, type OverlayConfig } from '../src/shared/config.ts';

const badge = (over: Partial<BadgeModel> = {}): BadgeModel => ({
  id: 'b1',
  combo: 'Mod+J',
  columns: { win: ['Ctrl', 'J'], mac: ['⌘', 'J'], linux: ['Ctrl', 'J'] },
  action: 'Duplicate Layer',
  app: 'Adobe Photoshop',
  repeat: 1,
  held: false,
  time: 0,
  ...over,
});

const ALL: OverlayConfig = { ...DEFAULT_OVERLAY_CONFIG, columns: ['win', 'mac', 'linux'] };
const formatDoc = badge({
  combo: 'Alt+Shift+F',
  columns: { win: ['Alt', 'Shift', 'F'], mac: ['⌥', '⇧', 'F'], linux: ['Ctrl', 'Shift', 'I'] },
  action: 'Format Document',
});

describe('visibleColumns (D13)', () => {
  it('shows Windows and macOS by default', () => {
    expect(visibleColumns(badge(), DEFAULT_OVERLAY_CONFIG.columns)).toEqual(['win', 'mac']);
  });

  it('hides Linux when it matches Windows', () => {
    expect(visibleColumns(badge(), ALL.columns)).toEqual(['win', 'mac']);
  });

  it('shows Linux when it differs from Windows', () => {
    expect(visibleColumns(formatDoc, ALL.columns)).toEqual(['win', 'mac', 'linux']);
  });

  it('follows the configured order, so a Mac user can see macOS first', () => {
    expect(visibleColumns(badge(), ['mac', 'win'])).toEqual(['mac', 'win']);
  });

  it('with Linux first, hides Windows when it matches Linux (the later duplicate goes)', () => {
    expect(visibleColumns(badge(), ['linux', 'mac', 'win'])).toEqual(['linux', 'mac']);
    expect(visibleColumns(formatDoc, ['linux', 'mac', 'win'])).toEqual(['linux', 'mac', 'win']);
  });

  it('keeps Linux when Windows is not shown', () => {
    expect(visibleColumns(badge(), ['mac', 'linux'])).toEqual(['mac', 'linux']);
  });
});

describe('cardView — labels for every column', () => {
  it('carries each platform its own keycaps and title', () => {
    expect(cardView(formatDoc, ALL).columns).toEqual([
      { platform: 'win', title: 'Windows', keys: ['Alt', 'Shift', 'F'] },
      { platform: 'mac', title: 'macOS', keys: ['⌥', '⇧', 'F'] },
      { platform: 'linux', title: 'Linux', keys: ['Ctrl', 'Shift', 'I'] },
    ]);
  });

  it('keeps a null column as "no equivalent" (D7)', () => {
    const view = cardView(badge({ combo: 'MacCtrl+J', columns: { win: null, mac: ['⌃', 'J'], linux: null } }), DEFAULT_OVERLAY_CONFIG);
    expect(view.columns[0]).toEqual({ platform: 'win', title: 'Windows', keys: null });
  });

  it('shows the app name only when enabled, and ×N only above 1', () => {
    expect(cardView(badge(), DEFAULT_OVERLAY_CONFIG)).not.toHaveProperty('app');
    expect(cardView(badge(), { ...DEFAULT_OVERLAY_CONFIG, showApp: true }).app).toBe('Adobe Photoshop');
    expect(cardView(badge(), DEFAULT_OVERLAY_CONFIG)).not.toHaveProperty('repeat');
    expect(cardView(badge({ repeat: 3 }), DEFAULT_OVERLAY_CONFIG).repeat).toBe(3);
  });

  it('marks unknown shortcuts', () => {
    const { action: _a, ...unknown } = badge();
    expect(cardView(unknown, DEFAULT_OVERLAY_CONFIG)).toMatchObject({ unknown: true });
  });
});

describe('cardView — one row when platforms match (D13)', () => {
  const bracket = badge({ combo: 'BracketRight', columns: { win: [']'], mac: [']'], linux: [']'] }, action: 'Increase Brush Size' });

  it('shows a single unlabelled row when Windows and macOS keys are identical', () => {
    expect(cardView(bracket, DEFAULT_OVERLAY_CONFIG).columns).toEqual([{ platform: 'all', keys: [']'] }]);
    expect(cardView(bracket, ALL).columns).toEqual([{ platform: 'all', keys: [']'] }]);
  });

  it('keeps labelled columns when any visible platform differs', () => {
    expect(cardView(badge(), DEFAULT_OVERLAY_CONFIG).columns.map((c) => c.platform)).toEqual(['win', 'mac']);
    expect(cardView(formatDoc, ALL).columns.map((c) => c.platform)).toEqual(['win', 'mac', 'linux']);
  });

  it('never merges a "no equivalent" column', () => {
    const view = cardView(badge({ columns: { win: null, mac: null, linux: null } }), DEFAULT_OVERLAY_CONFIG);
    expect(view.columns.map((c) => c.platform)).toEqual(['win', 'mac']);
  });

  it('renders a single row without platform labels', () => {
    const el = document.createElement('section');
    renderCard(document, cardView(bracket, DEFAULT_OVERLAY_CONFIG), el);
    expect(el.querySelectorAll('.col')).toHaveLength(1);
    expect(el.querySelector('.platform')).toBeNull();
    expect(el.querySelector('.divider')).toBeNull();
    expect(el.getAttribute('aria-label')).toBe(']: Increase Brush Size');
  });
});

describe('cardView — typing card (D22)', () => {
  const typing = badge({ combo: 'typing', columns: { win: ['Hi <b>'], mac: ['Hi <b>'], linux: ['Hi <b>'] }, typed: 'Hi <b>' });

  it('shows the typed text instead of keycaps', () => {
    const { action: _a, ...noAction } = typing;
    const view = cardView(noAction, DEFAULT_OVERLAY_CONFIG);
    expect(view).toMatchObject({ typed: 'Hi <b>', columns: [] });
    const el = document.createElement('section');
    renderCard(document, view, el);
    expect(el.querySelector('.typed')?.textContent).toBe('Hi <b>');
    expect(el.querySelector('b')).toBeNull();
    expect(el.querySelectorAll('kbd')).toHaveLength(0);
    expect(el.classList.contains('typing')).toBe(true);
    expect(el.getAttribute('aria-label')).toBe('Typed: Hi <b>');
  });
});

describe('renderCard', () => {
  it('renders keycaps, divider, action and repeat', () => {
    const el = document.createElement('section');
    renderCard(document, cardView(badge({ repeat: 2 }), DEFAULT_OVERLAY_CONFIG), el);
    expect([...el.querySelectorAll('.col-win kbd')].map((k) => k.textContent)).toEqual(['Ctrl', 'J']);
    expect([...el.querySelectorAll('.col-mac kbd')].map((k) => k.textContent)).toEqual(['⌘', 'J']);
    expect(el.querySelectorAll('.divider')).toHaveLength(1);
    expect(el.querySelector('.action')?.textContent).toBe('Duplicate Layer');
    expect(el.querySelector('.repeat')?.textContent).toBe('×2');
  });

  it('renders a dash for a platform with no equivalent', () => {
    const el = document.createElement('section');
    renderCard(document, cardView(badge({ columns: { win: null, mac: ['⌃', 'J'], linux: null } }), DEFAULT_OVERLAY_CONFIG), el);
    expect(el.querySelector('.col-win .none')?.textContent).toBe('–');
    expect(el.querySelectorAll('.col-win kbd')).toHaveLength(0);
  });

  it('treats labels as text, never markup', () => {
    const el = document.createElement('section');
    renderCard(document, cardView(badge({ action: '<img src=x onerror=alert(1)>' }), DEFAULT_OVERLAY_CONFIG), el);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('.action')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('gives each card an accessible label', () => {
    const el = document.createElement('section');
    renderCard(document, cardView(badge(), DEFAULT_OVERLAY_CONFIG), el);
    expect(el.getAttribute('aria-label')).toBe('Windows Ctrl+J, macOS ⌘+J: Duplicate Layer');
  });
});

describe('CardStack — hold, fade and stacking', () => {
  let root: HTMLElement;
  let stack: CardStack;
  const cards = () => [...root.querySelectorAll('.card')];
  const live = () => cards().filter((c) => !c.classList.contains('leaving'));
  const actions = () => live().map((c) => c.querySelector('.action')?.textContent);

  beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement('main');
    stack = new CardStack(document, root, DEFAULT_OVERLAY_CONFIG, { frame: (fn) => setTimeout(fn, 0) });
  });
  afterEach(() => vi.useRealTimers());

  it('enters, holds for 2 s, fades for 300 ms, then is removed', () => {
    stack.show(badge());
    expect(cards()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(cards()[0]?.classList.contains('in')).toBe(true);
    vi.advanceTimersByTime(1_998);
    expect(live()).toHaveLength(1);
    vi.advanceTimersByTime(2);
    expect(cards()[0]?.classList.contains('leaving')).toBe(true);
    vi.advanceTimersByTime(298); // fade started at 2000 ms, ends at 2300 ms
    expect(cards()).toHaveLength(1);
    vi.advanceTimersByTime(2);
    expect(cards()).toHaveLength(0);
  });

  it('an update refreshes the timer and the ×N label in place', () => {
    stack.show(badge());
    vi.advanceTimersByTime(1_500);
    stack.show(badge({ repeat: 2 }));
    vi.advanceTimersByTime(1_900);
    expect(live()).toHaveLength(1);
    expect(root.querySelector('.repeat')?.textContent).toBe('×2');
    vi.advanceTimersByTime(200);
    expect(live()).toHaveLength(0);
  });

  it('a held card stays until released, then holds for 2 s', () => {
    stack.show(badge({ id: 'h', combo: 'Space', held: true, action: 'Hand Tool (hold)' }));
    vi.advanceTimersByTime(10_000);
    expect(live()).toHaveLength(1);
    expect(live()[0]?.classList.contains('held')).toBe(true);
    stack.show(badge({ id: 'h', combo: 'Space', held: false, action: 'Hand Tool (hold)' }));
    expect(live()[0]?.classList.contains('held')).toBe(false);
    vi.advanceTimersByTime(1_999);
    expect(live()).toHaveLength(1);
    vi.advanceTimersByTime(2);
    expect(live()).toHaveLength(0);
  });

  it('stacks newest at the bottom and keeps at most three', () => {
    for (const [i, action] of ['One', 'Two', 'Three', 'Four'].entries()) {
      stack.show(badge({ id: `b${i}`, action }));
      vi.advanceTimersByTime(10);
    }
    expect(actions()).toEqual(['Two', 'Three', 'Four']);
    expect(cards()[0]?.classList.contains('leaving')).toBe(true); // "One" fades out
    vi.advanceTimersByTime(301);
    expect(cards()).toHaveLength(3);
  });

  it('applies config changes: timings, card limit and CSS variables', () => {
    stack.setConfig({ ...DEFAULT_OVERLAY_CONFIG, holdMs: 500, maxCards: 1 });
    expect(root.style.getPropertyValue('--fade-ms')).toBe('300ms');
    stack.show(badge({ id: 'a' }));
    stack.show(badge({ id: 'b', action: 'Second' }));
    expect(actions()).toEqual(['Second']);
    vi.advanceTimersByTime(501);
    expect(live()).toHaveLength(0);
  });

  it('a waiting card stays without a timer, grows in place and leaves when dismissed (D26)', () => {
    const wait = (keys: string[]): BadgeModel => ({ id: 'p1', combo: 'pending', columns: { win: [...keys, '…'], mac: null, linux: null }, repeat: 1, held: true, pending: true, time: 0 });
    stack.show(wait(['Ctrl']));
    vi.advanceTimersByTime(10_000);
    expect(live()).toHaveLength(1);
    const el = live()[0];
    expect(el?.classList.contains('pending')).toBe(true);
    expect(el?.classList.contains('unknown')).toBe(false);
    expect(el?.querySelector('.wait')?.textContent).toBe('…');
    stack.show(wait(['Ctrl', 'Alt']));
    expect(live()).toHaveLength(1);
    expect([...root.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual(['Ctrl', 'Alt']);
    stack.show({ ...wait(['Ctrl', 'Alt']), dismiss: true });
    expect(live()).toHaveLength(0);
  });

  it('the waiting card does not count towards the card limit', () => {
    stack.show(badge({ id: 'p1', pending: true, held: true }));
    for (const id of ['a', 'b', 'c']) stack.show(badge({ id, action: id }));
    expect(live()).toHaveLength(4);
    expect(live()[0]?.classList.contains('pending')).toBe(true);
  });

  it('a dismissed shortcut card leaves at once (a click that became a double-click)', () => {
    stack.show(badge({ id: 'c' }));
    stack.show(badge({ id: 'c', dismiss: true }));
    expect(live()).toHaveLength(0);
  });

  it('re-renders visible cards when the columns change', () => {
    stack.show(formatDoc);
    expect(root.querySelectorAll('.col')).toHaveLength(2);
    stack.setConfig(ALL);
    expect(root.querySelectorAll('.col')).toHaveLength(3);
    expect([...root.querySelectorAll('.col-linux kbd')].map((k) => k.textContent)).toEqual(['Ctrl', 'Shift', 'I']);
  });
});
