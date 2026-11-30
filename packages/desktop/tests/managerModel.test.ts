import { loadBundledPacks, PackStore, type Pack } from '@nkeys/catalog';
import { describe, expect, it } from 'vitest';
import { buildManagerApps, searchApps } from '../src/main/managerModel.ts';
import { comboTextFromEvent } from '../src/shared/keyCapture.ts';

function storeWith(user: Pack[] = []) {
  const store = new PackStore();
  store.setLayer('bundled', loadBundledPacks().packs);
  store.setLayer('user', user);
  return store;
}

describe('buildManagerApps', () => {
  const apps = buildManagerApps(storeWith());
  const ps = apps.find((a) => a.id === 'adobe.photoshop');

  it('lists every app, sorted by name, with draft flags', () => {
    expect(apps.map((a) => a.name)).toEqual(['Adobe Illustrator', 'Adobe Photoshop', 'Blender', 'Figma', 'Visual Studio Code']);
    expect(ps?.draft).toBe(false);
    expect(apps.find((a) => a.id === 'figma.figma')?.draft).toBe(true);
  });

  it('gives each shortcut its keys as text and as keycap labels per platform', () => {
    const dup = ps?.bindings.find((b) => b.id === 'layer.duplicate');
    expect(dup).toMatchObject({
      action: 'Duplicate Layer (New Layer via Copy)',
      keys: { win: 'Ctrl+J', mac: 'Cmd+J', linux: 'Ctrl+J' },
      columns: { win: ['Ctrl', 'J'], mac: ['⌘', 'J'], linux: ['Ctrl', 'J'] },
      source: 'bundled',
      hold: false,
    });
    const terminal = apps.find((a) => a.id === 'microsoft.vscode')?.bindings.find((b) => b.id === 'workbench.action.terminal.toggleTerminal');
    expect(terminal?.keys).toEqual({ win: 'Ctrl+Backquote', mac: 'Ctrl+Backquote', linux: 'Ctrl+Backquote' });
    expect(terminal?.columns.mac).toEqual(['⌃', '`']);
  });

  it('marks where a shortcut comes from', () => {
    const user: Pack = {
      schema: 1,
      app: { id: 'adobe.photoshop', name: 'Adobe Photoshop' },
      bindings: [{ id: 'layer.duplicate', action: 'My Duplicate', keys: { win: 'Ctrl+Alt+J' } }],
      source: { kind: 'user' },
    };
    const edited = buildManagerApps(storeWith([user])).find((a) => a.id === 'adobe.photoshop');
    expect(edited?.bindings.find((b) => b.id === 'layer.duplicate')).toMatchObject({ source: 'user', keys: { win: 'Ctrl+Alt+J' } });
    expect(edited?.bindings.find((b) => b.id === 'edit.freeTransform')?.source).toBe('bundled');
  });
});

describe('searchApps', () => {
  const apps = buildManagerApps(storeWith());
  const found = (q: string) => searchApps(apps, q).flatMap((r) => r.bindings.map((b) => `${r.app.id}:${b.action}`));

  it('finds by action words, case-insensitively', () => {
    expect(found('free transform')).toEqual(['adobe.photoshop:Free Transform']);
    expect(found('UNDO')).toContain('blender.blender:Undo');
  });

  it('finds by keys, as written or as keycaps', () => {
    expect(found('ctrl+j')).toContain('adobe.photoshop:Duplicate Layer (New Layer via Copy)');
    expect(found('⌘j')).toContain('adobe.photoshop:Duplicate Layer (New Layer via Copy)');
  });

  it('narrows by app name and combines words', () => {
    expect(found('figma undo')).toEqual(['figma.figma:Undo']);
  });

  it('returns everything for an empty query, and nothing for a miss', () => {
    expect(searchApps(apps, '  ').length).toBe(apps.length);
    expect(searchApps(apps, 'zzzz-no-such-thing')).toEqual([]);
  });
});

describe('comboTextFromEvent (recording keys in the manager)', () => {
  const ev = (code: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  });

  it('writes the pressed combo in the target platform notation', () => {
    expect(comboTextFromEvent(ev('KeyJ', { ctrlKey: true }), 'win')).toBe('Ctrl+J');
    expect(comboTextFromEvent(ev('KeyJ', { metaKey: true }), 'mac')).toBe('Cmd+J');
    expect(comboTextFromEvent(ev('KeyJ', { ctrlKey: true }), 'mac')).toBe('Ctrl+J');
    expect(comboTextFromEvent(ev('KeyS', { metaKey: true, shiftKey: true }), 'win')).toBe('Win+Shift+S');
    expect(comboTextFromEvent(ev('Digit1', { altKey: true }), 'linux')).toBe('Alt+1');
    expect(comboTextFromEvent(ev('BracketRight', { shiftKey: true }), 'win')).toBe('Shift+BracketRight');
    expect(comboTextFromEvent(ev('F5'), 'mac')).toBe('F5');
    expect(comboTextFromEvent(ev('NumpadAdd', { ctrlKey: true }), 'win')).toBe('Ctrl+NumpadAdd');
  });

  it('ignores modifier-only presses and unknown keys', () => {
    expect(comboTextFromEvent(ev('ShiftLeft', { shiftKey: true }), 'win')).toBeUndefined();
    expect(comboTextFromEvent(ev('MetaLeft', { metaKey: true }), 'mac')).toBeUndefined();
    expect(comboTextFromEvent(ev('IntlBackslash'), 'win')).toBeUndefined();
  });
});
