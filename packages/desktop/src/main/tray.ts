import { Menu, Tray, nativeImage } from 'electron';
import { trayIconBitmap } from './trayIcon';
import { trayMenuTemplate, type TrayActions, type TrayState } from './trayMenu';

const ICON_PX = 32; // drawn at 2x for a 16 pt tray icon

/** The tray icon and its menu: the only way to control a click-through overlay. */
export class AppTray {
  readonly #tray: Tray;

  constructor() {
    const mac = process.platform === 'darwin';
    const image = nativeImage.createFromBitmap(trayIconBitmap(ICON_PX, mac ? [0, 0, 0] : [90, 169, 255]), {
      width: ICON_PX,
      height: ICON_PX,
      scaleFactor: 2,
    });
    if (mac) image.setTemplateImage(true); // macOS tints template icons for light and dark menu bars
    this.#tray = new Tray(image);
    this.#tray.setToolTip('nKeys');
    // Windows and Linux open tray menus on right-click only; open on left-click too.
    if (!mac) this.#tray.on('click', () => this.#tray.popUpContextMenu());
  }

  update(state: TrayState, actions: TrayActions): void {
    this.#tray.setContextMenu(Menu.buildFromTemplate(trayMenuTemplate(state, actions)));
    this.#tray.setToolTip(`nKeys — ${state.status}${state.activeAppName ? ` (${state.activeAppName})` : ''}`);
  }

  destroy(): void {
    this.#tray.destroy();
  }
}
