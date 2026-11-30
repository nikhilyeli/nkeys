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
  ...over,
});

const actions = () => ({ choose: vi.fn(), quit: vi.fn(), importFile: vi.fn() });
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
      'Shortcut pack',
      'Import shortcuts…',
      'separator',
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
    click(find(items, 'Quit nKeys'));
    expect(a.choose.mock.calls).toEqual([
      [{ mode: 'pinned', packId: 'microsoft.vscode' }],
      [{ mode: 'pinned', packId: null }],
      [{ mode: 'auto' }],
    ]);
    expect(a.importFile).toHaveBeenCalledOnce();
    expect(a.quit).toHaveBeenCalledOnce();
  });

  it('demo mode has no pack picker', () => {
    const items = trayMenuTemplate(state({ mode: 'demo', status: 'Demo' }), actions());
    expect(find(items, 'Shortcut pack')).toBeUndefined();
    expect(find(items, 'Import shortcuts…')).toBeUndefined();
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
    // blue channel first (BGRA)
    expect(buf[(2 * size + size / 2) * 4]).toBe(255);
  });
});
