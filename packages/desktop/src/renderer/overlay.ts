import { DEFAULT_OVERLAY_CONFIG, sanitizeConfig, themeAttributes, type OverlayConfig } from '../shared/config';
import { CardStack } from './cards';

const params = new URLSearchParams(location.search);
// Screenshot mode only: a stand-in desktop behind the overlay.
if (params.get('backdrop') === '1') document.body.classList.add('backdrop');

function applyTheme(config: OverlayConfig): void {
  const { theme, accent, opacity } = themeAttributes(config);
  const root = document.documentElement;
  if (theme) root.dataset['theme'] = theme;
  else delete root.dataset['theme']; // auto: follow prefers-color-scheme
  root.dataset['accent'] = accent;
  root.style.setProperty('--card-alpha', opacity);
}

const stack = new CardStack(document, document.getElementById('stack') as HTMLElement, DEFAULT_OVERLAY_CONFIG);
applyTheme(DEFAULT_OVERLAY_CONFIG);
window.nkeys.onConfig((raw) => {
  const config = sanitizeConfig(raw);
  applyTheme(config);
  stack.setConfig(config);
});
window.nkeys.onBadge((badge) => stack.show(badge));
