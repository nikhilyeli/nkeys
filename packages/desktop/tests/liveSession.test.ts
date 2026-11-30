import { loadBundledPacks, PackStore } from '@nkeys/catalog';
import { KEYCODES, type BadgeModel, type KeyName, type PointerSignal } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import { LiveSession } from '../src/main/liveSession.ts';

function setup(packId: string | null = 'adobe.photoshop') {
  const store = new PackStore();
  store.setLayer('bundled', loadBundledPacks().packs);
  const sent: BadgeModel[] = [];
  const all: BadgeModel[] = [];
  let clock = 0;
  const session = new LiveSession({ platform: 'win', store, packId, send: (b) => {
      all.push(b);
      if (!b.pending && !b.dismiss) sent.push(b); // waiting cards (D26) are checked on their own
    }, now: () => clock });
  const key = (type: 'down' | 'up', name: KeyName, at: number) => {
    clock = at;
    session.key(type, KEYCODES[name]);
  };
  return { session, sent, all, key, tick: (at: number) => (clock = at) };
}

describe('LiveSession', () => {
  it('turns hook events into labelled badges using the pinned pack', () => {
    const { sent, key } = setup();
    key('down', 'Ctrl', 0);
    key('down', 'J', 10);
    key('up', 'J', 20);
    key('up', 'Ctrl', 30);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ combo: 'Mod+J', action: 'Duplicate Layer (New Layer via Copy)', app: 'Adobe Photoshop' });
  });

  it('shows keycaps without labels when no pack is pinned', () => {
    const { sent, key } = setup(null);
    key('down', 'Ctrl', 0);
    key('down', 'J', 10);
    expect(sent[0]).toMatchObject({ combo: 'Mod+J' });
    expect(sent[0]).not.toHaveProperty('action');
  });

  it('can switch packs', () => {
    const { session, sent, key } = setup(null);
    session.setPack('microsoft.vscode');
    key('down', 'Ctrl', 0);
    key('down', 'P', 10);
    expect(sent[0]?.action).toBe('Quick Open');
  });

  it('ignores ordinary typing', () => {
    const { sent, key } = setup();
    for (const [i, k] of (['H', 'E', 'L', 'L', 'O'] as const).entries()) {
      key('down', k, i * 80);
      key('up', k, i * 80 + 40);
    }
    expect(sent).toEqual([]);
  });

  it('reset (lock, suspend) releases held cards and clears stuck modifiers', () => {
    const { session, sent, key, tick } = setup();
    key('down', 'Space', 0);
    key('down', 'Ctrl', 100); // keyups lost while the screen locks
    tick(5_000);
    session.reset();
    expect(sent.at(-1)).toMatchObject({ combo: 'Space', held: false, time: 5_000 });
    key('down', 'J', 6_000);
    key('up', 'J', 6_050);
    expect(sent.filter((b) => b.combo === 'Mod+J')).toEqual([]);
  });

  it('reports whether any key event has arrived, without recording which', () => {
    const { session, key } = setup();
    expect(session.receivedAny).toBe(false);
    key('down', 'A', 0);
    expect(session.receivedAny).toBe(true);
  });
});

describe('LiveSession — pointer signals (D27)', () => {
  const pointerSetup = () => {
    const store = new PackStore();
    store.setLayer('bundled', loadBundledPacks().packs);
    const signals: PointerSignal[] = [];
    const session = new LiveSession({ platform: 'win', store, packId: null, send: () => {}, now: () => 0, pointer: (s) => signals.push(s) });
    return { session, signals };
  };

  it('plain clicks and scrolls reach the ring, though they make no cards', () => {
    const { session, signals } = pointerSetup();
    session.mouse({ type: 'down', button: 1, x: 0, y: 0 });
    session.mouse({ type: 'up', button: 1, x: 0, y: 0 });
    session.mouse({ type: 'wheel', rotation: 1 });
    expect(signals.map((s) => s.kind)).toEqual(['press', 'release', 'scroll']);
  });

  it('Ctrl + wheel is zoom (trackpad pinch on Windows)', () => {
    const { session, signals } = pointerSetup();
    session.key('down', KEYCODES.Ctrl);
    session.mouse({ type: 'wheel', rotation: -1 });
    expect(signals).toEqual([expect.objectContaining({ kind: 'zoom', direction: 'in' })]);
  });

  it('sends nothing while paused', () => {
    const { session, signals } = pointerSetup();
    session.setPaused(true);
    session.mouse({ type: 'down', button: 1, x: 0, y: 0 });
    expect(signals).toEqual([]);
  });
});

