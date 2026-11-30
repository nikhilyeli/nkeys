import { describe, expect, it } from 'vitest';
import { Engine, type ActivePack, type BadgeModel } from '../src/engine.ts';
import type { RawKeyEvent, RawMouseEvent } from '../src/types.ts';
import { ShortcutLookup } from '../src/resolve.ts';
import { chord, down, up } from './helpers.ts';

const photoshop: ActivePack = {
  app: 'Adobe Photoshop',
  singleKeys: ['Space', 'Tab', 'F', 'BracketLeft', 'BracketRight'],
  lookup: new ShortcutLookup([
    { id: 'layer.duplicate', action: 'Duplicate Layer', keys: 'Mod+J' },
    { id: 'edit.freeTransform', action: 'Free Transform', keys: 'Mod+T' },
    { id: 'brush.size.up', action: 'Increase Brush Size', keys: 'BracketRight' },
    { id: 'view.hand', action: 'Hand Tool (hold)', keys: 'Space', hold: true },
  ]),
};

/** Shortcut cards only: waiting cards and dismissals are tested on their own (D26). */
function run(engine: Engine, events: RawKeyEvent[]): BadgeModel[] {
  return events.flatMap((e) => engine.handle(e)).filter((b) => !b.pending && !b.dismiss);
}

