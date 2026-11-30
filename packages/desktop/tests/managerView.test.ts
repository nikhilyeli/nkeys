// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { renderAppList, renderRows, validateKeys } from '../src/renderer/managerView.ts';
import type { ManagerApp } from '../src/shared/managerTypes.ts';

const app: ManagerApp = {
  id: 'adobe.photoshop',
  name: 'Adobe Photoshop',
  draft: false,
  bindings: [
    {
      id: 'layer.duplicate',
      action: 'Duplicate Layer',
      keys: { win: 'Ctrl+J', mac: 'Cmd+J', linux: 'Ctrl+J' },
      columns: { win: ['Ctrl', 'J'], mac: ['⌘', 'J'], linux: ['Ctrl', 'J'] },
      source: 'bundled',
      hold: false,
    },
    {
      id: 'view.hand',
      action: 'Hand <b>Tool</b>',
      keys: { win: 'Space' },
      columns: { win: ['Space'], mac: null, linux: null },
      source: 'user',
      hold: true,
    },
  ],
};
const figma: ManagerApp = { id: 'figma.figma', name: 'Figma', draft: true, bindings: [] };

describe('validateKeys', () => {
  it('reports bad keys per platform and ignores blanks', () => {
    expect(validateKeys({ win: 'Ctrl+J', mac: 'Cmd+Nope', linux: ' ' })).toEqual({ mac: expect.stringMatching(/Nope/) });
    expect(validateKeys({ win: 'Cmd+J' })).toEqual({ win: expect.stringMatching(/Cmd/) });
    expect(validateKeys({})).toEqual({});
  });
});

describe('renderAppList', () => {
  it('lists All apps first, then each app with its count, marking the selection and drafts', () => {
    const items = renderAppList(document, [app, figma], 'figma.figma');
    expect(items.map((b) => b.textContent)).toEqual(['All apps2', 'Adobe Photoshop2', 'Figmadraft0']);
    expect(items.map((b) => b.dataset['app'])).toEqual(['all', 'adobe.photoshop', 'figma.figma']);
    expect(items.filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.dataset['app'])).toEqual(['figma.figma']);
  });
});

describe('renderRows', () => {
  it('renders keycaps per platform, a dash where there is none, the source and hold', () => {
    const rows = renderRows(document, [{ app, bindings: app.bindings }], false);
    expect(rows).toHaveLength(2);
    const [dup, hand] = rows;
    expect([...(dup?.querySelectorAll('td:nth-child(3) kbd') ?? [])].map((k) => k.textContent)).toEqual(['⌘', 'J']);
    expect(dup?.querySelector('.source')?.textContent).toBe('Built-in');
    expect(hand?.querySelector('td:nth-child(3)')?.textContent).toBe('—');
    expect(hand?.querySelector('.source')?.textContent).toBe('Yours');
    expect(hand?.querySelector('.tag-hold')).not.toBeNull();
    expect(dup?.dataset['app']).toBe('adobe.photoshop');
    expect(dup?.dataset['index']).toBe('0');
  });

  it('treats names as text, never markup', () => {
    const [, hand] = renderRows(document, [{ app, bindings: app.bindings }], false);
    expect(hand?.querySelector('b')).toBeNull();
    expect(hand?.querySelector('.action')?.textContent).toBe('Hand <b>Tool</b>');
  });

  it('adds an app heading row per app when listing all apps', () => {
    const rows = renderRows(document, [{ app, bindings: app.bindings.slice(0, 1) }], true);
    expect(rows.map((r) => r.className)).toEqual(['group', '']);
    expect(rows[0]?.textContent).toBe('Adobe Photoshop');
  });
});
