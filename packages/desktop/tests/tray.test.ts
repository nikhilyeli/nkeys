import { describe, expect, it, vi } from 'vitest';
import { trayIconBitmap } from '../src/main/trayIcon.ts';
import { trayMenuTemplate, type TrayState } from '../src/main/trayMenu.ts';

const packs = [
  { id: 'adobe.photoshop', name: 'Adobe Photoshop', draft: false },
  { id: 'microsoft.vscode', name: 'Visual Studio Code', draft: true },
];

const state = (over: Partial<TrayState> = {}): TrayState => ({
  mode: 'live',
  choice: { mode: 'auto' },
  packs,
  status: 'Listening',
  activeAppName: 'Adobe Photoshop',
  displayMode: 'shortcuts',
  theme: 'auto',
  accent: 'blue',
  ...over,
});

const actions = () => ({
  choose: vi.fn(),
  quit: vi.fn(),
  importFile: vi.fn(),
  openManager: vi.fn(),
  openAppearance: vi.fn(),
  openFolder: vi.fn(),
  setDisplayMode: vi.fn(),
  setTheme: vi.fn(),
  setAccent: vi.fn(),
  checkCatalog: vi.fn(),
  setCatalogEnabled: vi.fn(),
  togglePause: vi.fn(),
  restartHook: vi.fn(),
});
type Item = ReturnType<typeof trayMenuTemplate>[number];
const find = (items: readonly Item[], label: string): Item | undefined => items.find((i) => i.label === label);
const packMenu = (items: readonly Item[]) => (find(items, 'Shortcut pack')?.submenu ?? []) as Item[];

