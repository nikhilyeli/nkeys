import { Engine, KEYCODES, type KeyName, type RawKeyEvent } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import type { LayerName, Pack, PackBinding } from '../src/schema.ts';
import { PackStore } from '../src/store.ts';

const photoshop = (kind: LayerName, bindings: PackBinding[], extra: Partial<Pack> = {}): Pack => ({
  schema: 1,
  app: {
    id: 'adobe.photoshop',
    name: 'Adobe Photoshop',
    match: { win: { exe: ['Photoshop.exe'] }, mac: { bundleId: ['com.adobe.Photoshop'] } },
  },
  bindings,
  source: { kind },
  ...extra,
});

const vscode: Pack = {
  schema: 1,
  app: { id: 'microsoft.vscode', name: 'Visual Studio Code', match: { win: { exe: ['Code.exe'] }, linux: { wmClass: ['code'] } } },
  singleKeys: [],
  bindings: [{ action: 'Quick Open', keys: 'Mod+P' }],
  source: { kind: 'bundled' },
};

describe('PackStore', () => {
  it('applies layer precedence regardless of the order layers are loaded', () => {
    const store = new PackStore();
    store.setLayer('user', [photoshop('user', [{ id: 'dup', action: 'User Dup', keys: 'Mod+J' }])]);
    store.setLayer('bundled', [photoshop('bundled', [{ id: 'dup', action: 'Bundled Dup', keys: 'Mod+J' }])]);
    store.setLayer('catalog', [photoshop('catalog', [{ id: 'dup', action: 'Catalog Dup', keys: 'Mod+J' }])]);
    expect(store.get('adobe.photoshop')?.bindings[0]?.action).toBe('User Dup');
  });

  it('replacing a layer (catalog update) replaces only that layer', () => {
    const store = new PackStore();
    store.setLayer('bundled', [photoshop('bundled', [{ id: 'dup', action: 'Bundled', keys: 'Mod+J' }])]);
    store.setLayer('catalog', [photoshop('catalog', [{ id: 'dup', action: 'Catalog v1', keys: 'Mod+J' }])]);
    store.setLayer('catalog', [photoshop('catalog', [{ id: 'dup', action: 'Catalog v2', keys: 'Mod+J' }])]);
    expect(store.get('adobe.photoshop')?.bindings[0]?.action).toBe('Catalog v2');
    store.setLayer('catalog', []);
    expect(store.get('adobe.photoshop')?.bindings[0]?.action).toBe('Bundled');
  });

  it('lists apps from every layer', () => {
    const store = new PackStore();
    store.setLayer('bundled', [photoshop('bundled', [])]);
    store.setLayer('user', [vscode]);
    expect(store.appIds()).toEqual(['adobe.photoshop', 'microsoft.vscode']);
    expect(store.get('nope')).toBeUndefined();
  });

  describe('match', () => {
    const store = new PackStore();
    store.setLayer('bundled', [photoshop('bundled', []), vscode]);

    it('matches Windows exe names case-insensitively, with or without a path', () => {
      expect(store.match({ platform: 'win', exe: 'photoshop.EXE' })).toBe('adobe.photoshop');
      expect(store.match({ platform: 'win', exe: 'C:\\Program Files\\Adobe\\Photoshop.exe' })).toBe('adobe.photoshop');
      expect(store.match({ platform: 'win', exe: 'Code.exe' })).toBe('microsoft.vscode');
    });

    it('matches macOS bundle ids and Linux WM_CLASS', () => {
      expect(store.match({ platform: 'mac', bundleId: 'com.adobe.photoshop' })).toBe('adobe.photoshop');
      expect(store.match({ platform: 'linux', wmClass: 'Code' })).toBe('microsoft.vscode');
    });

    it('only uses the matcher for the current platform', () => {
      expect(store.match({ platform: 'mac', exe: 'Photoshop.exe' })).toBeUndefined();
      expect(store.match({ platform: 'win', exe: 'notepad.exe' })).toBeUndefined();
    });
  });

  it('active() gives the core engine a working pack (end to end)', () => {
    const store = new PackStore();
    store.setLayer('bundled', [
      photoshop('bundled', [{ id: 'dup', action: 'Duplicate Layer', keys: 'Mod+J' }], { singleKeys: ['Space'] }),
    ]);
    store.setLayer('user', [photoshop('user', [{ id: 'dup', action: 'Duplicate Layer (mine)', keys: 'Mod+J' }])]);

    const active = store.active('adobe.photoshop');
    expect(active?.app).toBe('Adobe Photoshop');
    expect(active?.singleKeys).toEqual(['Space']);

    const engine = new Engine({ platform: 'mac' });
    engine.setPack(active ?? null);
    const ev = (type: 'down' | 'up', key: KeyName, time: number): RawKeyEvent => ({ type, keycode: KEYCODES[key], time });
    const [badge] = [ev('down', 'Meta', 0), ev('down', 'J', 1), ev('up', 'J', 2), ev('up', 'Meta', 3)]
      .flatMap((e) => engine.handle(e))
      .filter((b) => !b.pending && !b.dismiss);
    expect(badge).toMatchObject({ action: 'Duplicate Layer (mine)', columns: { win: ['Ctrl', 'J'], mac: ['⌘', 'J'] } });
  });

  it('active() is cached until a layer changes', () => {
    const store = new PackStore();
    store.setLayer('bundled', [photoshop('bundled', [])]);
    const a = store.active('adobe.photoshop');
    expect(store.active('adobe.photoshop')).toBe(a);
    store.setLayer('user', []);
    expect(store.active('adobe.photoshop')).not.toBe(a);
  });

  it('lists one app’s packs in precedence order, to show where a shortcut comes from', () => {
    const store = new PackStore();
    store.setLayer('user', [photoshop('user', [])]);
    store.setLayer('bundled', [photoshop('bundled', [])]);
    store.setLayer('imported', [photoshop('imported', [])]);
    expect(store.packsFor('adobe.photoshop').map((p) => p.source.kind)).toEqual(['bundled', 'imported', 'user']);
    expect(store.packsFor('nope')).toEqual([]);
  });

  it('reports lookup issues for the merged pack', () => {
    const store = new PackStore();
    store.setLayer('bundled', [
      photoshop('bundled', [
        { action: 'A', keys: 'Mod+J' },
        { action: 'B', keys: { win: 'Ctrl+J' } },
      ]),
    ]);
    expect(store.lookupIssues('adobe.photoshop')).toHaveLength(1);
  });
});
