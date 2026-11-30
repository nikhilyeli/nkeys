import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CatalogUpdater, type CatalogFetch, type CatalogIo } from '../src/main/catalogUpdater.ts';

const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');
const URL_INDEX = 'https://example.test/releases/download/catalog/index.json';
const DIR = '/u/catalog';

const pack = (action: string) =>
  JSON.stringify({ schema: 1, app: { id: 'adobe.photoshop', name: 'Adobe Photoshop' }, bindings: [{ id: 'dup', action, keys: 'Mod+J' }] });

function release(version: string, text: string, overrides: Record<string, unknown> = {}) {
  const index = {
    schema: 1,
    version,
    generated: '2026-11-30T00:00:00Z',
    packs: [{ id: 'adobe.photoshop', name: 'Adobe Photoshop', file: 'photoshop.json', sha256: sha(text), bindings: 1, draft: false, ...overrides }],
  };
  return { index: JSON.stringify(index), 'photoshop.json': text };
}

function setup() {
  const files = new Map<string, string>();
  const io: CatalogIo = {
    readText: async (p) => files.get(p),
    writeText: async (p, t) => {
      files.set(p, t);
    },
    removeDir: async (d) => {
      for (const k of [...files.keys()]) if (k.startsWith(`${d}/`)) files.delete(k);
    },
  };
  let server: Record<string, string> = {};
  let etag = '"v1"';
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const fetch: CatalogFetch = async (url, init) => {
    requests.push({ url, headers: init?.headers ?? {} });
    const name = url.endsWith('index.json') ? 'index' : url.split('/').pop() ?? '';
    if (name === 'index' && init?.headers?.['If-None-Match'] === etag) return { ok: false, status: 304, headers: { get: () => null }, text: async () => '' };
    const body = server[name];
    if (body === undefined) return { ok: false, status: 404, headers: { get: () => null }, text: async () => '' };
    return { ok: true, status: 200, headers: { get: (h) => (h.toLowerCase() === 'etag' && name === 'index' ? etag : null) }, text: async () => body };
  };
  let clock = Date.parse('2026-11-30T12:00:00Z');
  const updater = new CatalogUpdater({
    dir: DIR,
    indexUrl: URL_INDEX,
    io,
    fetch,
    hash: sha,
    now: () => clock,
  });
  return {
    updater,
    files,
    requests,
    serve: (r: Record<string, string>, tag = '"v1"') => {
      server = r;
      etag = tag;
    },
    advance: (ms: number) => (clock += ms),
  };
}

describe('CatalogUpdater', () => {
  it('starts with no catalog and is due for a check', async () => {
    const { updater } = setup();
    expect(await updater.loadCached()).toEqual({ packs: [], version: undefined });
    expect(await updater.isDue()).toBe(true);
  });

  it('downloads, verifies and installs a release, then serves it from the cache', async () => {
    const { updater, serve, files } = setup();
    serve(release('2026.11.30', pack('Duplicate (catalog)')));
    expect(await updater.check()).toEqual({ status: 'updated', version: '2026.11.30', packs: 1 });
    expect(files.has(`${DIR}/2026.11.30/photoshop.json`)).toBe(true);
    const cached = await updater.loadCached();
    expect(cached.version).toBe('2026.11.30');
    expect(cached.packs[0]).toMatchObject({ app: { id: 'adobe.photoshop' }, source: { kind: 'catalog' } });
  });

  it('asks only for changes (ETag) and reports unchanged', async () => {
    const { updater, serve, requests } = setup();
    serve(release('2026.11.30', pack('A')));
    await updater.check();
    expect(await updater.check()).toEqual({ status: 'unchanged', version: '2026.11.30' });
    expect(requests.at(-1)?.headers['If-None-Match']).toBe('"v1"');
  });

  it('is due again after a week', async () => {
    const { updater, serve, advance } = setup();
    serve(release('2026.11.30', pack('A')));
    await updater.check();
    expect(await updater.isDue()).toBe(false);
    advance(7 * 24 * 3600 * 1000 + 1);
    expect(await updater.isDue()).toBe(true);
  });

  it('rejects a pack whose hash does not match, and keeps what it had', async () => {
    const { updater, serve } = setup();
    serve(release('2026.11.30', pack('Good')));
    await updater.check();
    const bad = release('2026.12.01', pack('Tampered'), { sha256: 'f'.repeat(64) });
    serve(bad, '"v2"');
    expect(await updater.check()).toMatchObject({ status: 'failed', message: expect.stringMatching(/hash/i) });
    expect((await updater.loadCached()).version).toBe('2026.11.30');
  });

  it('rejects an invalid index or an invalid pack', async () => {
    const { updater, serve } = setup();
    serve({ index: '{"schema":2}' });
    expect(await updater.check()).toMatchObject({ status: 'failed', message: expect.stringMatching(/index/i) });
    const text = '{"schema":1,"app":{"id":"adobe.photoshop","name":"P"},"bindings":[{"action":"X","keys":"Mod+Nope"}]}';
    serve(release('2026.12.02', text), '"v3"');
    expect(await updater.check()).toMatchObject({ status: 'failed', message: expect.stringMatching(/photoshop\.json/) });
  });

  it('reports network errors as failures without throwing', async () => {
    const { updater, serve } = setup();
    serve({});
    expect(await updater.check()).toMatchObject({ status: 'failed', message: expect.stringMatching(/404/) });
  });

  it('keeps the previous version and falls back to it if the current files are damaged', async () => {
    const { updater, serve, files } = setup();
    serve(release('2026.11.30', pack('Old')));
    await updater.check();
    serve(release('2026.12.01', pack('New')), '"v2"');
    expect(await updater.check()).toMatchObject({ status: 'updated', version: '2026.12.01' });
    files.set(`${DIR}/2026.12.01/photoshop.json`, pack('Corrupted on disk'));
    const cached = await updater.loadCached();
    expect(cached.version).toBe('2026.11.30');
    expect(cached.packs[0]?.bindings[0]).toMatchObject({ action: 'Old' });
  });

  it('removes versions older than the previous one', async () => {
    const { updater, serve, files } = setup();
    for (const [v, tag] of [['2026.11.28', '"a"'], ['2026.11.29', '"b"'], ['2026.11.30', '"c"']] as const) {
      serve(release(v, pack(v)), tag);
      await updater.check();
    }
    expect([...files.keys()].some((k) => k.includes('2026.11.28'))).toBe(false);
    expect(files.has(`${DIR}/2026.11.29/photoshop.json`)).toBe(true);
  });
});
