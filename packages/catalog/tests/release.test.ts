import { describe, expect, it } from 'vitest';
import blender from '../packs/blender.json';
import photoshop from '../packs/photoshop.json';
import { buildCatalogIndex, parseCatalogIndex } from '../src/release.ts';

const fakeHash = (text: string): string => (text.length.toString(16).padStart(8, '0') + 'ab'.repeat(32)).slice(0, 64);
const file = (name: string, data: unknown) => ({ file: name, text: JSON.stringify(data) });
const opts = { version: '2026.11.30', generated: '2026-11-30T12:00:00Z', hash: fakeHash };

describe('buildCatalogIndex', () => {
  it('lists every valid pack with its file, hash, size and draft flag, sorted by id', async () => {
    const { index, issues } = await buildCatalogIndex([file('photoshop.json', photoshop), file('blender.json', blender)], opts);
    expect(issues).toEqual([]);
    expect(index).toEqual({
      schema: 1,
      version: '2026.11.30',
      generated: '2026-11-30T12:00:00Z',
      packs: [
        { id: 'adobe.photoshop', name: 'Adobe Photoshop', file: 'photoshop.json', sha256: fakeHash(JSON.stringify(photoshop)), bindings: photoshop.bindings.length, draft: false },
        { id: 'blender.blender', name: 'Blender', file: 'blender.json', sha256: fakeHash(JSON.stringify(blender)), bindings: 15, draft: true },
      ],
    });
  });

  it('fails the build on any pack issue, a bad file name, or a duplicate app id', async () => {
    const broken = { ...photoshop, bindings: [...photoshop.bindings, { action: 'Bad', keys: 'Mod+Nope' }] };
    const { issues } = await buildCatalogIndex(
      [file('photoshop.json', broken), file('Photoshop Copy.json', photoshop), file('again.json', photoshop), { file: 'x.json', text: '{' }],
      opts,
    );
    expect(issues.map((i) => i.where)).toEqual([
      expect.stringMatching(/^photoshop\.json/),
      'Photoshop Copy.json',
      'again.json',
      'x.json',
    ]);
  });
});

describe('parseCatalogIndex (downloaded, untrusted)', () => {
  const good = {
    schema: 1,
    version: '2026.11.30',
    generated: '2026-11-30T12:00:00Z',
    packs: [{ id: 'adobe.photoshop', name: 'Adobe Photoshop', file: 'photoshop.json', sha256: 'a'.repeat(64), bindings: 34, draft: false }],
  };

  it('accepts a well-formed index', () => {
    expect(parseCatalogIndex(good)).toEqual(good);
  });

  it('rejects other schema versions, path tricks and bad hashes', () => {
    expect(parseCatalogIndex({ ...good, schema: 2 })).toBeUndefined();
    for (const f of ['../evil.json', 'a/b.json', 'evil.exe', '']) {
      expect(parseCatalogIndex({ ...good, packs: [{ ...good.packs[0], file: f }] })).toBeUndefined();
    }
    expect(parseCatalogIndex({ ...good, packs: [{ ...good.packs[0], sha256: 'xyz' }] })).toBeUndefined();
    expect(parseCatalogIndex('nope')).toBeUndefined();
  });
});