describe('Engine', () => {
  it('shows Ctrl+J as Duplicate Layer with Windows, macOS and Linux keycaps', () => {
    const e = new Engine({ platform: 'win' });
    e.setPack(photoshop);
    const [badge, ...rest] = run(e, chord(['Ctrl', 'J'], 0));
    expect(rest).toEqual([]);
    expect(badge).toMatchObject({
      combo: 'Mod+J',
      columns: { win: ['Ctrl', 'J'], mac: ['⌘', 'J'], linux: ['Ctrl', 'J'] },
      action: 'Duplicate Layer',
      app: 'Adobe Photoshop',
      repeat: 1,
      held: false,
    });
  });

  it('shows Cmd+T captured on macOS with the same action', () => {
    const e = new Engine({ platform: 'mac' });
    e.setPack(photoshop);
    expect(run(e, chord(['Meta', 'T'], 0))[0]).toMatchObject({ combo: 'Mod+T', action: 'Free Transform' });
  });

  it('unknown combos show keycaps without an action name', () => {
    const e = new Engine({ platform: 'win' });
    e.setPack(photoshop);
    const [badge] = run(e, chord(['Ctrl', 'Q'], 0));
    expect(badge).toBeDefined();
    expect(badge).not.toHaveProperty('action');
  });

  it('modifier alone or an ordinary key shows nothing', () => {
    const e = new Engine({ platform: 'win' });
    expect(run(e, [down('Ctrl', 0), up('Ctrl', 1), down('J', 2), up('J', 3)])).toEqual([]);
  });

  it('same combo again while visible → same card, ×N, timer refreshed', () => {
    const e = new Engine({ platform: 'win' });
    const [first] = run(e, chord(['Ctrl', 'J'], 0));
    const [second] = run(e, chord(['Ctrl', 'J'], 1_500));
    expect(second?.id).toBe(first?.id);
    expect(second?.repeat).toBe(2);
    // 1.9 s after the *second* press it is still the same card
    const [third] = run(e, chord(['Ctrl', 'J'], 3_400));
    expect(third).toMatchObject({ id: first?.id, repeat: 3 });
  });

  it('same combo after the 2 s hold → new card', () => {
    const e = new Engine({ platform: 'win' });
    const [first] = run(e, chord(['Ctrl', 'J'], 0));
    const [later] = run(e, chord(['Ctrl', 'J'], 2_100));
    expect(later?.id).not.toBe(first?.id);
    expect(later?.repeat).toBe(1);
  });

  it('auto-repeat of ] counts up on one card', () => {
    const e = new Engine({ platform: 'win' });
    e.setPack(photoshop);
    const out = run(e, [down('BracketRight', 0), down('BracketRight', 500), down('BracketRight', 530), up('BracketRight', 560)]);
    expect(out.map((b) => b.repeat)).toEqual([1, 2, 3]);
    expect(new Set(out.map((b) => b.id)).size).toBe(1);
    expect(out[0]?.action).toBe('Increase Brush Size');
  });

  it('auto-repeat of Ctrl+J shows once', () => {
    const e = new Engine({ platform: 'win' });
    const out = run(e, [down('Ctrl', 0), down('J', 1), down('J', 500), down('J', 530), up('J', 560), up('Ctrl', 561)]);
    expect(out).toHaveLength(1);
  });

  it('Space held → visible until release, then the 2 s timer starts', () => {
    const e = new Engine({ platform: 'win' });
    e.setPack(photoshop);
    const [pressed] = e.handle(down('Space', 0));
    expect(pressed).toMatchObject({ held: true, action: 'Hand Tool (hold)' });
    // OS auto-repeat while held changes nothing
    expect(e.handle(down('Space', 600))).toEqual([]);
    const [released] = e.handle(up('Space', 5_000));
    expect(released).toMatchObject({ id: pressed?.id, held: false, time: 5_000 });
    // pressing again 1.5 s after release (6.5 s after the first press) is the same card
    const [again] = e.handle(down('Space', 6_500));
    expect(again).toMatchObject({ id: pressed?.id, repeat: 2, held: true });
  });

  it('Space holds by default when no pack is active', () => {
    const e = new Engine({ platform: 'mac' });
    expect(e.handle(down('Space', 0))[0]).toMatchObject({ held: true });
  });

  it('pack without a hold binding for a key does not hold it', () => {
    const e = new Engine({ platform: 'win' });
    e.setPack({ singleKeys: ['Space'], lookup: new ShortcutLookup([{ action: 'Play', keys: 'Space' }]) });
    expect(e.handle(down('Space', 0))[0]).toMatchObject({ held: false, action: 'Play' });
  });

  it('per-pack single keys replace the defaults', () => {
    const e = new Engine({ platform: 'win' });
    e.setPack({ singleKeys: ['B'], lookup: new ShortcutLookup([]) });
    expect(run(e, chord(['F'], 0))).toEqual([]);
    expect(run(e, chord(['B'], 5_000))).toHaveLength(1);
  });

  it('keeps at most three cards and evicts the oldest', () => {
    const e = new Engine({ platform: 'win', maxBadges: 3 });
    const ids = ['A', 'S', 'D', 'G'].map((k, i) => run(e, chord(['Ctrl', k as 'A'], i * 10))[0]?.id);
    // Ctrl+A was evicted, so pressing it again makes a new card rather than ×2
    const [again] = run(e, chord(['Ctrl', 'A'], 100));
    expect(again?.id).not.toBe(ids[0]);
    expect(again?.repeat).toBe(1);
    // Ctrl+G is still visible
    expect(run(e, chord(['Ctrl', 'G'], 110))[0]).toMatchObject({ id: ids[3], repeat: 2 });
  });

  it('reset (lock/suspend) releases held cards and clears stuck modifiers', () => {
    const e = new Engine({ platform: 'win' });
    const [held] = e.handle(down('Space', 0));
    e.handle(down('Ctrl', 10)); // keyup for Ctrl and Space will be missed
    const released = e.reset(1_000);
    expect(released).toEqual([
      expect.objectContaining({ pending: true, dismiss: true }), // the waiting card for the stuck Ctrl goes too
      expect.objectContaining({ id: held?.id, held: false, time: 1_000 }),
    ]);
    // Ctrl is no longer considered held: a plain J is ignored, Ctrl+J would show
    expect(run(e, chord(['J'], 1_100))).toEqual([]);
  });

  it('AltGr typing on Windows shows nothing, not even a waiting card', () => {
    const e = new Engine({ platform: 'win' });
    expect([down('Ctrl', 0), down('AltRight', 0)].flatMap((ev) => e.handle(ev)).filter((b) => !b.dismiss)).toEqual([expect.objectContaining({ pending: true })]);
    expect(e.handle(down('Q', 1))).toEqual([]);
    e.reset(2);
    expect(run(e, [down('Ctrl', 0), down('AltRight', 0), down('Q', 1), up('Q', 2), up('AltRight', 3), up('Ctrl', 3)])).toEqual([]);
  });
});

