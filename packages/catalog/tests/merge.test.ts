import { ShortcutLookup, parseCombo } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import { mergePacks } from '../src/merge.ts';
import type { LayerName, Pack, PackBinding } from '../src/schema.ts';

const pack = (kind: LayerName, bindings: PackBinding[], extra: Partial<Pack> = {}): Pack => ({
  schema: 1,
  app: { id: 'adobe.photoshop', name: 'Adobe Photoshop' },
  bindings,
  source: { kind },
  ...extra,
});

const actions = (bindings: readonly { action?: string }[]) => bindings.map((b) => b.action);

describe('mergePacks — layer precedence bundled < catalog < imported < user', () => {
  const bundled = pack('bundled', [
    { id: 'layer.duplicate', action: 'Duplicate Layer (bundled)', keys: 'Mod+J' },
    { id: 'edit.freeTransform', action: 'Free Transform', keys: 'Mod+T' },
  ]);
  const catalog = pack('catalog', [{ id: 'layer.duplicate', action: 'Duplicate Layer (catalog)', keys: 'Mod+J' }]);
  const imported = pack('imported', [{ id: 'layer.duplicate', action: 'Duplicate Layer (imported)', keys: 'Mod+J' }]);
  const user = pack('user', [{ id: 'layer.duplicate', action: 'Duplicate Layer (user)', keys: 'Mod+J' }]);

  it('a later layer replaces a binding with the same id, keeping its position', () => {
    expect(actions(mergePacks([bundled, catalog]).bindings)).toEqual(['Duplicate Layer (catalog)', 'Free Transform']);
    expect(actions(mergePacks([bundled, catalog, imported]).bindings)[0]).toBe('Duplicate Layer (imported)');
    expect(actions(mergePacks([bundled, catalog, imported, user]).bindings)[0]).toBe('Duplicate Layer (user)');
  });

  it('without an id match, a later layer replaces the binding with the same keys', () => {
    const merged = mergePacks([bundled, pack('user', [{ action: 'My Transform', keys: 'Mod+T' }])]);
    expect(actions(merged.bindings)).toEqual(['Duplicate Layer (bundled)', 'My Transform']);
  });

  it('same keys written differently still match', () => {
    const merged = mergePacks([bundled, pack('imported', [{ action: 'Transform', keys: { win: 'Ctrl+T', mac: 'Cmd+T', linux: 'Ctrl+T' } }])]);
    expect(actions(merged.bindings)).toEqual(['Duplicate Layer (bundled)', 'Transform']);
  });

  it('new bindings are appended', () => {
    const merged = mergePacks([bundled, pack('user', [{ action: 'Curves', keys: 'Mod+M' }])]);
    expect(actions(merged.bindings)).toEqual(['Duplicate Layer (bundled)', 'Free Transform', 'Curves']);
  });

  it('removal entries delete by id or by keys', () => {
    const merged = mergePacks([
      bundled,
      pack('user', [
        { id: 'layer.duplicate', remove: true },
        { keys: 'Mod+T', remove: true },
      ]),
    ]);
    expect(merged.bindings).toEqual([]);
  });

  it('a removal for something absent is ignored', () => {
    expect(mergePacks([bundled, pack('user', [{ id: 'nope', remove: true }])]).bindings).toHaveLength(2);
  });

  it('a user binding with per-platform keys replaces a neutral one by id', () => {
    const merged = mergePacks([bundled, pack('user', [{ id: 'layer.duplicate', action: 'Dup', keys: { win: 'Ctrl+Alt+J' } }])]);
    const lookup = new ShortcutLookup(merged.bindings);
    expect(lookup.find(parseCombo('Mod+Alt+J', 'neutral'), 'win')?.binding.action).toBe('Dup');
    expect(lookup.find(parseCombo('Mod+J', 'neutral'), 'win')).toBeUndefined();
    expect(lookup.find(parseCombo('Mod+J', 'neutral'), 'mac')).toBeUndefined();
  });

  it('a per-platform override on one platform wins there and leaves the others alone', () => {
    const merged = mergePacks([bundled, pack('imported', [{ action: 'Custom', keys: { win: 'Ctrl+J' } }])]);
    const lookup = new ShortcutLookup(merged.bindings);
    expect(lookup.find(parseCombo('Mod+J', 'neutral'), 'win')?.binding.action).toBe('Custom');
    expect(lookup.find(parseCombo('Mod+J', 'neutral'), 'mac')?.binding.action).toBe('Duplicate Layer (bundled)');
  });
});

