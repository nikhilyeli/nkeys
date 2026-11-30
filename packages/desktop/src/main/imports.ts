import { parsePack, type Pack, type PackIssue } from '@nkeys/catalog';
import type { Platform } from '@nkeys/core';
import { detectFormat, importFile as runImporter, type ImporterId, type RawPack } from '@nkeys/importers';
import { posix, win32 } from 'node:path';

/**
 * The "imported" layer (PLAN §6.2–6.3): shortcuts read from apps' own files. Sources are either found
 * automatically (VS Code keybindings.json) or picked by hand from the tray. Each hand-picked import is cached,
 * so it survives the source file being moved or deleted. File access is injected for tests.
 */

export interface ImportIo {
  readText(path: string): Promise<string | undefined>;
  writeText(path: string, text: string): Promise<void>;
}

export interface ImportSource {
  readonly format: ImporterId;
  readonly path: string;
}

/** Where apps keep their own shortcut files on this machine. */
export function defaultImportSources(platform: Platform, env: Readonly<Record<string, string | undefined>>, home: string): ImportSource[] {
  switch (platform) {
    case 'win':
      return env['APPDATA'] ? [{ format: 'vscode', path: win32.join(env['APPDATA'], 'Code', 'User', 'keybindings.json') }] : [];
    case 'mac':
      return [{ format: 'vscode', path: posix.join(home, 'Library', 'Application Support', 'Code', 'User', 'keybindings.json') }];
    case 'linux':
      return [{ format: 'vscode', path: posix.join(env['XDG_CONFIG_HOME'] ?? posix.join(home, '.config'), 'Code', 'User', 'keybindings.json') }];
  }
}

const APP_FOR_FORMAT: Record<ImporterId, string> = {
  vscode: 'microsoft.vscode',
  blender: 'blender.blender',
  photoshop: 'adobe.photoshop',
};

export type ImportOutcome =
  | { readonly ok: true; readonly appName: string; readonly count: number; readonly issues: readonly string[] }
  | { readonly ok: false; readonly message: string };

export interface ImportManagerOptions {
  /** Folder for the import list and cached copies (inside the app's user data). */
  readonly dir: string;
  readonly platform: Platform;
  readonly io: ImportIo;
  readonly autoSources: readonly ImportSource[];
  /** Operator ids to limit Blender imports to (the bundled pack's), if any. */
  readonly knownIds: (appId: string) => ReadonlySet<string> | undefined;
}

interface Entry extends ImportSource {
  readonly auto: boolean;
  raw: RawPack | undefined;
}

interface IndexFile {
  readonly version: 1;
  readonly sources: readonly ImportSource[];
}

export class ImportManager {
  readonly #o: ImportManagerOptions;
  readonly #path: typeof posix;
  #entries: Entry[] = [];
  #issues: PackIssue[] = [];

  constructor(options: ImportManagerOptions) {
    this.#o = options;
    this.#path = options.platform === 'win' ? win32 : posix;
  }

  /** Issues from the last `packs()` call, for the pack status view. */
  get issues(): readonly PackIssue[] {
    return this.#issues;
  }

  async load(): Promise<void> {
    const manual = await this.#readIndex();
    this.#entries = [
      ...this.#o.autoSources.map((s) => ({ ...s, auto: true, raw: undefined })),
      ...manual.map((s) => ({ ...s, auto: false, raw: undefined })),
    ];
    for (const entry of this.#entries) {
      entry.raw = (await this.#importFrom(entry)) ?? (entry.auto ? undefined : await this.#readCache(entry));
    }
  }

  /** Validated packs for the "imported" layer, in source order. */
  packs(): Pack[] {
    const issues: PackIssue[] = [];
    const packs: Pack[] = [];
    for (const entry of this.#entries) {
      if (!entry.raw || entry.raw.bindings.length === 0) continue;
      const parsed = parsePack(entry.raw, 'imported');
      issues.push(...parsed.issues);
      if (parsed.pack) packs.push(parsed.pack);
    }
    this.#issues = issues;
    return packs;
  }

