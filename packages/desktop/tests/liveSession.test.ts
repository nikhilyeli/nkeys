import { loadBundledPacks, PackStore } from '@nkeys/catalog';
import { KEYCODES, type BadgeModel, type KeyName } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import { LiveSession } from '../src/main/liveSession.ts';

function setup(packId: string | null = 'adobe.photoshop') {
  const store = new PackStore();
  store.setLayer('bundled', loadBundledPacks().packs);
  const sent: BadgeModel[] = [];
  let clock = 0;
  const session = new LiveSession({ platform: 'win', store, packId, send: (b) => sent.push(b), now: () => clock });
  const key = (type: 'down' | 'up', name: KeyName, at: number) => {
    clock = at;
    session.key(type, KEYCODES[name]);
  };
  return { session, sent, key, tick: (at: number) => (clock = at) };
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
