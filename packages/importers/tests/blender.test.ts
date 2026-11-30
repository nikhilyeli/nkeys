import { loadBundledPacks, mergePacks, parsePack } from '@nkeys/catalog';
import { ShortcutLookup, parseCombo } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import { importBlenderKeymap, parsePythonLiteral } from '../src/blender.ts';
import keymapFile from './fixtures/blender/keymap.py?raw';

const ids = (r: ReturnType<typeof importBlenderKeymap>) => (r.pack.bindings as unknown as { id: string }[]).map((b) => b.id);
const byId = (r: ReturnType<typeof importBlenderKeymap>, id: string) =>
  (r.pack.bindings as unknown as { id: string; keys: Record<string, string> }[]).find((b) => b.id === id);

describe('parsePythonLiteral', () => {
  it('parses tuples, lists, dicts, strings, booleans, None and numbers', () => {
    expect(parsePythonLiteral(`[("a", {'k': True, "n": -1.5}, None), (1,), []]`)).toEqual([
      ['a', { k: true, n: -1.5 }, null],
      [1],
      [],
    ]);
    expect(parsePythonLiteral(String.raw`'it\'s'`)).toBe("it's");
  });

  it('refuses anything that is not a literal (no code is ever run)', () => {
    expect(() => parsePythonLiteral('__import__("os").system("x")')).toThrow();
    expect(() => parsePythonLiteral('[1, os.name]')).toThrow();
  });
});

describe('importBlenderKeymap', () => {
  const win = importBlenderKeymap(keymapFile, 'win');

  it('produces an imported Blender pack from keyboard PRESS/CLICK items only', () => {
    expect(win.pack.app).toEqual({ id: 'blender.blender', name: 'Blender' });
    expect(ids(win)).toEqual([
      'wm.save_mainfile',
      'wm.open_mainfile',
      'wm.search_menu',
      'ed.undo',
      'ed.redo',
      'screen.screen_full_area',
      'screen.animation_play',
      'screen.frame_jump',
      'transform.translate',
      'transform.rotate',
      'transform.resize',
      'object.duplicate_move',
      'object.delete',
      'object.mode_set',
      'mesh.loopcut_slide',
      'mesh.select_all',
    ]);
  });

  it('maps Blender key types and modifiers to platform notation', () => {
    expect(byId(win, 'transform.translate')?.keys).toEqual({ win: 'G' });
    expect(byId(win, 'object.duplicate_move')?.keys).toEqual({ win: 'Shift+D' });
    expect(byId(win, 'mesh.loopcut_slide')?.keys).toEqual({ win: 'Ctrl+R' });
    expect(byId(win, 'screen.animation_play')?.keys).toEqual({ win: 'Space' });
    expect(byId(win, 'screen.frame_jump')?.keys).toEqual({ win: 'Shift+ArrowUp' });
    expect(byId(win, 'object.mode_set')?.keys).toEqual({ win: 'Tab' });
    expect(byId(win, 'ed.undo')?.keys).toEqual({ win: 'Win+Z' });
    expect(byId(win, 'mesh.select_all')?.keys).toEqual({ win: 'Alt+A' });
  });

  it('writes oskey as Cmd and ctrl as Control on macOS', () => {
    const mac = importBlenderKeymap(keymapFile, 'mac');
    expect(byId(mac, 'ed.undo')?.keys).toEqual({ mac: 'Cmd+Z' });
    expect(byId(mac, 'mesh.loopcut_slide')?.keys).toEqual({ mac: 'Ctrl+R' });
  });

  it('keeps the first occurrence of an operator and skips other editors by default', () => {
    expect(ids(win).filter((id) => id === 'transform.translate')).toHaveLength(1);
    expect(ids(win)).not.toContain('graph.delete');
    expect(ids(win)).not.toContain('view3d.select');
  });

  it('can be limited to known operator ids', () => {
    const limited = importBlenderKeymap(keymapFile, 'win', { knownIds: new Set(['transform.translate', 'ed.undo']) });
    expect(ids(limited)).toEqual(['ed.undo', 'transform.translate']);
  });

  it('reports a file without keymap data', () => {
    const bad = importBlenderKeymap('print("hello")', 'win');
    expect(bad.pack.bindings).toEqual([]);
    expect(bad.issues[0]?.message).toMatch(/keyconfig_data/);
  });

  it('validates as a pack and keeps bundled names when merged', () => {
    const parsed = parsePack(win.pack, 'imported');
    expect(parsed.issues).toEqual([]);
    const bundled = loadBundledPacks().packs.find((p) => p.app.id === 'blender.blender');
    if (!bundled || !parsed.pack) throw new Error('missing pack');
    const lookup = new ShortcutLookup(mergePacks([bundled, parsed.pack]).bindings);
    expect(lookup.find(parseCombo('G', 'neutral'), 'win')?.binding.action).toBe('Move');
    expect(lookup.find(parseCombo('Super+Z', 'neutral'), 'win')?.binding.action).toBe('Undo');
  });
});
