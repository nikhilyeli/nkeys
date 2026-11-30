import { watch, type FSWatcher } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import type { ImportIo } from './imports';

/** Real file access for imports. Writes go to a temp file first, then rename, so a crash never leaves half a file. */
export const nodeIo: ImportIo = {
  readText: (path) => readFile(path, 'utf8').catch(() => undefined),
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