describe('Engine — all-keys display mode (D22)', () => {
  const type = (e: Engine, text: string, start: number): BadgeModel[] => {
    const out: BadgeModel[] = [];
    let t = start;
    for (const ch of text) {
      const upper = ch !== ch.toLowerCase();
      const key = (ch === ' ' ? 'Space' : ch.toUpperCase()) as 'A';
      if (upper) out.push(...e.handle(down('Shift', t++)));
      out.push(...e.handle(down(key, t++)), ...e.handle(up(key, t++)));
      if (upper) out.push(...e.handle(up('Shift', t++)));
      t += 60;
    }
    return out;
  };

  it('is off by default: typing shows nothing', () => {
    const e = new Engine({ platform: 'win' });
    expect(type(e, 'hello', 0)).toEqual([]);
  });

  it('collects typing into one typing card with the text', () => {
    const e = new Engine({ platform: 'win', displayMode: 'all' });
    const out = type(e, 'Hi there', 0);
    const last = out.at(-1);
    expect(last).toMatchObject({ combo: 'typing', typed: 'Hi there' });
    expect(new Set(out.map((b) => b.id)).size).toBe(1);
    expect(last?.columns).toEqual({ win: ['Hi there'], mac: ['Hi there'], linux: ['Hi there'] });
  });

  it('keeps shortcuts as labelled cards while typing', () => {
    const e = new Engine({ platform: 'win', displayMode: 'all' });
    e.setPack(photoshop);
    type(e, 'ab', 0);
    const [shortcut] = run(e, chord(['Ctrl', 'J'], 500));
    expect(shortcut).toMatchObject({ action: 'Duplicate Layer' });
    expect(shortcut).not.toHaveProperty('typed');
  });

  it('shows other plain keys (Enter, F5, Backspace) as keycap cards', () => {
    const e = new Engine({ platform: 'win', displayMode: 'all' });
    expect(run(e, chord(['Enter'], 0))[0]).toMatchObject({ combo: 'Enter', columns: { win: ['Enter'], mac: ['↩'] } });
    expect(run(e, chord(['F5'], 5_000))[0]).toMatchObject({ combo: 'F5' });
  });

  it('starts a new typing card after the hold expires, keeping only recent text', () => {
    const e = new Engine({ platform: 'win', displayMode: 'all' });
    const first = type(e, 'abc', 0).at(-1);
    const second = type(e, 'xyz', 5_000).at(-1);
    expect(second?.id).not.toBe(first?.id);
    expect(second?.typed).toBe('xyz');
    const long = type(e, 'the quick brown fox jumps over it', 10_000).at(-1);
    expect(long?.typed).toBe('the quick brown fox jumps over it'.slice(-30));
    expect((long?.typed ?? '').length).toBeLessThanOrEqual(30);
  });

  it('can be switched at runtime', () => {
    const e = new Engine({ platform: 'win' });
    e.setDisplayMode('all');
    expect(type(e, 'ok', 0).at(-1)?.typed).toBe('ok');
    e.setDisplayMode('shortcuts');
    expect(type(e, 'no', 5_000)).toEqual([]);
  });
});

