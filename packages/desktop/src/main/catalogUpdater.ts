import { parseCatalogIndex, parsePackJson, type Pack } from '@nkeys/catalog';
import type { ImportIo } from './imports';

/**
 * The online catalog layer (PLAN §6.4, D8, D10). Downloads index.json and its packs, checks every SHA-256 and
 * validates every pack before anything is used. A release is written to its own folder and switched to with one
 * atomic write of state.json, keeping the previous version. Any failure leaves the cache exactly as it was.
 * This is nKeys' only network use; nothing about the user or their keys is sent.
 */

/** Where the catalog is published (the fixed `catalog` release of this public repo). */
export const DEFAULT_CATALOG_URL = 'https://github.com/nikhilyeli/nkeys/releases/download/catalog/index.json';

export const CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_INDEX_BYTES = 1_000_000;
const MAX_PACK_BYTES = 2_000_000;

export interface CatalogIo extends ImportIo {
  removeDir(dir: string): Promise<void>;
}

/** The subset of `fetch` the updater uses (injectable for tests). */
export type CatalogFetch = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; text(): Promise<string> }>;

export type UpdateResult =
  | { readonly status: 'updated'; readonly version: string; readonly packs: number }
  | { readonly status: 'unchanged'; readonly version: string | undefined }
  | { readonly status: 'failed'; readonly message: string };

interface State {
  current?: string;
  previous?: string;
  etag?: string;
  checkedAt?: number;
}

export interface CatalogUpdaterOptions {
  readonly dir: string;
  readonly indexUrl: string;
  readonly io: CatalogIo;
  readonly fetch: CatalogFetch;
  readonly hash: (text: string) => string;
  readonly now?: () => number;
}

export class CatalogUpdater {
  readonly #o: CatalogUpdaterOptions;
  readonly #now: () => number;

  constructor(options: CatalogUpdaterOptions) {
    this.#o = options;
    this.#now = options.now ?? Date.now;
  }

  /** True when the last successful check is more than a week old (or there never was one). */
  async isDue(): Promise<boolean> {
    const { checkedAt } = await this.#state();
    return checkedAt === undefined || this.#now() - checkedAt > CHECK_INTERVAL_MS;
  }

  /** The installed catalog, verified again on load; falls back to the previous version if the current one is damaged. */
  async loadCached(): Promise<{ packs: Pack[]; version: string | undefined }> {
    const state = await this.#state();
    for (const version of [state.current, state.previous]) {
      if (!version) continue;
      const packs = await this.#readVersion(version);
      if (packs) return { packs, version };
    }
    return { packs: [], version: undefined };
  }

  /** Download and install the latest catalog if it changed. Never throws. */
  async check(): Promise<UpdateResult> {
    try {
      return await this.#check();
    } catch (error) {
      return { status: 'failed', message: error instanceof Error ? error.message : String(error) };
    }
  }

  async #check(): Promise<UpdateResult> {
    const state = await this.#state();
    const res = await this.#o.fetch(this.#o.indexUrl, { headers: state.etag && state.current ? { 'If-None-Match': state.etag } : {} });
    if (res.status === 304) {
      await this.#saveState({ ...state, checkedAt: this.#now() });
      return { status: 'unchanged', version: state.current };
    }
    if (!res.ok) return { status: 'failed', message: `Catalog download failed (HTTP ${res.status})` };

    const indexText = await res.text();
    if (indexText.length > MAX_INDEX_BYTES) return { status: 'failed', message: 'Catalog index is too large' };
    let raw: unknown;
    try {
      raw = JSON.parse(indexText);
    } catch {
      return { status: 'failed', message: 'Catalog index is not valid JSON' };
    }
    const index = parseCatalogIndex(raw);
    if (!index) return { status: 'failed', message: 'Catalog index is not in a format this version understands' };
    const etag = res.headers.get('etag') ?? undefined;

    if (index.version === state.current && (await this.#readVersion(index.version))) {
      await this.#saveState({ ...state, ...(etag ? { etag } : {}), checkedAt: this.#now() });
      return { status: 'unchanged', version: state.current };
    }

    // Download and verify everything before writing anything.
    const downloaded: { file: string; text: string }[] = [];
    for (const entry of index.packs) {
      const url = new URL(entry.file, this.#o.indexUrl).toString();
      const r = await this.#o.fetch(url);
      if (!r.ok) return { status: 'failed', message: `${entry.file}: download failed (HTTP ${r.status})` };
      const text = await r.text();
      if (text.length > MAX_PACK_BYTES) return { status: 'failed', message: `${entry.file}: too large` };
      if (this.#o.hash(text) !== entry.sha256) return { status: 'failed', message: `${entry.file}: hash does not match the index` };
      const parsed = parsePackJson(text, 'catalog', entry.file);
      if (!parsed.pack || parsed.issues.length > 0 || parsed.pack.app.id !== entry.id) {
        return { status: 'failed', message: `${entry.file}: ${parsed.issues[0]?.message ?? 'pack does not match the index'}` };
      }
      downloaded.push({ file: entry.file, text });
    }

    const folder = `${this.#o.dir}/${index.version}`;
    await this.#o.io.removeDir(folder);
    for (const { file, text } of downloaded) await this.#o.io.writeText(`${folder}/${file}`, text);
    await this.#o.io.writeText(`${folder}/index.json`, indexText);

    const previous = state.current !== index.version ? state.current : state.previous;
    const stale = state.previous && state.previous !== previous && state.previous !== index.version ? state.previous : undefined;
    await this.#saveState({ current: index.version, ...(previous ? { previous } : {}), ...(etag ? { etag } : {}), checkedAt: this.#now() });
    if (stale) await this.#o.io.removeDir(`${this.#o.dir}/${stale}`);
    return { status: 'updated', version: index.version, packs: downloaded.length };
  }

  /** Read and re-verify one installed version; undefined if anything is missing or altered. */
  async #readVersion(version: string): Promise<Pack[] | undefined> {
    const folder = `${this.#o.dir}/${version}`;
    const indexText = await this.#o.io.readText(`${folder}/index.json`);
    let index;
    try {
      index = indexText ? parseCatalogIndex(JSON.parse(indexText)) : undefined;
    } catch {
      return undefined;
    }
    if (!index) return undefined;
    const packs: Pack[] = [];
    for (const entry of index.packs) {
      const text = await this.#o.io.readText(`${folder}/${entry.file}`);
      if (text === undefined || this.#o.hash(text) !== entry.sha256) return undefined;
      const { pack } = parsePackJson(text, 'catalog', entry.file);
      if (!pack) return undefined;
      packs.push(pack);
    }
    return packs;
  }

  async #state(): Promise<State> {
    const text = await this.#o.io.readText(`${this.#o.dir}/state.json`);
    try {
      const s = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      const str = (v: unknown): string | undefined => (typeof v === 'string' && /^[0-9][0-9A-Za-z.-]{0,40}$/.test(v) ? v : undefined);
      const out: State = {};
      const current = str(s['current']);
      const previous = str(s['previous']);
      if (current) out.current = current;
      if (previous) out.previous = previous;
      if (typeof s['etag'] === 'string') out.etag = s['etag'];
      if (typeof s['checkedAt'] === 'number') out.checkedAt = s['checkedAt'];
      return out;
    } catch {
      return {};
    }
  }

  async #saveState(state: State): Promise<void> {
    await this.#o.io.writeText(`${this.#o.dir}/state.json`, JSON.stringify(state, null, 2));
  }
}
