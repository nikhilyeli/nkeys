import type { MenuItemConstructorOptions } from 'electron';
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
}

export interface TrayActions {
  choose(choice: PackChoice): void;
  /** Pick an app's own shortcut file (VS Code keybindings.json, Blender keymap export). */
  importFile(): void;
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
  if (state.mode === 'demo') return [...header, quit];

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
    { label: 'Shortcut pack', submenu: packItems },
    { label: 'Import shortcuts…', click: () => actions.importFile() },
    { type: 'separator' },
    quit,
  ];
}