describe('LiveSession — pause (D2 hotkey, tray)', () => {
  const hotkey = (key: (type: 'down' | 'up', name: KeyName, at: number) => void, at: number) => {
    key('down', 'Ctrl', at);
    key('down', 'Alt', at + 1);
    key('down', 'Shift', at + 2);
    key('down', 'F12', at + 3);
    key('up', 'F12', at + 4);
    key('up', 'Shift', at + 5);
    key('up', 'Alt', at + 6);
    key('up', 'Ctrl', at + 7);
  };

  it('Ctrl+Alt+Shift+F12 pauses: a status card shows, shortcuts stop, the hotkey itself never shows', () => {
    const { session, sent, key } = setup();
    hotkey(key, 0);
    expect(session.paused).toBe(true);
    expect(sent).toEqual([expect.objectContaining({ id: 'nkeys-pause', action: expect.stringMatching(/paused/i) })]);
    key('down', 'Ctrl', 100);
    key('down', 'J', 110);
    key('up', 'J', 120);
    key('up', 'Ctrl', 130);
    expect(sent).toHaveLength(1);
  });

  it('pausing removes the waiting card the hotkey raised', () => {
    const { all, key } = setup();
    hotkey(key, 0);
    const waiting = all.filter((b) => b.pending);
    expect(waiting.length).toBeGreaterThan(0);
    for (const id of new Set(waiting.map((b) => b.id))) expect(all.some((b) => b.id === id && b.dismiss)).toBe(true);
  });

  it('pressing it again resumes, with no stuck modifiers', () => {
    const { session, sent, key } = setup();
    hotkey(key, 0);
    key('down', 'Ctrl', 100); // keyup lost while paused
    hotkey(key, 200);
    expect(session.paused).toBe(false);
    expect(sent.at(-1)).toMatchObject({ id: 'nkeys-pause', action: expect.stringMatching(/resumed/i) });
    key('down', 'J', 300);
    key('up', 'J', 310);
    expect(sent.filter((b) => b.combo === 'Mod+J')).toEqual([]);
    key('down', 'Ctrl', 400);
    key('down', 'J', 410);
    expect(sent.at(-1)).toMatchObject({ combo: 'Mod+J' });
  });

  it('can be paused from the tray and reports changes', () => {
    const changes: boolean[] = [];
    const { session, sent } = setup();
    session.onPauseChange((p) => changes.push(p));
    session.setPaused(true);
    session.setPaused(true);
    session.setPaused(false);
    expect(changes).toEqual([true, false]);
    expect(sent.map((b) => b.action)).toEqual([expect.stringMatching(/paused/i), expect.stringMatching(/resumed/i)]);
  });

  it('shows the hotkey on the status card for every platform', () => {
    const { session, sent } = setup();
    session.setPaused(true);
    expect(sent[0]?.columns).toEqual({
      win: ['Ctrl', 'Alt', 'Shift', 'F12'],
      mac: ['⌃', '⌥', '⇧', 'F12'],
      linux: ['Ctrl', 'Alt', 'Shift', 'F12'],
    });
  });
});

describe('LiveSession — mouse (phase 9b)', () => {
  it('Alt + scroll shows Zoom from the Photoshop pack; nothing while paused', () => {
    const { session, sent, key } = setup();
    key('down', 'Alt', 0);
    session.mouse({ type: 'wheel', rotation: -1 });
    expect(sent.at(-1)).toMatchObject({ combo: 'Alt+Scroll', action: 'Zoom' });
    session.setPaused(true);
    const before = sent.length;
    session.mouse({ type: 'wheel', rotation: -1 });
    expect(sent).toHaveLength(before);
  });
});