describe('trayMenuTemplate', () => {
  it('shows the status and which pack is labelling shortcuts', () => {
    const items = trayMenuTemplate(state(), actions());
    expect(items.map((i) => i.label ?? i.type)).toEqual([
      'nKeys — Listening',
      'Labels: Adobe Photoshop',
      'separator',
      'Pause nKeys',
      'Shortcut pack',
      'Shortcuts…',
      'Appearance…',
      'Import shortcuts…',
      'Open shortcuts folder',
      'Shortcut updates',
      'Show',
      'Theme',
      'separator',
      'Restart keyboard hook',
      'Quit nKeys',
    ]);
    expect(items[0]?.enabled).toBe(false);
  });

  it('says when shortcuts show keycaps only', () => {
    expect(trayMenuTemplate(state({ activeAppName: undefined }), actions())[1]?.label).toBe('Labels: none (keycaps only)');
  });

  it('offers automatic, each pack (drafts marked) and none, as radio items', () => {
    const sub = packMenu(trayMenuTemplate(state(), actions()));
    expect(sub.map((i) => i.label ?? i.type)).toEqual([
      'Automatic (focused app)',
      'separator',
      'Adobe Photoshop',
      'Visual Studio Code (draft)',
      'separator',
      'None (keycaps only)',
    ]);
    expect(sub.filter((i) => i.type === 'radio').every((i) => i.type === 'radio')).toBe(true);
    expect(sub.find((i) => i.checked)?.label).toBe('Automatic (focused app)');
  });

  it('checks the pinned pack', () => {
    const sub = packMenu(trayMenuTemplate(state({ choice: { mode: 'pinned', packId: 'microsoft.vscode' } }), actions()));
    expect(sub.filter((i) => i.checked).map((i) => i.label)).toEqual(['Visual Studio Code (draft)']);
    const none = packMenu(trayMenuTemplate(state({ choice: { mode: 'pinned', packId: null } }), actions()));
    expect(none.filter((i) => i.checked).map((i) => i.label)).toEqual(['None (keycaps only)']);
  });

  it('menu clicks call the matching action', () => {
    const a = actions();
    const items = trayMenuTemplate(state(), a);
    const sub = packMenu(items);
    const click = (i: Item | undefined) => (i?.click as (() => void) | undefined)?.();
    click(find(sub, 'Visual Studio Code (draft)'));
    click(find(sub, 'None (keycaps only)'));
    click(find(sub, 'Automatic (focused app)'));
    click(find(items, 'Import shortcuts…'));
    click(find(items, 'Shortcuts…'));
    click(find(items, 'Appearance…'));
    click(find(items, 'Open shortcuts folder'));
    click(find(items, 'Quit nKeys'));
    expect(a.choose.mock.calls).toEqual([
      [{ mode: 'pinned', packId: 'microsoft.vscode' }],
      [{ mode: 'pinned', packId: null }],
      [{ mode: 'auto' }],
    ]);
    expect(a.importFile).toHaveBeenCalledOnce();
    expect(a.openManager).toHaveBeenCalledOnce();
    expect(a.openAppearance).toHaveBeenCalledOnce();
    expect(a.openFolder).toHaveBeenCalledOnce();
    expect(a.quit).toHaveBeenCalledOnce();
  });

  it('Show offers shortcuts only (default) or every key press (D22)', () => {
    const a = actions();
    const show = (find(trayMenuTemplate(state(), a), 'Show')?.submenu ?? []) as Item[];
    expect(show.map((i) => [i.label, i.checked])).toEqual([
      ['Shortcuts only', true],
      ['Every key press', false],
    ]);
    (show[1]?.click as () => void)();
    expect(a.setDisplayMode).toHaveBeenCalledWith('all');
  });

  it('Theme offers match-system (default), light, dark and colour presets (D15)', () => {
    const a = actions();
    const theme = (find(trayMenuTemplate(state({ accent: 'green' }), a), 'Theme')?.submenu ?? []) as Item[];
    expect(theme.map((i) => i.label ?? i.type)).toEqual([
      'Match system',
      'Light',
      'Dark',
      'separator',
      'Blue',
      'Violet',
      'Green',
      'Amber',
      'Rose',
      'Graphite',
    ]);
    expect(theme.filter((i) => i.checked).map((i) => i.label)).toEqual(['Match system', 'Green']);
    (find(theme, 'Dark')?.click as () => void)();
    (find(theme, 'Rose')?.click as () => void)();
    expect(a.setTheme).toHaveBeenCalledWith('dark');
    expect(a.setAccent).toHaveBeenCalledWith('rose');
  });

  it('Shortcut updates shows the catalog version and offers check now and weekly checks (D10)', () => {
    const a = actions();
    const items = trayMenuTemplate(state({ catalog: { enabled: true, version: '2026.11.30', status: 'Up to date' } }), a);
    const sub = (find(items, 'Shortcut updates')?.submenu ?? []) as Item[];
    expect(sub.map((i) => i.label ?? i.type)).toEqual(['Catalog: 2026.11.30', 'Up to date', 'separator', 'Check now', 'Check weekly']);
    expect(find(sub, 'Check weekly')?.checked).toBe(true);
    (find(sub, 'Check now')?.click as () => void)();
    (find(sub, 'Check weekly')?.click as () => void)();
    expect(a.checkCatalog).toHaveBeenCalledOnce();
    expect(a.setCatalogEnabled).toHaveBeenCalledWith(false);
  });

  it('Pause is a checkbox showing the hotkey; Restart keyboard hook calls its action (phase 9)', () => {
    const a = actions();
    const items = trayMenuTemplate(state({ paused: true }), a);
    const pause = find(items, 'Pause nKeys');
    expect(pause).toMatchObject({ type: 'checkbox', checked: true, accelerator: 'Ctrl+Alt+Shift+F12', registerAccelerator: false });
    (pause?.click as () => void)();
    (find(items, 'Restart keyboard hook')?.click as () => void)();
    expect(a.togglePause).toHaveBeenCalledOnce();
    expect(a.restartHook).toHaveBeenCalledOnce();
  });

  it('demo mode has no pack picker', () => {
    const items = trayMenuTemplate(state({ mode: 'demo', status: 'Demo' }), actions());
    expect(find(items, 'Shortcut pack')).toBeUndefined();
    expect(find(items, 'Import shortcuts…')).toBeUndefined();
    expect(find(items, 'Theme')).toBeDefined();
    expect(find(items, 'Quit nKeys')).toBeDefined();
  });
});

describe('trayIconBitmap', () => {
  it('is a BGRA square with a transparent centre and an opaque outline', () => {
    const size = 32;
    const buf = trayIconBitmap(size, [90, 169, 255]);
    expect(buf.length).toBe(size * size * 4);
    const alpha = (x: number, y: number) => buf[(y * size + x) * 4 + 3];
    expect(alpha(0, 0)).toBe(0); // rounded corner
    expect(alpha(size / 2, 2)).toBe(255); // top edge
    expect(alpha(size / 2, 9)).toBe(0); // inside
    expect(alpha(Math.round(size * 0.34), Math.round(size * 0.5))).toBe(255); // left stem of the N
    // blue channel first (BGRA)
    expect(buf[(2 * size + size / 2) * 4]).toBe(255);
  });
});
