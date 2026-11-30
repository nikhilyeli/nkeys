import { watch, type FSWatcher } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import type { CatalogIo } from './catalogUpdater';
import type { UserPackIo } from './userPacks';

/** Real file access for imports. Writes go to a temp file first, then rename, so a crash never leaves half a file. */
export const nodeIo: UserPackIo & CatalogIo = {
  removeDir: (dir) => rm(dir, { recursive: true, force: true }),
  readText: (path) => readFile(path, 'utf8').catch(() => undefined),
  async listJson(dir) {
    const names = await readdir(dir).catch(() => [] as string[]);
    return names.filter((n) => n.toLowerCase().endsWith('.json')).sort().map((n) => `${dir}/${n}`);
  },
  async writeText(path, text) {
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    await writeFile(tmp, text, 'utf8');
    await rename(tmp, path);
  },
};

/**
 * Watches files by watching their folders (editors often save by replacing the file), debounced.
 * Folders that don't exist yet are skipped.
 */
export class FileWatcher {
  readonly #onChange: (path: string) => void;
  readonly #debounceMs: number;
  readonly #watchers = new Map<string, FSWatcher>();
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  #paths: string[] = [];

  constructor(onChange: (path: string) => void, debounceMs = 300) {
    this.#onChange = onChange;
    this.#debounceMs = debounceMs;
  }

  setPaths(paths: readonly string[]): void {
    this.#paths = [...paths];
    const dirs = new Set(this.#paths.map((p) => dirname(p)));
    for (const [dir, w] of this.#watchers) {
      if (!dirs.has(dir)) {
        w.close();
        this.#watchers.delete(dir);
      }
    }
    for (const dir of dirs) {
      if (this.#watchers.has(dir)) continue;
      try {
        const w = watch(dir, (_event, filename) => this.#changed(dir, filename ? String(filename) : null));
        w.on('error', () => {
          w.close();
          this.#watchers.delete(dir);
        });
        this.#watchers.set(dir, w);
      } catch {
        // Folder doesn't exist (e.g. VS Code not installed): nothing to watch.
      }
    }
  }

  close(): void {
    for (const w of this.#watchers.values()) w.close();
    this.#watchers.clear();
    for (const t of this.#timers.values()) clearTimeout(t);
    this.#timers.clear();
  }

  #changed(dir: string, filename: string | null): void {
    for (const path of this.#paths) {
      if (dirname(path) !== dir || (filename !== null && basename(path) !== filename)) continue;
      const pending = this.#timers.get(path);
      if (pending) clearTimeout(pending);
      this.#timers.set(
        path,
        setTimeout(() => {
          this.#timers.delete(path);
          this.#onChange(path);
        }, this.#debounceMs),
      );
    }
  }
}

/** Watches a whole folder for changes to .json files (the user's shortcut folder), debounced. Creates the folder. */
export class FolderWatcher {
  readonly #dir: string;
  readonly #onChange: () => void;
  readonly #debounceMs: number;
  #watcher: FSWatcher | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Writes nKeys makes itself are skipped once so a save doesn't trigger a reload loop. */
  #ignoreUntil = 0;

  constructor(dir: string, onChange: () => void, debounceMs = 300) {
    this.#dir = dir;
    this.#onChange = onChange;
    this.#debounceMs = debounceMs;
  }

  async start(): Promise<void> {
    await mkdir(this.#dir, { recursive: true });
    try {
      this.#watcher = watch(this.#dir, (_event, filename) => {
        if (filename !== null && !String(filename).toLowerCase().endsWith('.json')) return;
        if (Date.now() < this.#ignoreUntil) return;
        if (this.#timer) clearTimeout(this.#timer);
        this.#timer = setTimeout(() => this.#onChange(), this.#debounceMs);
      });
    } catch {
      // Watching isn't available; edits still apply on restart.
    }
  }

  /** Call right before nKeys writes into the folder itself. */
  ignoreOwnWrite(ms = 1_000): void {
    this.#ignoreUntil = Date.now() + ms;
  }

  close(): void {
    this.#watcher?.close();
    if (this.#timer) clearTimeout(this.#timer);
  }
}