describe('mergePacks — pack metadata', () => {
  it('a later layer that sets singleKeys replaces them; one that omits them keeps them', () => {
    const a = pack('bundled', [], { singleKeys: ['Space', 'F'] });
    expect(mergePacks([a, pack('user', [], { singleKeys: ['Space'] })]).singleKeys).toEqual(['Space']);
    expect(mergePacks([a, pack('user', [])]).singleKeys).toEqual(['Space', 'F']);
    expect(mergePacks([pack('bundled', [])])).not.toHaveProperty('singleKeys');
  });

  it('takes the name from the highest layer and unions the app match lists', () => {
    const merged = mergePacks([
      pack('bundled', [], { app: { id: 'adobe.photoshop', name: 'Photoshop', match: { win: { exe: ['Photoshop.exe'] } } } }),
      pack('user', [], {
        app: { id: 'adobe.photoshop', name: 'Photoshop (Beta)', match: { win: { exe: ['Photoshop.exe', 'Photoshop Beta.exe'] } } },
      }),
    ]);
    expect(merged.app.name).toBe('Photoshop (Beta)');
    expect(merged.app.match?.win?.exe).toEqual(['Photoshop.exe', 'Photoshop Beta.exe']);
  });

  it('is a draft only if every contributing pack is a draft', () => {
    expect(mergePacks([pack('bundled', [], { draft: true })]).draft).toBe(true);
    expect(mergePacks([pack('bundled', [], { draft: true }), pack('user', [])]).draft).toBe(false);
  });

  it('lists every source in precedence order', () => {
    const merged = mergePacks([pack('bundled', []), pack('user', [])]);
    expect(merged.sources.map((s) => s.kind)).toEqual(['bundled', 'user']);
  });

  it('refuses packs for different apps', () => {
    expect(() => mergePacks([pack('bundled', []), pack('user', [], { app: { id: 'other.app', name: 'Other' } })])).toThrow(/other\.app/);
  });

  it('strips removal markers and review flags from the result', () => {
    const merged = mergePacks([pack('bundled', [{ action: 'X', keys: 'Mod+X', unverified: true }])]);
    expect(merged.bindings).toEqual([{ action: 'X', keys: 'Mod+X' }]);
  });
});

describe('mergePacks — keysOnly (imported from an app)', () => {
  const bundled = pack('bundled', [{ id: 'dup', action: 'Duplicate Layer', keys: 'Mod+J', hold: true }]);

  it('keeps the lower action and flags, and replaces keys only on the given platform', () => {
    const merged = mergePacks([bundled, pack('imported', [{ id: 'dup', action: 'dup.command', keys: { win: 'Ctrl+Alt+J' }, keysOnly: true }])]);
    expect(merged.bindings).toEqual([
      { id: 'dup', action: 'Duplicate Layer', keys: { win: 'Ctrl+Alt+J', mac: 'Cmd+J', linux: 'Ctrl+J' }, hold: true },
    ]);
    const lookup = new ShortcutLookup(merged.bindings);
    expect(lookup.find(parseCombo('Mod+Alt+J', 'neutral'), 'win')?.binding.action).toBe('Duplicate Layer');
    expect(lookup.find(parseCombo('Mod+J', 'neutral'), 'win')).toBeUndefined();
    expect(lookup.find(parseCombo('Mod+J', 'neutral'), 'mac')?.binding.action).toBe('Duplicate Layer');
  });

  it('appends with its own action when nothing has that id', () => {
    const merged = mergePacks([bundled, pack('imported', [{ id: 'other', action: 'Other Command', keys: { win: 'Ctrl+K' }, keysOnly: true }])]);
    expect(merged.bindings.map((b) => b.action)).toEqual(['Duplicate Layer', 'Other Command']);
    expect(merged.bindings[1]).not.toHaveProperty('keysOnly');
  });

  it('a platform the lower binding lacks is simply added', () => {
    const base = pack('bundled', [{ id: 't', action: 'Toggle', keys: { mac: 'Ctrl+`' } }]);
    const merged = mergePacks([base, pack('imported', [{ id: 't', action: 't', keys: { win: 'Ctrl+`' }, keysOnly: true }])]);
    expect(merged.bindings[0]?.keys).toEqual({ mac: 'Ctrl+`', win: 'Ctrl+`' });
  });
});