describe('Engine — modifier + mouse (phase 9b)', () => {
  const m = (e: Engine, ev: RawMouseEvent) => e.handleMouse(ev).filter((b) => !b.pending && !b.dismiss);
  const click = (e: Engine, t: number, button: 1 | 2 | 3 = 1) => [
    ...m(e, { type: 'down', button, x: 100, y: 100, time: t }),
    ...m(e, { type: 'up', button, x: 101, y: 100, time: t + 50 }),
  ];
  const withPack = () => {
    const e = new Engine({ platform: 'win' });
    e.setPack({
      lookup: new ShortcutLookup([
        { action: 'Zoom', keys: 'Alt+Scroll' },
        { action: 'Load Selection from Layer', keys: 'Mod+Click' },
        { action: 'Brush Size and Hardness', keys: { win: 'Alt+RightDrag', mac: 'Ctrl+Option+Drag' } },
      ]),
    });
    return e;
  };

  it('plain clicks, drags and scrolling never show', () => {
    const e = new Engine({ platform: 'win' });
    expect(click(e, 0)).toEqual([]);
    expect(m(e, { type: 'wheel', time: 10, rotation: 1 })).toEqual([]);
  });

  it('modifier + click shows a card, labelled from the pack', () => {
    const e = withPack();
    e.handle(down('Ctrl', 0));
    const [card] = click(e, 10);
    expect(card).toMatchObject({ combo: 'Mod+Click', action: 'Load Selection from Layer', columns: { win: ['Ctrl', 'Click'], mac: ['⌘', 'Click'] } });
  });

  it('right and middle clicks are named', () => {
    const e = new Engine({ platform: 'win' });
    e.handle(down('Shift', 0));
    expect(click(e, 10, 2)[0]).toMatchObject({ combo: 'Shift+RightClick' });
    expect(click(e, 3_000, 3)[0]).toMatchObject({ combo: 'Shift+MiddleClick' });
  });

  it('modifier + drag stays held while dragging, then starts its timer on release', () => {
    const e = new Engine({ platform: 'win' });
    e.handle(down('Alt', 0));
    expect(m(e, { type: 'down', button: 1, x: 100, y: 100, time: 10 })).toEqual([]);
    expect(m(e, { type: 'move', x: 103, y: 101, time: 20 })).toEqual([]); // a small wobble is still a click
    const [drag] = m(e, { type: 'move', x: 140, y: 100, time: 30 });
    expect(drag).toMatchObject({ combo: 'Alt+Drag', held: true });
    expect(m(e, { type: 'move', x: 200, y: 100, time: 40 })).toEqual([]);
    const [released] = m(e, { type: 'up', button: 1, x: 200, y: 100, time: 900 });
    expect(released).toMatchObject({ id: drag?.id, held: false, time: 900 });
  });

  it('per-platform mouse bindings: Alt + right-drag on Windows', () => {
    const e = withPack();
    e.handle(down('Alt', 0));
    m(e, { type: 'down', button: 2, x: 0, y: 0, time: 10 });
    expect(m(e, { type: 'move', x: 50, y: 0, time: 20 })[0]).toMatchObject({ combo: 'Alt+RightDrag', action: 'Brush Size and Hardness' });
  });

  it('Ctrl + Option + drag on macOS uses the macOS binding', () => {
    const e = new Engine({ platform: 'mac' });
    e.setPack({ lookup: new ShortcutLookup([{ action: 'Brush Size and Hardness', keys: { win: 'Alt+RightDrag', mac: 'Ctrl+Option+Drag' } }]) });
    e.handle(down('Ctrl', 0));
    e.handle(down('Alt', 1));
    m(e, { type: 'down', button: 1, x: 0, y: 0, time: 10 });
    expect(m(e, { type: 'move', x: 0, y: 40, time: 20 })[0]).toMatchObject({ combo: 'MacCtrl+Alt+Drag', action: 'Brush Size and Hardness' });
  });

  it('modifier + scroll keeps one card without a count (D26)', () => {
    const e = withPack();
    e.handle(down('Alt', 0));
    const out = [10, 40, 70].flatMap((t) => m(e, { type: 'wheel', time: t, rotation: -1 }));
    expect(out.map((b) => [b.combo, b.repeat, b.action])).toEqual([
      ['Alt+Scroll', 1, 'Zoom'],
      ['Alt+Scroll', 1, 'Zoom'],
      ['Alt+Scroll', 1, 'Zoom'],
    ]);
  });

  it('a mouse press without a modifier is forgotten, even if a modifier is pressed mid-drag', () => {
    const e = new Engine({ platform: 'win' });
    m(e, { type: 'down', button: 1, x: 0, y: 0, time: 0 });
    e.handle(down('Alt', 10));
    expect(m(e, { type: 'move', x: 80, y: 0, time: 20 })).toEqual([]);
    expect(m(e, { type: 'up', button: 1, x: 80, y: 0, time: 30 })).toEqual([]);
  });
});

describe('Engine — waiting card for held modifiers (D26)', () => {
  it('holding Ctrl + Alt shows one waiting card that grows with each modifier', () => {
    const e = new Engine({ platform: 'win' });
    const [first] = e.handle(down('Ctrl', 0));
    expect(first).toMatchObject({ pending: true, held: true, columns: { win: ['Ctrl', '…'], mac: ['⌘', '…'] } });
    const [second] = e.handle(down('Alt', 10));
    expect(second).toMatchObject({ id: first?.id, pending: true, columns: { win: ['Ctrl', 'Alt', '…'] } });
    expect(e.handle(down('Alt', 300))).toEqual([]); // OS auto-repeat of a held modifier changes nothing
  });

  it('the shortcut replaces the waiting card', () => {
    const e = new Engine({ platform: 'win' });
    const [waiting] = e.handle(down('Ctrl', 0));
    const out = e.handle(down('J', 20));
    expect(out).toEqual([
      expect.objectContaining({ id: waiting?.id, dismiss: true }),
      expect.objectContaining({ combo: 'Mod+J' }),
    ]);
    // still holding Ctrl after the shortcut: no new waiting card
    expect(e.handle(up('J', 40))).toEqual([]);
  });

  it('releasing the modifiers alone dismisses the waiting card', () => {
    const e = new Engine({ platform: 'win' });
    const [waiting] = e.handle(down('Alt', 0));
    expect(e.handle(up('Alt', 200))).toEqual([expect.objectContaining({ id: waiting?.id, dismiss: true })]);
  });

  it('Shift alone (typing) never shows a waiting card', () => {
    const e = new Engine({ platform: 'win' });
    expect(e.handle(down('Shift', 0))).toEqual([]);
    expect(e.handle(down('Ctrl', 10))[0]).toMatchObject({ pending: true, columns: { win: ['Ctrl', 'Shift', '…'] } });
  });

  it('a modifier + click also replaces the waiting card', () => {
    const e = new Engine({ platform: 'win' });
    const [waiting] = e.handle(down('Ctrl', 0));
    e.handleMouse({ type: 'down', button: 1, x: 0, y: 0, time: 10 });
    const out = e.handleMouse({ type: 'up', button: 1, x: 0, y: 0, time: 60 });
    expect(out).toEqual([expect.objectContaining({ id: waiting?.id, dismiss: true }), expect.objectContaining({ combo: 'Mod+Click' })]);
  });
});

