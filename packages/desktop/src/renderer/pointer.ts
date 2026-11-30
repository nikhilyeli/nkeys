import { DEFAULT_OVERLAY_CONFIG, sanitizeConfig, themeAttributes, type OverlayConfig } from '../shared/config';
import { Ring } from './ring';

/** The full-display, click-through window that draws the mouse ring at the pointer (D27). */

// Screenshot mode only: a stand-in desktop behind the ring.
if (new URLSearchParams(location.search).get('backdrop')) document.body.classList.add('backdrop');

function applyTheme(config: OverlayConfig): void {
  const { theme, accent } = themeAttributes(config);
  const root = document.documentElement;
  if (theme) root.dataset['theme'] = theme;
  else delete root.dataset['theme'];
  root.dataset['accent'] = accent;
  root.style.setProperty('--ring-scale', String(config.scale));
}

const ring = new Ring(document, document.getElementById('ring-root') as HTMLElement);
applyTheme(DEFAULT_OVERLAY_CONFIG);
ring.setMode(DEFAULT_OVERLAY_CONFIG.mouseRing);
window.nkeys.onConfig((raw) => {
  const config = sanitizeConfig(raw);
  applyTheme(config);
  ring.setMode(config.mouseRing);
});
window.nkeys.onPointer((signal) => ring.signal(signal));
window.nkeys.onPointerAt(({ x, y }) => ring.moveTo(x, y));
