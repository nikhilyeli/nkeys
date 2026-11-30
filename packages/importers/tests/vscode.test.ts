import { loadBundledPacks, mergePacks, parsePack } from '@nkeys/catalog';
import { ShortcutLookup, parseCombo } from '@nkeys/core';
import { describe, expect, it } from 'vitest';
import { humanizeCommand, importVSCodeKeybindings } from '../src/vscode.ts';
import winFile from './fixtures/vscode/keybindings.json?raw';
import macFile from './fixtures/vscode/keybindings.mac.json?raw';

const bindings = (r: ReturnType<typeof importVSCodeKeybindings>) => r.pack.bindings as unknown as Record<string, unknown>[];

describe('importVSCodeKeybindings', () => {
  const win = importVSCodeKeybindings(winFile, 'win');

  it('produces an imported VS Code pack', () => {
    expect(win.pack.app).toEqual({ id: 'microsoft.vscode', name: 'Visual Studio Code' });
    expect(win.pack.schema).toBe(1);
  });

  it('reads JSONC (comments, trailing commas) and maps keys to platform notation', () => {
    expect(bindings(win)).toContainEqual({
      id: 'workbench.action.showCommands',
      action: 'Show Commands',
      keys: { win: 'Ctrl+Alt+P' },
      keysOnly: true,
    });
    expect(bindings(win)).toContainEqual(expect.objectContaining({ id: 'editor.action.duplicateSelection', keys: { win: 'Alt+Shift+D' } }));
    expect(bindings(win)).toContainEqual(expect.objectContaining({ id: 'workbench.action.debug.start', keys: { win: 'F5' } }));
    expect(bindings(win)).toContainEqual(expect.objectContaining({ id: 'editor.action.fontZoomIn', keys: { win: 'Ctrl+NumpadAdd' } }));
    expect(bindings(win)).toContainEqual(expect.objectContaining({ id: 'workbench.view.explorer', keys: { win: 'Win+E' } }));
  });

  it('gives a second key for the same command its own id', () => {
    const terminal = bindings(win).filter((b) => String(b['id']).startsWith('workbench.action.terminal.toggleTerminal'));
    expect(terminal.map((b) => [b['id'], b['keys']])).toEqual([
      ['workbench.action.terminal.toggleTerminal', { win: 'Ctrl+Shift+Backquote' }],
      ['workbench.action.terminal.toggleTerminal#2', { win: 'Ctrl+Backquote' }],
    ]);
  });

  it('turns an unbinding into a removal, unless the command is bound again', () => {
    expect(bindings(win)).toContainEqual({ id: 'workbench.action.quickOpen', remove: true });
    expect(bindings(win)).not.toContainEqual({ id: 'workbench.action.showCommands', remove: true });
  });

  it('skips chords and unknown keys with an issue each', () => {
    expect(win.issues.map((i) => i.message)).toEqual([
      expect.stringMatching(/chord.*ctrl\+k ctrl\+t/i),
      expect.stringMatching(/unknown key.*oem_8/i),
    ]);
    expect(bindings(win).some((b) => b['id'] === 'workbench.action.selectTheme')).toBe(false);
  });

  it('uses macOS notation for a Mac file', () => {
    const mac = importVSCodeKeybindings(macFile, 'mac');
    expect(bindings(mac)).toEqual([
      { id: 'workbench.action.showCommands', action: 'Show Commands', keys: { mac: 'Option+Cmd+P' }, keysOnly: true },
      { id: 'workbench.action.terminal.toggleTerminal', action: 'Toggle Terminal', keys: { mac: 'Ctrl+Backquote' }, keysOnly: true },
      { id: 'workbench.action.toggleFullScreen', action: 'Toggle Full Screen', keys: { mac: 'Ctrl+Cmd+F' }, keysOnly: true },
    ]);
  });

  it('reports a file that is not a keybindings array', () => {
    const bad = importVSCodeKeybindings('{ "key": 1 }', 'win');
    expect(bad.pack.bindings).toEqual([]);
    expect(bad.issues[0]?.where).toBe('file');
  });

  it('validates as a pack and overrides only this platform in the merged result', () => {
    const parsed = parsePack(win.pack, 'imported');
    expect(parsed.issues).toEqual([]);
    const bundled = loadBundledPacks().packs.find((p) => p.app.id === 'microsoft.vscode');
    if (!bundled || !parsed.pack) throw new Error('missing pack');
    const lookup = new ShortcutLookup(mergePacks([bundled, parsed.pack]).bindings);
    // Windows: the palette moved to Ctrl+Alt+P and keeps the bundled name
    expect(lookup.find(parseCombo('Mod+Alt+P', 'neutral'), 'win')?.binding.action).toBe('Show Command Palette');
    expect(lookup.find(parseCombo('Mod+Shift+P', 'neutral'), 'win')).toBeUndefined();
    // macOS keeps the bundled keys
    expect(lookup.find(parseCombo('Mod+Shift+P', 'neutral'), 'mac')?.binding.action).toBe('Show Command Palette');
    // Quick Open was unbound
    expect(lookup.find(parseCombo('Mod+P', 'neutral'), 'win')).toBeUndefined();
  });
});

describe('humanizeCommand', () => {
  it('turns a command id into a readable name', () => {
    expect(humanizeCommand('workbench.action.showCommands')).toBe('Show Commands');
    expect(humanizeCommand('editor.action.commentLine')).toBe('Comment Line');
    expect(humanizeCommand('workbench.action.toggleFullScreen')).toBe('Toggle Full Screen');
    expect(humanizeCommand('mesh.loopcut_slide')).toBe('Loopcut Slide');
    expect(humanizeCommand('cursorUndo')).toBe('Cursor Undo');
  });
});
