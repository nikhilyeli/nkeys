import { describe, expect, it } from 'vitest';
import { ImportManager, defaultImportSources, type ImportIo } from '../src/main/imports.ts';

function memoryIo(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const io: ImportIo = {
    readText: async (p) => files.get(p),
    writeText: async (p, text) => {
      files.set(p, text);
    },
  };
  return { io, files };
}

const DIR = '/data/imported';
const VSCODE = '/home/me/.config/Code/User/keybindings.json';
const vscodeFile = (key: string) => JSON.stringify([{ key, command: 'workbench.action.showCommands' }]);
const BLENDER = `keyconfig_data = [("Object Mode", {}, {"items": [("transform.translate", {"type": 'G', "value": 'PRESS', "shift": True}, None)]})]`;

describe('defaultImportSources', () => {
  it('finds VS Code keybindings per platform', () => {
    expect(defaultImportSources('win', { APPDATA: 'C:\\Users\\me\\AppData\\Roaming' }, 'C:\\Users\\me')).toEqual([
      { format: 'vscode', path: 'C:\\Users\\me\\AppData\\Roaming\\Code\\User\\keybindings.json' },
    ]);
    expect(defaultImportSources('mac', {}, '/Users/me')).toEqual([
      { format: 'vscode', path: '/Users/me/Library/Application Support/Code/User/keybindings.json' },
    ]);
    expect(defaultImportSources('linux', {}, '/home/me')).toEqual([{ format: 'vscode', path: VSCODE }]);
    expect(defaultImportSources('linux', { XDG_CONFIG_HOME: '/cfg' }, '/home/me')[0]?.path).toBe('/cfg/Code/User/keybindings.json');
  });
});

describe('ImportManager', () => {
  const make = (io: ImportIo) =>
    new ImportManager({ dir: DIR, platform: 'linux', io, autoSources: [{ format: 'vscode', path: VSCODE }], knownIds: () => undefined });

  it('picks up the VS Code file automatically when it exists', async () => {
    const { io } = memoryIo({ [VSCODE]: vscodeFile('ctrl+alt+p') });
    const m = make(io);
    await m.load();
    expect(m.packs().map((p) => [p.app.id, p.bindings.length])).toEqual([['microsoft.vscode', 1]]);
    expect(m.watchedPaths()).toEqual([VSCODE]);
  });

  it('has no imported packs when nothing exists', async () => {
    const m = make(memoryIo().io);
    await m.load();
    expect(m.packs()).toEqual([]);
    expect(m.watchedPaths()).toEqual([VSCODE]); // still watched, so creating the file later is noticed
  });

  it('re-reads a source when it changes', async () => {
    const { io, files } = memoryIo({ [VSCODE]: vscodeFile('ctrl+alt+p') });
    const m = make(io);
    await m.load();
    files.set(VSCODE, vscodeFile('ctrl+alt+k'));
    expect(await m.refresh(VSCODE)).toBe(true);
    expect(m.packs()[0]?.bindings[0]).toMatchObject({ keys: { linux: 'Ctrl+Alt+K' } });
    expect(await m.refresh('/not/watched')).toBe(false);
  });

  it('imports a file by hand, remembers it, and caches a copy', async () => {
    const { io, files } = memoryIo({ '/tmp/my-keymap.py': BLENDER });
    const m = make(io);
    await m.load();
    const outcome = await m.importFile('/tmp/my-keymap.py');
    expect(outcome).toEqual({ ok: true, appName: 'Blender', count: 1, issues: [] });
    expect(m.packs().map((p) => p.app.id)).toEqual(['blender.blender']);
    expect(files.get(`${DIR}/imports.json`)).toContain('/tmp/my-keymap.py');
    expect(files.has(`${DIR}/blender.blender.blender.json`)).toBe(true);

    // After a restart, with the source file gone, the cached copy is used
    files.delete('/tmp/my-keymap.py');
    const again = make(io);
    await again.load();
    expect(again.packs().map((p) => p.app.id)).toEqual(['blender.blender']);
  });

  it('a new manual import for the same app and format replaces the old one', async () => {
    const { io } = memoryIo({ '/a/one.py': BLENDER, '/b/two.py': BLENDER });
    const m = make(io);
    await m.load();
    await m.importFile('/a/one.py');
    await m.importFile('/b/two.py');
    expect(m.watchedPaths()).toEqual([VSCODE, '/b/two.py']);
    expect(m.packs()).toHaveLength(1);
  });

  it('explains unsupported, unreadable or empty files', async () => {
    const { io } = memoryIo({
      '/x/summary.htm': '<html></html>',
      '/x/notes.txt': 'hello',
      '/x/empty.json': '[{ "key": "ctrl+k ctrl+t", "command": "workbench.action.selectTheme" }]',
    });
    const m = make(io);
    await m.load();
    expect(await m.importFile('/x/summary.htm')).toMatchObject({ ok: false, message: expect.stringMatching(/Photoshop/) });
    expect(await m.importFile('/x/notes.txt')).toMatchObject({ ok: false, message: expect.stringMatching(/recognise/) });
    expect(await m.importFile('/x/missing.json')).toMatchObject({ ok: false, message: expect.stringMatching(/read/) });
    expect(await m.importFile('/x/empty.json')).toMatchObject({ ok: false, message: expect.stringMatching(/no shortcuts/i) });
    expect(m.packs()).toEqual([]);
  });

  it('limits Blender imports to known operators when given', async () => {
    const { io } = memoryIo({ '/k.py': BLENDER });
    const m = new ImportManager({ dir: DIR, platform: 'win', io, autoSources: [], knownIds: () => new Set(['something.else']) });
    await m.load();
    expect(await m.importFile('/k.py')).toMatchObject({ ok: false });
  });
});