  /** Files to watch for changes (including auto sources that don't exist yet). */
  watchedPaths(): string[] {
    return this.#entries.map((e) => e.path);
  }

  /** Re-read a watched source after it changed. True if it is one of ours. */
  async refresh(path: string): Promise<boolean> {
    const entry = this.#entries.find((e) => e.path === path);
    if (!entry) return false;
    const raw = await this.#importFrom(entry);
    if (raw || entry.auto) entry.raw = raw;
    if (raw && !entry.auto) await this.#writeCache(entry, raw);
    return true;
  }

  /** Import a file picked by the user. */
  async importFile(path: string): Promise<ImportOutcome> {
    const name = this.#path.basename(path);
    const text = await this.#o.io.readText(path);
    if (text === undefined) return { ok: false, message: `Couldn't read ${path}.` };
    const format = detectFormat(name, text);
    if (!format) {
      return {
        ok: false,
        message: `nKeys doesn't recognise ${name}. Supported: VS Code keybindings.json and Blender keymap exports (.py).`,
      };
    }
    const result = runImporter(format, text, this.#o.platform, this.#o.knownIds(APP_FOR_FORMAT[format]));
    if ('unsupported' in result) return { ok: false, message: result.unsupported };
    if (result.pack.bindings.length === 0) {
      const why = result.issues[0]?.message;
      return { ok: false, message: `Found no shortcuts in ${name}.${why ? ` ${why}` : ''}` };
    }

    const entry: Entry = { format, path, auto: false, raw: result.pack };
    // One hand-picked source per app and format: a new import replaces the old one.
    this.#entries = this.#entries.filter((e) => e.auto || !(e.format === format && APP_FOR_FORMAT[e.format] === APP_FOR_FORMAT[format]));
    this.#entries.push(entry);
    await this.#writeCache(entry, result.pack);
    await this.#writeIndex();
    return { ok: true, appName: result.pack.app.name, count: result.pack.bindings.length, issues: result.issues.map((i) => `${i.where}: ${i.message}`) };
  }

  async #importFrom(source: ImportSource): Promise<RawPack | undefined> {
    const text = await this.#o.io.readText(source.path);
    if (text === undefined) return undefined;
    const result = runImporter(source.format, text, this.#o.platform, this.#o.knownIds(APP_FOR_FORMAT[source.format]));
    return 'unsupported' in result ? undefined : result.pack;
  }

  #cachePath(entry: ImportSource): string {
    return this.#path.join(this.#o.dir, `${APP_FOR_FORMAT[entry.format]}.${entry.format}.json`);
  }

  async #readCache(entry: ImportSource): Promise<RawPack | undefined> {
    const text = await this.#o.io.readText(this.#cachePath(entry));
    try {
      return text === undefined ? undefined : (JSON.parse(text) as RawPack);
    } catch {
      return undefined;
    }
  }

  async #writeCache(entry: ImportSource, raw: RawPack): Promise<void> {
    await this.#o.io.writeText(this.#cachePath(entry), JSON.stringify(raw, null, 2));
  }

  async #readIndex(): Promise<ImportSource[]> {
    const text = await this.#o.io.readText(this.#path.join(this.#o.dir, 'imports.json'));
    if (text === undefined) return [];
    try {
      const index = JSON.parse(text) as Partial<IndexFile>;
      return Array.isArray(index.sources)
        ? index.sources.filter((s): s is ImportSource => typeof s?.path === 'string' && (s.format === 'vscode' || s.format === 'blender'))
        : [];
    } catch {
      return [];
    }
  }

  async #writeIndex(): Promise<void> {
    const index: IndexFile = { version: 1, sources: this.#entries.filter((e) => !e.auto).map(({ format, path }) => ({ format, path })) };
    await this.#o.io.writeText(this.#path.join(this.#o.dir, 'imports.json'), JSON.stringify(index, null, 2));
  }
}
