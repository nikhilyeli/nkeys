import { describe, expect, it } from 'vitest';
import { UserPacks, applyEdit, type UserPackIo } from '../src/main/userPacks.ts';
import { sanitizeEdit } from '../src/shared/managerTypes.ts';

function memoryIo(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const io: UserPackIo = {
    readText: async (p) => files.get(p),
    writeText: async (p, t) => {
      files.set(p, t);
    },
    listJson: async (dir) => [...files.keys()].filter((p) => p.startsWith(`${dir}/`) && p.endsWith('.json')).sort(),
  };
  return { io, files };
}

const DIR = '/u/packs';
const APP = { id: 'adobe.photoshop', name: 'Adobe Photoshop' };

describe('applyEdit', () => {
  it('sets a binding by id, replacing any earlier user entry for it', () => {
    const one = applyEdit(undefined, APP, { kind: 'set', id: 'layer.duplicate', action: 'Duplicate', keys: { win: 'Ctrl+Alt+J', mac: 'Cmd+Option+J' } });
    const two = applyEdit(one, APP, { kind: 'set', id: 'layer.duplicate', action: 'Duplicate Layer', keys: { win: 'Ctrl+J' } });
    expect(two).toEqual({
      schema: 1,
      app: APP,
      bindings: [{ id: 'layer.duplicate', action: 'Duplicate Layer', keys: { win: 'Ctrl+J' } }],
      source: {},
    });
  });

  it('adds a new binding with a generated, unique id', () => {
    const a = applyEdit(undefined, APP, { kind: 'set', action: 'Smart Object', keys: { win: 'Ctrl+Alt+S' } });
    const b = applyEdit(a, APP, { kind: 'set', action: 'Smart Object', keys: { win: 'Ctrl+Alt+O' } });
    expect(b.bindings.map((x) => x.id)).toEqual(['user.smart-object', 'user.smart-object-2']);
  });

  it('keeps hold when given', () => {
    const p = applyEdit(undefined, APP, { kind: 'set', id: 'view.hand', action: 'Hand', keys: { win: 'Space' }, hold: true });
    expect(p.bindings[0]).toEqual({ id: 'view.hand', action: 'Hand', keys: { win: 'Space' }, hold: true });
  });

  it('removes a binding (hiding lower layers) and resets it (back to lower layers)', () => {
    const set = applyEdit(undefined, APP, { kind: 'set', id: 'x', action: 'X', keys: { win: 'Ctrl+K' } });
    const removed = applyEdit(set, APP, { kind: 'remove', id: 'x' });
    expect(removed.bindings).toEqual([{ id: 'x', remove: true }]);
    expect(applyEdit(removed, APP, { kind: 'reset', id: 'x' }).bindings).toEqual([]);
  });

  it('rejects invalid keys, empty keys and empty names with a readable message', () => {
    expect(() => applyEdit(undefined, APP, { kind: 'set', action: 'X', keys: { win: 'Ctrl+Nope' } })).toThrow(/Windows.*Nope/);
    expect(() => applyEdit(undefined, APP, { kind: 'set', action: 'X', keys: { mac: 'Win+K' } })).toThrow(/macOS/);
    expect(() => applyEdit(undefined, APP, { kind: 'set', action: 'X', keys: {} })).toThrow(/at least one platform/);
    expect(() => applyEdit(undefined, APP, { kind: 'set', action: '  ', keys: { win: 'Ctrl+K' } })).toThrow(/name/);
  });

  it('ignores blank platform fields', () => {
    const p = applyEdit(undefined, APP, { kind: 'set', action: 'X', keys: { win: 'Ctrl+K', mac: '  ' } });
    expect(p.bindings[0]).toMatchObject({ keys: { win: 'Ctrl+K' } });
  });
});

describe('UserPacks', () => {
  it('loads every pack file in the folder, skipping bad ones with an issue', async () => {
    const good = JSON.stringify({ schema: 1, app: APP, bindings: [{ id: 'a', action: 'A', keys: 'Mod+K' }] });
    const { io } = memoryIo({ [`${DIR}/adobe.photoshop.json`]: good, [`${DIR}/broken.json`]: '{ nope' });
    const packs = new UserPacks(DIR, io);
    await packs.load();
    expect(packs.packs().map((p) => [p.app.id, p.source.kind])).toEqual([['adobe.photoshop', 'user']]);
    expect(packs.issues.map((i) => i.where)).toEqual([`${DIR}/broken.json`]);
  });

  it('applies an edit, writes the app file and serves the new pack', async () => {
    const { io, files } = memoryIo();
    const packs = new UserPacks(DIR, io);
    await packs.load();
    expect(await packs.edit(APP, { kind: 'set', id: 'layer.duplicate', action: 'Dup', keys: { win: 'Ctrl+Alt+J' } })).toEqual({ ok: true });
    expect(JSON.parse(files.get(`${DIR}/adobe.photoshop.json`) ?? '{}').bindings).toHaveLength(1);
    expect(packs.packs()[0]?.bindings[0]).toMatchObject({ action: 'Dup' });
  });

  it('reports a bad edit instead of throwing', async () => {
    const packs = new UserPacks(DIR, memoryIo().io);
    await packs.load();
    expect(await packs.edit(APP, { kind: 'set', action: 'X', keys: {} })).toMatchObject({ ok: false, message: expect.stringMatching(/platform/) });
  });
});

describe('sanitizeEdit (input from the manager window)', () => {
  it('accepts well-formed edits', () => {
    expect(sanitizeEdit({ kind: 'set', action: 'X', keys: { win: 'Ctrl+K' }, hold: false })).toEqual({ kind: 'set', action: 'X', keys: { win: 'Ctrl+K' }, hold: false });
    expect(sanitizeEdit({ kind: 'set', id: 'a', action: 'X', keys: {} })).toEqual({ kind: 'set', id: 'a', action: 'X', keys: {} });
    expect(sanitizeEdit({ kind: 'remove', id: 'a' })).toEqual({ kind: 'remove', id: 'a' });
    expect(sanitizeEdit({ kind: 'reset', id: 'a', extra: 1 })).toEqual({ kind: 'reset', id: 'a' });
  });

  it('rejects anything malformed or oversized', () => {
    for (const bad of [
      null,
      'set',
      { kind: 'delete', id: 'a' },
      { kind: 'remove', id: '' },
      { kind: 'set', action: 5, keys: {} },
      { kind: 'set', action: 'X', keys: { ios: 'Cmd+K' } },
      { kind: 'set', action: 'X', keys: { win: 7 } },
      { kind: 'set', action: 'X', keys: { win: 'K'.repeat(81) } },
      { kind: 'set', action: 'X'.repeat(121), keys: {} },
      { kind: 'set', action: 'X', keys: {}, hold: 'yes' },
      { kind: 'set', id: '', action: 'X', keys: {} },
    ]) {
      expect(sanitizeEdit(bad)).toBeUndefined();
    }
  });
});