describe('Engine — mouse counts and double-click (D26)', () => {
  it('drag and scroll cards never count from movement', () => {
    const e = new Engine({ platform: 'win' });
    e.handle(down('Alt', 0));
    const scrolls = [10, 40, 70].flatMap((t) => e.handleMouse({ type: 'wheel', time: t, rotation: -1 })).filter((b) => !b.pending && !b.dismiss);
    expect(scrolls.map((b) => b.repeat)).toEqual([1, 1, 1]);
    expect(new Set(scrolls.map((b) => b.id)).size).toBe(1);
  });

  it('two clicks close together become a Double-click card in place of the single click', () => {
    const e = new Engine({ platform: 'win' });
    e.handle(down('Alt', 0));
    const click = (t: number) => [...e.handleMouse({ type: 'down', button: 1, x: 5, y: 5, time: t }), ...e.handleMouse({ type: 'up', button: 1, x: 5, y: 5, time: t + 40 })];
    const [, single] = click(10);
    expect(single).toMatchObject({ combo: 'Alt+Click' });
    const second = click(200);
    expect(second).toEqual([expect.objectContaining({ id: single?.id, dismiss: true }), expect.objectContaining({ combo: 'Alt+DoubleClick' })]);
    expect(second[1]?.columns.win).toEqual(['Alt', 'Double-click']);
  });
});

describe('Engine — Sticky Keys (D26)', () => {
  const sticky = () => new Engine({ platform: 'win', stickyKeys: true });
  const tap = (e: Engine, key: 'Shift' | 'Ctrl' | 'Alt', t: number) => [...e.handle(down(key, t)), ...e.handle(up(key, t + 20))];

  it('a tapped modifier waits, then combines with the next key and is used up', () => {
    const e = sticky();
    const waiting = tap(e, 'Ctrl', 0).at(-1);
    expect(waiting).toMatchObject({ pending: true, columns: { win: ['Ctrl', '…'] } });
    const out = run(e, chord(['J'], 100));
    expect(out.find((b) => !b.dismiss)).toMatchObject({ combo: 'Mod+J' });
    expect(run(e, chord(['K'], 200))).toEqual([]); // latch used up: plain K shows nothing
  });

  it('modifiers tapped one after another combine', () => {
    const e = sticky();
    tap(e, 'Ctrl', 0);
    tap(e, 'Shift', 40);
    const out = run(e, chord(['N'], 100));
    expect(out.find((b) => !b.dismiss)).toMatchObject({ combo: 'Mod+Shift+N' });
  });

  it('tapping twice locks until tapped again', () => {
    const e = sticky();
    tap(e, 'Alt', 0);
    tap(e, 'Alt', 40);
    expect(run(e, chord(['F4'], 100)).find((b) => !b.dismiss)).toMatchObject({ combo: 'Alt+F4' });
    expect(run(e, chord(['F5'], 3_000)).find((b) => !b.dismiss)).toMatchObject({ combo: 'Alt+F5' });
    tap(e, 'Alt', 5_000);
    expect(run(e, chord(['F6'], 6_000))).toEqual([]);
  });

  it('is off unless enabled: a tapped modifier is just released', () => {
    const e = new Engine({ platform: 'win' });
    tap(e, 'Ctrl', 0);
    expect(run(e, chord(['J'], 100))).toEqual([]);
  });

  it('can be switched at runtime', () => {
    const e = new Engine({ platform: 'win' });
    e.setStickyKeys(true);
    tap(e, 'Ctrl', 0);
    expect(run(e, chord(['J'], 100)).find((b) => !b.dismiss)).toMatchObject({ combo: 'Mod+J' });
  });
});
