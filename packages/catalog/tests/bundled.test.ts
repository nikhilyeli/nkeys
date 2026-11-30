import { ShortcutLookup, parseCombo } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import { loadBundledPacks } from '../src/bundled.ts';
import { mergePacks } from '../src/merge.ts';
import { shortcutsOf } from '../src/schema.ts';

describe('bundled packs', () => {
  const { packs, issues } = loadBundledPacks();

  it('all parse without issues', () => {
    expect(issues).toEqual([]);
  });

  it('ship Photoshop plus the D11 draft packs', () => {
    expect(packs.map((p) => p.app.id).sort()).toEqual([
      'adobe.illustrator',
      'adobe.photoshop',
      'blender.blender',
      'figma.figma',
      'microsoft.vscode',
    ]);
  });

  it('have unique app ids', () => {
    const ids = packs.map((p) => p.app.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const pack of loadBundledPacks().packs) {
    describe(pack.app.id, () => {
      it('has no duplicate keys or ids on any platform', () => {
        const shortcuts = shortcutsOf(pack);
        expect(shortcuts).toHaveLength(pack.bindings.length);
        expect(new ShortcutLookup(shortcuts).issues).toEqual([]);
        expect(mergePacks([pack]).bindings).toHaveLength(shortcuts.length);
      });

      it('has a matcher for at least one platform', () => {
        expect(Object.keys(pack.app.match ?? {}).length).toBeGreaterThan(0);
      });

      it('names a source', () => {
        expect(pack.source.url).toMatch(/^https:\/\//);
      });
    });
  }

  it('Photoshop is not a draft and includes the brief examples on every platform', () => {
    const ps = packs.find((p) => p.app.id === 'adobe.photoshop');
    expect(ps?.draft).not.toBe(true);
    const lookup = new ShortcutLookup(ps ? shortcutsOf(ps) : []);
    for (const platform of ['win', 'mac', 'linux'] as const) {
      expect(lookup.find(parseCombo('Mod+J', 'neutral'), platform)?.binding.action).toMatch(/Duplicate Layer/);
      expect(lookup.find(parseCombo('Mod+T', 'neutral'), platform)?.binding.action).toBe('Free Transform');
    }
    expect(lookup.find(parseCombo('Space', 'neutral'), 'win')?.binding.hold).toBe(true);
  });

  it('the other D11 packs are drafts until checked', () => {
    for (const p of packs.filter((x) => x.app.id !== 'adobe.photoshop')) expect(p.draft).toBe(true);
  });
});
