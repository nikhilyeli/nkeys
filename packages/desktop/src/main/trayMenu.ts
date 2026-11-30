import type { DisplayMode } from '@nkeys/core';
import type { MenuItemConstructorOptions } from 'electron';
import { ACCENTS, type Accent, type Theme } from '../shared/config';
import type { PackChoice } from './packSelector';

/** Pure tray menu template. Pause, display picker and settings join it in phase 9. */

export interface TrayPack {
  readonly id: string;
  readonly name: string;
  readonly draft: boolean;
}

export interface TrayState {
  readonly mode: 'live' | 'demo';
  readonly choice: PackChoice;
  readonly packs: readonly TrayPack[];
  /** Short status, e.g. "Listening", "Waiting for permission", "Demo". */
  readonly status: string;
  /** Name of the pack labelling shortcuts right now, if any. */
  readonly activeAppName?: string | undefined;
  readonly displayMode: DisplayMode;
  readonly theme: Theme;
  readonly accent: Accent;
  /** Online catalog (D10): installed version and last result. Live mode only. */
  readonly catalog?: { readonly enabled: boolean; readonly version: string | undefined; readonly status: string };
  /** Live mode: shortcuts are not shown while paused (tray or Ctrl+Alt+Shift+F12). */
  readonly paused?: boolean;
}

export interface TrayActions {
  choose(choice: PackChoice): void;
  /** Pick an app's own shortcut file (VS Code keybindings.json, Blender keymap export). */
  importFile(): void;
  /** Open the Shortcut Manager and library window. */
  openManager(): void;
  /** Open the Appearance tab (placement, size, transparency, colour, font). */
  openAppearance(): void;
  /** Open the user's shortcut folder in the file manager. */
  openFolder(): void;
  setDisplayMode(mode: DisplayMode): void;
  setTheme(theme: Theme): void;
  setAccent(accent: Accent): void;
  checkCatalog(): void;
  togglePause(): void;
  /** Stop and start the keyboard hook (Windows can drop a hook silently). */
  restartHook(): void;
  setCatalogEnabled(enabled: boolean): void;
  quit(): void;
}

function isChosen(choice: PackChoice, packId: string | null | 'auto'): boolean {
  return packId === 'auto' ? choice.mode === 'auto' : choice.mode === 'pinned' && choice.packId === packId;
}

export function trayMenuTemplate(state: TrayState, actions: TrayActions): MenuItemConstructorOptions[] {
  const header: MenuItemConstructorOptions[] = [
    { label: `nKeys — ${state.status}`, enabled: false },
    { label: `Labels: ${state.activeAppName ?? 'none (keycaps only)'}`, enabled: false },
    { type: 'separator' },
  ];
  const quit: MenuItemConstructorOptions = { label: 'Quit nKeys', click: () => actions.quit() };
  const radio = (label: string, checked: boolean, click: () => void): MenuItemConstructorOptions => ({ label, type: 'radio', checked, click });
  const capitalise = (s: string): string => s[0]?.toUpperCase() + s.slice(1);
  const themeMenu: MenuItemConstructorOptions = {
    label: 'Theme',
    submenu: [
      radio('Match system', state.theme === 'auto', () => actions.setTheme('auto')),
      radio('Light', state.theme === 'light', () => actions.setTheme('light')),
      radio('Dark', state.theme === 'dark', () => actions.setTheme('dark')),
      { type: 'separator' },
      ...ACCENTS.map((a) => radio(capitalise(a), state.accent === a, () => actions.setAccent(a))),
    ],
  };
  if (state.mode === 'demo') return [...header, themeMenu, { type: 'separator' }, quit];

  const showMenu: MenuItemConstructorOptions = {
    label: 'Show',
    submenu: [
      radio('Shortcuts only', state.displayMode === 'shortcuts', () => actions.setDisplayMode('shortcuts')),
      radio('Every key press', state.displayMode === 'all', () => actions.setDisplayMode('all')),
    ],
  };

  const packItems: MenuItemConstructorOptions[] = [
    {
      label: 'Automatic (focused app)',
      type: 'radio',
      checked: isChosen(state.choice, 'auto'),
      click: () => actions.choose({ mode: 'auto' }),
    },
    { type: 'separator' },
    ...state.packs.map(
      (p): MenuItemConstructorOptions => ({
        label: p.draft ? `${p.name} (draft)` : p.name,
        type: 'radio',
        checked: isChosen(state.choice, p.id),
        click: () => actions.choose({ mode: 'pinned', packId: p.id }),
      }),
    ),
    { type: 'separator' },
    {
      label: 'None (keycaps only)',
      type: 'radio',
      checked: isChosen(state.choice, null),
      click: () => actions.choose({ mode: 'pinned', packId: null }),
    },
  ];

  return [
    ...header,
    {
      label: 'Pause nKeys',
      type: 'checkbox',
      checked: state.paused === true,
      accelerator: 'Ctrl+Alt+Shift+F12',
      registerAccelerator: false,
      click: () => actions.togglePause(),
    },
    { label: 'Shortcut pack', submenu: packItems },
    { label: 'Shortcuts…', click: () => actions.openManager() },
    { label: 'Appearance…', click: () => actions.openAppearance() },
    { label: 'Import shortcuts…', click: () => actions.importFile() },
    { label: 'Open shortcuts folder', click: () => actions.openFolder() },
    {
      label: 'Shortcut updates',
      submenu: [
        { label: `Catalog: ${state.catalog?.version ?? 'not downloaded yet'}`, enabled: false },
        ...(state.catalog?.status ? [{ label: state.catalog.status, enabled: false }] : []),
        { type: 'separator' },
        { label: 'Check now', click: () => actions.checkCatalog() },
        {
          label: 'Check weekly',
          type: 'checkbox',
          checked: state.catalog?.enabled ?? true,
          click: () => actions.setCatalogEnabled(!(state.catalog?.enabled ?? true)),
        },
      ],
    },
    showMenu,
    themeMenu,
    { type: 'separator' },
    { label: 'Restart keyboard hook', click: () => actions.restartHook() },
    quit,
  ];
}
