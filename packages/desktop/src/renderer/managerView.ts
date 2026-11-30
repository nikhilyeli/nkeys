import { PLATFORMS, parseCombo, type Platform } from '@nkeys/core';
import type { SearchResult } from '../shared/managerSearch';
import type { ManagerApp, SourceLayer } from '../shared/managerTypes';

/** DOM helpers for the Shortcut Manager (D23, D24a). textContent only; nothing from data is parsed as markup. */

export const PLATFORM_TITLE: Record<Platform, string> = { win: 'Windows', mac: 'macOS', linux: 'Linux' };

const SOURCE_LABEL: Record<SourceLayer, string> = {
  bundled: 'Built-in',
  catalog: 'Catalog',
  imported: 'Imported',
  user: 'Yours',
};

function node<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Check each non-blank platform field in its own notation. Returns error messages by platform. */
export function validateKeys(keys: Partial<Record<Platform, string>>): Partial<Record<Platform, string>> {
  const errors: Partial<Record<Platform, string>> = {};
  for (const p of PLATFORMS) {
    const text = keys[p]?.trim();
    if (!text) continue;
    try {
      parseCombo(text, p);
    } catch (error) {
      errors[p] = error instanceof Error ? error.message : String(error);
    }
  }
  return errors;
}

/** Sidebar buttons: "All apps" then one per app, with shortcut counts. */
export function renderAppList(doc: Document, apps: readonly ManagerApp[], selected: string): HTMLButtonElement[] {
  const button = (id: string, name: string, count: number, draft: boolean): HTMLButtonElement => {
    const b = node(doc, 'button', 'app');
    b.type = 'button';
    b.dataset['app'] = id;
    b.append(node(doc, 'span', 'name', name));
    if (draft) b.append(node(doc, 'span', 'tag tag-draft', 'draft'));
    b.append(node(doc, 'span', 'count', String(count)));
    if (id === selected) b.setAttribute('aria-current', 'true');
    return b;
  };
  const total = apps.reduce((n, a) => n + a.bindings.length, 0);
  return [button('all', 'All apps', total, false), ...apps.map((a) => button(a.id, a.name, a.bindings.length, a.draft))];
}

function keycaps(doc: Document, keys: readonly string[] | null): HTMLElement {
  const cell = node(doc, 'td', 'keys');
  if (!keys) {
    cell.textContent = '—';
    return cell;
  }
  keys.forEach((k, i) => {
    if (i > 0) cell.append(node(doc, 'span', 'plus', '+'));
    cell.append(node(doc, 'kbd', 'cap', k));
  });
  return cell;
}

/** Table rows for search results; with `grouped`, a heading row precedes each app's shortcuts. */
export function renderRows(doc: Document, results: readonly SearchResult[], grouped: boolean): HTMLTableRowElement[] {
  const rows: HTMLTableRowElement[] = [];
  for (const { app, bindings } of results) {
    if (grouped) {
      const head = node(doc, 'tr', 'group');
      const cell = node(doc, 'th', '', app.name);
      cell.colSpan = 5;
      cell.scope = 'rowgroup';
      head.append(cell);
      rows.push(head);
    }
    for (const binding of bindings) {
      const row = node(doc, 'tr');
      row.dataset['app'] = app.id;
      row.dataset['index'] = String(app.bindings.indexOf(binding));
      row.tabIndex = 0;
      const name = node(doc, 'td', 'name');
      name.append(node(doc, 'span', 'action', binding.action));
      if (binding.hold) name.append(node(doc, 'span', 'tag tag-hold', 'hold'));
      row.append(name, ...PLATFORMS.map((p) => keycaps(doc, binding.columns[p])));
      const source = node(doc, 'td');
      source.append(node(doc, 'span', `source source-${binding.source}`, SOURCE_LABEL[binding.source]));
      row.append(source);
      rows.push(row);
    }
  }
  return rows;
}
