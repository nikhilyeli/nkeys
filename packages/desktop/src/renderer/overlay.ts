import { DEFAULT_OVERLAY_CONFIG, appearanceStyle, sanitizeConfig, themeAttributes, type OverlayConfig } from '../shared/config';
import { CardStack } from './cards';
import { MouseWidget } from './mouseWidget';

const params = new URLSearchParams(location.search);
// Screenshot mode only: a stand-in desktop behind the overlay.
const backdrop = params.get('backdrop');
if (backdrop) {
  document.body.classList.add('backdrop');
  if (backdrop === 'mac' || backdrop === 'linux') {
    document.body.classList.add(`backdrop-${backdrop}`);
    const label = document.createElement('div');
    label.className = 'backdrop-label';
    label.textContent = backdrop === 'mac' ? 'macOS' : 'Linux';
    document.body.append(label);
  }
}

function applyTheme(config: OverlayConfig): void {
  const { theme, accent, opacity } = themeAttributes(config);
  const root = document.documentElement;
  if (theme) root.dataset['theme'] = theme;
  else delete root.dataset['theme']; // auto: follow prefers-color-scheme
  root.dataset['accent'] = accent;
  root.style.setProperty('--card-alpha', opacity);
  // Placement, font and text colour (D25). Size is applied by the main process as page zoom.
  const look = appearanceStyle(config);
  root.dataset['position'] = look.position;
  for (const name of ['--custom-text']) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(look.vars)) root.style.setProperty(name, value);
}

const stack = new CardStack(document, document.getElementById('stack') as HTMLElement, DEFAULT_OVERLAY_CONFIG);
applyTheme(DEFAULT_OVERLAY_CONFIG);
const widget = new MouseWidget(document, document.body);
widget.setEnabled(DEFAULT_OVERLAY_CONFIG.mouseWidget);
window.nkeys.onConfig((raw) => {
  const config = sanitizeConfig(raw);
  applyTheme(config);
  stack.setConfig(config);
  widget.setEnabled(config.mouseWidget);
});
window.nkeys.onPointer((signal) => widget.signal(signal));
window.nkeys.onBadge((badge) => stack.show(badge));
