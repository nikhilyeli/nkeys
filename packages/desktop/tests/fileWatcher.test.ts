import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileWatcher, nodeIo } from '../src/main/fileWatcher.ts';

describe('FileWatcher (real file system)', () => {
  let dir: string;
  let watcher: FileWatcher | undefined;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'nkeys-watch-'));
  });
  afterEach(async () => {
    watcher?.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('reports changes to a watched file, ignoring its neighbours', async () => {
    const file = join(dir, 'keybindings.json');
    await writeFile(file, '[]');
    const changes: string[] = [];
    watcher = new FileWatcher((p) => changes.push(p), 100);
    watcher.setPaths([file]);
    await new Promise((r) => setTimeout(r, 200));

    await writeFile(join(dir, 'other.json'), 'x');
    await writeFile(file, '[{"key":"ctrl+k","command":"a"}]');
    await writeFile(file, '[{"key":"ctrl+j","command":"a"}]');
    const deadline = Date.now() + 3_000;
    while (changes.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 300));

    // Debounced to one on Windows and Linux; macOS FSEvents may deliver a late, separate batch (a second
    // re-import is harmless), so only require that the edited file — and nothing else — was reported.
    expect(changes.length).toBeGreaterThanOrEqual(1);
    expect(new Set(changes)).toEqual(new Set([file]));
  });

  it('skips folders that do not exist', () => {
    watcher = new FileWatcher(() => {});
    expect(() => watcher?.setPaths([join(dir, 'missing', 'keybindings.json')])).not.toThrow();
  });
});

describe('nodeIo', () => {
  it('writes atomically (creating folders) and reads back; missing files read as undefined', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'nkeys-io-'));
    try {
      const file = join(dir, 'a', 'b', 'imports.json');
      await nodeIo.writeText(file, '{"version":1}');
      expect(await readFile(file, 'utf8')).toBe('{"version":1}');
      expect(await nodeIo.readText(file)).toBe('{"version":1}');
      expect(await nodeIo.readText(join(dir, 'nope.json'))).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
