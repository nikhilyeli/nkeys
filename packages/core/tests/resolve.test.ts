import { describe, expect, it } from 'vitest';
import { ShortcutLookup, columnsFor, type Binding } from '../src/resolve.ts';
import { parseCombo } from '../src/translate.ts';

const bindings: Binding[] = [
  { id: 'layer.duplicate', action: 'Duplicate Layer', keys: 'Mod+J' },
  { id: 'brush.hardness.up', action: 'Increase Brush Hardness', keys: 'Shift+BracketRight' },
  { id: 'view.hand', action: 'Hand Tool (hold)', keys: 'Space', hold: true },
  { id: 'example.diff', action: 'Example', keys: { win: 'Ctrl+Alt+K', mac: 'Cmd+Shift+K' } },
];

describe('ShortcutLookup', () => {
  const lookup = new ShortcutLookup(bindings);

  it('finds neutral bindings on every platform', () => {
    const combo = parseCombo('Mod+J', 'neutral');
    for (const p of ['win', 'mac', 'linux'] as const) expect(lookup.find(combo, p)?.binding.action).toBe('Duplicate Layer');
  });

  it('matches per-platform keys only on their platform', () => {
    expect(lookup.find(parseCombo('Mod+Alt+K', 'neutral'), 'win')?.binding.id).toBe('example.diff');
    expect(lookup.find(parseCombo('Mod+Alt+K', 'neutral'), 'mac')).toBeUndefined();
    expect(lookup.find(parseCombo('Mod+Shift+K', 'neutral'), 'mac')?.binding.id).toBe('example.diff');
    expect(lookup.find(parseCombo('Mod+Alt+K', 'neutral'), 'linux')).toBeUndefined();
  });

  it('skips invalid bindings and reports them', () => {
    const l = new ShortcutLookup([{ action: 'Broken', keys: 'Mod+Nope' }, ...bindings]);
    expect(l.issues).toHaveLength(1);
    expect(l.issues[0]).toMatchObject({ index: 0 });
    expect(l.find(parseCombo('Mod+J', 'neutral'), 'win')).toBeDefined();
  });

  it('lets a later duplicate win and reports it', () => {
    const l = new ShortcutLookup([...bindings, { action: 'Other', keys: 'Mod+J' }]);
    expect(l.find(parseCombo('Mod+J', 'neutral'), 'win')?.binding.action).toBe('Other');
    expect(l.issues.some((i) => /duplicate/i.test(i.message))).toBe(true);
  });
});

describe('columnsFor', () => {
  const lookup = new ShortcutLookup(bindings);

  it('translates the captured combo when the binding is neutral', () => {
    const combo = parseCombo('Mod+J', 'neutral');
    expect(columnsFor(combo, lookup.find(combo, 'win'))).toEqual({
      win: ['Ctrl', 'J'],
      mac: ['⌘', 'J'],
      linux: ['Ctrl', 'J'],
    });
  });

  it('shows each platform its own combo when the binding has per-platform keys', () => {
    const combo = parseCombo('Mod+Alt+K', 'neutral');
    expect(columnsFor(combo, lookup.find(combo, 'win'))).toEqual({
      win: ['Ctrl', 'Alt', 'K'],
      mac: ['⇧', '⌘', 'K'],
      linux: null,
    });
  });

  it('translates unknown combos mechanically', () => {
    expect(columnsFor(parseCombo('Mod+Q', 'neutral'), undefined)).toEqual({
      win: ['Ctrl', 'Q'],
      mac: ['⌘', 'Q'],
      linux: ['Ctrl', 'Q'],
    });
  });
});
