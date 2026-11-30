import type { NkeysManagerApi } from '../preload/managerApi';
import type { OverlayConfig } from '../shared/config';
import type { SettingsPatch, SettingsView } from '../shared/managerTypes';

/** Appearance tab (D25): placement, size, transparency, font and colours. Every change is validated again in main. */

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const DEFAULT_TEXT = '#f2f4f8';

export function initAppearance(api: NkeysManagerApi): { refresh(): Promise<void> } {
  const el = {
    positions: $<HTMLElement>('positions'),
    display: $<HTMLSelectElement>('a-display'),
    offsetX: $<HTMLInputElement>('a-offsetX'),
    offsetY: $<HTMLInputElement>('a-offsetY'),
    scale: $<HTMLInputElement>('a-scale'),
    opacity: $<HTMLInputElement>('a-opacity'),
    fontFamily: $<HTMLSelectElement>('a-fontFamily'),
    customFontField: $<HTMLElement>('custom-font-field'),
    customFont: $<HTMLInputElement>('a-customFont'),
    fontWeight: $<HTMLSelectElement>('a-fontWeight'),
    italic: $<HTMLInputElement>('a-italic'),
    theme: $<HTMLElement>('a-theme'),
    accent: $<HTMLElement>('a-accent'),
    customText: $<HTMLInputElement>('a-customText'),
    textColor: $<HTMLInputElement>('a-textColor'),
    displayMode: $<HTMLElement>('a-displayMode'),
    mouseRing: $<HTMLElement>('a-mouseRing'),
    mouseWidget: $<HTMLInputElement>('a-mouseWidget'),
    sample: $<HTMLButtonElement>('a-sample'),
    reset: $<HTMLButtonElement>('a-reset'),
  };
  const out = (id: string, text: string): void => {
    $<HTMLOutputElement>(`o-${id}`).textContent = text;
  };

  let lastSample = 0;
  const preview = (): void => {
    if (Date.now() - lastSample < 1_500) return;
    lastSample = Date.now();
    void api.sample();
  };

  const press = (group: HTMLElement, attr: string, value: string): void => {
    for (const b of group.querySelectorAll<HTMLButtonElement>(`button[data-${attr}]`)) {
      const on = b.dataset[attr] === value;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(on));
    }
  };

  function render(view: SettingsView): void {
    const o = view.overlay;
    press(el.positions, 'position', o.position);
    const options = [new Option('Primary display', ''), ...view.displays.map((d) => new Option(d.label, String(d.id)))];
    el.display.replaceChildren(...options);
    el.display.value = o.displayId === null ? '' : String(o.displayId);
    el.offsetX.value = String(o.offsetX);
    el.offsetY.value = String(o.offsetY);
    out('offsetX', `${o.offsetX} px`);
    out('offsetY', `${o.offsetY} px`);
    el.scale.value = String(Math.round(o.scale * 100));
    out('scale', `${Math.round(o.scale * 100)}%`);
    el.opacity.value = String(Math.round(o.opacity * 100));
    out('opacity', `${Math.round(o.opacity * 100)}%`);
    el.fontFamily.value = o.fontFamily;
    el.customFontField.hidden = o.fontFamily !== 'custom';
    if (document.activeElement !== el.customFont) el.customFont.value = o.customFont;
    el.fontWeight.value = String(o.fontWeight);
    el.italic.checked = o.italic;
    press(el.theme, 'theme', o.theme);
    press(el.accent, 'accent', o.accent);
    el.customText.checked = o.textColor !== '';
    el.textColor.disabled = o.textColor === '';
    el.textColor.value = o.textColor || DEFAULT_TEXT;
    press(el.displayMode, 'mode', view.displayMode);
    press(el.mouseRing, 'ring', o.mouseRing);
    el.mouseWidget.checked = o.mouseWidget;
  }

  async function send(patch: SettingsPatch, showSample = true): Promise<void> {
    render(await api.updateSettings(patch));
    if (showSample) preview();
  }
  const overlay = (patch: Partial<OverlayConfig>): void => void send({ overlay: patch });

  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const debounced = (key: string, ms: number, fn: () => void): void => {
    const t = timers.get(key);
    if (t) clearTimeout(t);
    timers.set(key, setTimeout(fn, ms));
  };

  el.positions.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-position]');
    if (b?.dataset['position']) overlay({ position: b.dataset['position'] as OverlayConfig['position'] });
  });
  el.display.addEventListener('change', () => overlay({ displayId: el.display.value === '' ? null : Number(el.display.value) }));

  const slider = (input: HTMLInputElement, id: string, label: (v: number) => string, patch: (v: number) => Partial<OverlayConfig>): void => {
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out(id, label(v));
      debounced(id, 120, () => overlay(patch(v)));
    });
  };
  slider(el.offsetX, 'offsetX', (v) => `${v} px`, (v) => ({ offsetX: v }));
  slider(el.offsetY, 'offsetY', (v) => `${v} px`, (v) => ({ offsetY: v }));
  slider(el.scale, 'scale', (v) => `${v}%`, (v) => ({ scale: v / 100 }));
  slider(el.opacity, 'opacity', (v) => `${v}%`, (v) => ({ opacity: v / 100 }));

  el.fontFamily.addEventListener('change', () => overlay({ fontFamily: el.fontFamily.value as OverlayConfig['fontFamily'] }));
  el.customFont.addEventListener('input', () => debounced('font', 400, () => overlay({ customFont: el.customFont.value.trim() })));
  el.fontWeight.addEventListener('change', () => overlay({ fontWeight: Number(el.fontWeight.value) as OverlayConfig['fontWeight'] }));
  el.italic.addEventListener('change', () => overlay({ italic: el.italic.checked }));

  el.theme.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-theme]');
    if (b?.dataset['theme']) overlay({ theme: b.dataset['theme'] as OverlayConfig['theme'] });
  });
  el.accent.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-accent]');
    if (b?.dataset['accent']) overlay({ accent: b.dataset['accent'] as OverlayConfig['accent'] });
  });
  el.customText.addEventListener('change', () => overlay({ textColor: el.customText.checked ? el.textColor.value || DEFAULT_TEXT : '' }));
  el.textColor.addEventListener('input', () => debounced('color', 150, () => overlay({ textColor: el.textColor.value })));

  el.displayMode.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-mode]');
    if (b?.dataset['mode']) void send({ displayMode: b.dataset['mode'] as 'shortcuts' | 'all' }, false);
  });

  el.mouseRing.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-ring]');
    if (b?.dataset['ring']) void send({ overlay: { mouseRing: b.dataset['ring'] as OverlayConfig['mouseRing'] } }, false);
  });
  el.mouseWidget.addEventListener('change', () => void send({ overlay: { mouseWidget: el.mouseWidget.checked } }, false));

  el.sample.addEventListener('click', () => {
    lastSample = Date.now();
    void api.sample();
  });
  el.reset.addEventListener('click', () => {
    void api.resetAppearance().then((view) => {
      render(view);
      preview();
    });
  });

  return {
    async refresh() {
      render(await api.settings());
    },
  };
}
