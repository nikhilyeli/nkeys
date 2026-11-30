import { DEFAULT_OVERLAY_CONFIG, sanitizeConfig } from '../shared/config';
import { CardStack } from './cards';

const params = new URLSearchParams(location.search);
// Screenshot mode only: a stand-in desktop behind the overlay.
if (params.get('backdrop') === '1') document.body.classList.add('backdrop');

const stack = new CardStack(document, document.getElementById('stack') as HTMLElement, DEFAULT_OVERLAY_CONFIG);
window.nkeys.onConfig((config) => stack.setConfig(sanitizeConfig(config)));
window.nkeys.onBadge((badge) => stack.show(badge));
