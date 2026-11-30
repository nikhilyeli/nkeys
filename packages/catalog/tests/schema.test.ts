import { describe, expect, it } from 'vitest';
import { PACK_SCHEMA_VERSION, parsePack, parsePackJson, shortcutsOf } from '../src/schema.ts';

const base = {
  schema: 1,
  app: { id: 'adobe.photoshop', name: 'Adobe Photoshop', match: { win: { exe: ['Photoshop.exe'] }, mac: { bundleId: ['com.adobe.Photoshop'] } } },
  singleKeys: ['Space', 'F'],
  bindings: [
    { id: 'layer.duplicate', action: 'Duplicate Layer', keys: 'Mod+J' },
    { id: 'edit.freeTransform', action: 'Free Transform', keys: 'Mod+T' },
  ],
  source: { url: 'https://example.com/shortcuts', checked: '2026-11-29' },
};

const withBindings = (bindings: unknown[]) => ({ ...base, bindings });

describe('parsePack', () => {
  it('is schema version 1', () => {
    expect(PACK_SCHEMA_VERSION).toBe(1);
  });

  it('parses a valid pack and stamps the layer as its source kind', () => {
    const { pack, issues } = parsePack({ ...base, source: { kind: 'user', url: 'https://example.com/shortcuts' } }, 'bundled');
    expect(issues).toEqual([]);
    expect(pack?.app.id).toBe('adobe.photoshop');
    expect(pack?.bindings).toHaveLength(2);
    expect(pack?.singleKeys).toEqual(['Space', 'F']);
    expect(pack?.source).toEqual({ kind: 'bundled', url: 'https://example.com/shortcuts' });
  });

  it('rejects a pack whose envelope is invalid', () => {
    expect(parsePack('nope', 'catalog').pack).toBeNull();
    expect(parsePack({ ...base, app: { name: 'No id' } }, 'catalog').pack).toBeNull();
    const { pack, issues } = parsePack({ ...base, bindings: 'x' }, 'catalog');
    expect(pack).toBeNull();
    expect(issues[0]?.message).toMatch(/bindings/);
  });

  it('rejects unsupported schema versions', () => {
    const { pack, issues } = parsePack({ ...base, schema: 2 }, 'catalog');
    expect(pack).toBeNull();
    expect(issues[0]?.message).toMatch(/schema version 2/i);
  });

  it('rejects app ids that are not lower-case dotted names', () => {
    expect(parsePack({ ...base, app: { id: 'Photo Shop', name: 'x' } }, 'user').pack).toBeNull();
  });

  describe('invalid entries are skipped, never the whole pack', () => {
    it('skips bindings with bad keys, empty actions or the wrong shape', () => {
      const { pack, issues } = parsePack(
        withBindings([
          { action: 'Good', keys: 'Mod+J' },
          { action: 'Bad key', keys: 'Mod+Nope' },
          { action: '', keys: 'Mod+K' },
          { keys: 'Mod+L' },
          42,
          { action: 'Platform name in neutral keys', keys: 'Ctrl+J' },
          { action: 'Also good', keys: 'Shift+]' },
        ]),
        'catalog',
      );
      expect(pack && shortcutsOf(pack).map((b) => b.action)).toEqual(['Good', 'Also good']);
      expect(pack?.bindings).toHaveLength(2);
      expect(issues.map((i) => i.where)).toEqual(['bindings[1]', 'bindings[2]', 'bindings[3]', 'bindings[4]', 'bindings[5]']);
      expect(issues.every((i) => i.app === 'adobe.photoshop')).toBe(true);
    });

    it('skips unknown single keys and accepts aliases', () => {
      const { pack, issues } = parsePack({ ...base, singleKeys: ['Space', '[', 'Banana', 'Ctrl'] }, 'user');
      expect(pack?.singleKeys).toEqual(['Space', 'BracketLeft']);
      expect(issues.map((i) => i.where)).toEqual(['singleKeys[2]', 'singleKeys[3]']);
    });

    it('rejects mouse gestures as single keys, but accepts them with a modifier in bindings', () => {
      const { pack, issues } = parsePack({ ...base, singleKeys: ['Space', 'Click'], bindings: [{ action: 'Zoom', keys: 'Alt+Scroll' }] }, 'user');
      expect(pack?.singleKeys).toEqual(['Space']);
      expect(issues).toEqual([expect.objectContaining({ where: 'singleKeys[1]', message: expect.stringMatching(/mouse gesture/) })]);
      expect(pack?.bindings).toHaveLength(1);
    });

    it('keeps an empty singleKeys list (an app with no single-key shortcuts)', () => {
      expect(parsePack({ ...base, singleKeys: [] }, 'user').pack?.singleKeys).toEqual([]);
    });

    it('omits singleKeys when the pack does not set them', () => {
      const { singleKeys: _omit, ...rest } = base;
      expect(parsePack(rest, 'user').pack).not.toHaveProperty('singleKeys');
    });
  });

  describe('per-platform keys', () => {
    it('accepts per-platform keys in each platform notation', () => {
      const { pack, issues } = parsePack(
        withBindings([{ action: 'Toggle Terminal', keys: { win: 'Ctrl+`', mac: 'Ctrl+`', linux: 'Ctrl+`' } }]),
        'bundled',
      );
      expect(issues).toEqual([]);
      expect(pack?.bindings[0]?.keys).toEqual({ win: 'Ctrl+`', mac: 'Ctrl+`', linux: 'Ctrl+`' });
    });

    it('rejects keys written in the wrong platform notation', () => {
      const { pack, issues } = parsePack(withBindings([{ action: 'x', keys: { win: 'Cmd+J' } }]), 'bundled');
      expect(pack?.bindings).toEqual([]);
      expect(issues[0]?.message).toMatch(/Cmd/);
    });

    it('rejects an empty per-platform object', () => {
      expect(parsePack(withBindings([{ action: 'x', keys: {} }]), 'bundled').issues).toHaveLength(1);
    });

    it('accepts reserved mobile platforms', () => {
      const { pack, issues } = parsePack(withBindings([{ action: 'Undo', keys: { mac: 'Cmd+Z', ipados: 'Cmd+Z' } }]), 'bundled');
      expect(issues).toEqual([]);
      expect(pack?.bindings).toHaveLength(1);
    });
  });

  it('accepts removal entries that name an id or keys', () => {
    const { pack, issues } = parsePack(
      withBindings([{ id: 'layer.duplicate', remove: true }, { keys: 'Mod+T', remove: true }, { remove: true }]),
      'user',
    );
    expect(pack?.bindings).toEqual([
      { id: 'layer.duplicate', remove: true },
      { keys: 'Mod+T', remove: true },
    ]);
    expect(issues.map((i) => i.where)).toEqual(['bindings[2]']);
  });

  it('keeps optional flags (hold, unverified, keysOnly)', () => {
    const { pack } = parsePack(withBindings([{ action: 'Hand', keys: 'Space', hold: true, unverified: true, keysOnly: true }]), 'bundled');
    expect(pack?.bindings[0]).toEqual({ action: 'Hand', keys: 'Space', hold: true, unverified: true, keysOnly: true });
  });

  it('reports duplicate ids within one pack', () => {
    const { issues } = parsePack(
      withBindings([
        { id: 'a', action: 'One', keys: 'Mod+J' },
        { id: 'a', action: 'Two', keys: 'Mod+K' },
      ]),
      'user',
    );
    expect(issues).toEqual([expect.objectContaining({ where: 'bindings[1]', message: expect.stringMatching(/duplicate id/i) })]);
  });
});

describe('parsePackJson', () => {
  it('reports malformed JSON as an issue', () => {
    const { pack, issues } = parsePackJson('{ not json', 'user', 'mine.json');
    expect(pack).toBeNull();
    expect(issues[0]).toMatchObject({ where: 'mine.json' });
  });

  it('parses JSON text', () => {
    expect(parsePackJson(JSON.stringify(base), 'user').pack?.app.name).toBe('Adobe Photoshop');
  });
});
