import { PLATFORMS, type Platform } from '@nkeys/core';
import { comboTextFromEvent } from '../shared/keyCapture';
import { searchApps } from '../shared/managerSearch';
import type { BindingEdit, ManagerApp, ManagerBinding } from '../shared/managerTypes';
import { initAppearance } from './appearance';
import { renderAppList, renderRows, validateKeys } from './managerView';

/** Shortcut Manager and library (D23, D24a): browse, search and edit every app's shortcuts. */

const api = window.nkeysManager;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const els = {
  search: $<HTMLInputElement>('search'),
  folder: $<HTMLButtonElement>('folder'),
  apps: $<HTMLElement>('apps'),
  title: $<HTMLElement>('title'),
  count: $<HTMLElement>('count'),
  add: $<HTMLButtonElement>('add'),
  rows: $<HTMLTableSectionElement>('rows'),
  empty: $<HTMLElement>('empty'),
  editor: $<HTMLElement>('editor'),
  editorTitle: $<HTMLElement>('editor-title'),
  editorApp: $<HTMLElement>('editor-app'),
  action: $<HTMLInputElement>('f-action'),
  hold: $<HTMLInputElement>('f-hold'),
  formError: $<HTMLElement>('e-form'),
  save: $<HTMLButtonElement>('save'),
  cancel: $<HTMLButtonElement>('cancel'),
  reset: $<HTMLButtonElement>('reset'),
  remove: $<HTMLButtonElement>('remove'),
};
const keyInput = (p: Platform): HTMLInputElement => $<HTMLInputElement>(`f-${p}`);
const keyError = (p: Platform): HTMLElement => $<HTMLElement>(`e-${p}`);
const recordButton = (p: Platform): HTMLButtonElement => document.querySelector(`[data-record="${p}"]`) as HTMLButtonElement;

let apps: ManagerApp[] = [];
let selected = 'all';
let editing: { app: ManagerApp; binding: ManagerBinding | undefined } | undefined;
let recording: Platform | undefined;

async function applyLook(): Promise<void> {
  const look = await api.look();
  const root = document.documentElement;
  if (look.theme === 'auto') delete root.dataset['theme'];
  else root.dataset['theme'] = look.theme;
  root.dataset['accent'] = look.accent;
}

function render(): void {
  els.apps.replaceChildren(...renderAppList(document, apps, selected));
  const scope = selected === 'all' ? apps : apps.filter((a) => a.id === selected);
  const results = searchApps(scope, els.search.value);
  const grouped = selected === 'all';
  els.rows.replaceChildren(...renderRows(document, results, grouped));
  const shown = results.reduce((n, r) => n + r.bindings.length, 0);
  const app = apps.find((a) => a.id === selected);
  els.title.textContent = app ? app.name : 'All apps';
  els.count.textContent = `${shown} shortcut${shown === 1 ? '' : 's'}`;
  els.empty.hidden = shown > 0;
  els.add.hidden = !app;
}

async function reload(): Promise<void> {
  apps = await api.apps();
  if (selected !== 'all' && !apps.some((a) => a.id === selected)) selected = 'all';
  render();
  if (editing) {
    const app = apps.find((a) => a.id === editing?.app.id);
    const binding = editing.binding?.id ? app?.bindings.find((b) => b.id === editing?.binding?.id) : undefined;
    if (app) editing = { app, binding };
  }
}

// ── Editor ──────────────────────────────────────────────────────────────────

function stopRecording(): void {
  if (recording) recordButton(recording).textContent = 'Record';
  recording = undefined;
}

function showErrors(): boolean {
  const keys = Object.fromEntries(PLATFORMS.map((p) => [p, keyInput(p).value])) as Record<Platform, string>;
  const errors = validateKeys(keys);
  for (const p of PLATFORMS) keyError(p).textContent = errors[p] ?? '';
  return Object.keys(errors).length === 0;
}

function openEditor(app: ManagerApp, binding: ManagerBinding | undefined): void {
  editing = { app, binding };
  stopRecording();
  els.editorTitle.textContent = binding ? 'Edit shortcut' : 'Add shortcut';
  els.editorApp.textContent = app.name;
  els.action.value = binding?.action ?? '';
  for (const p of PLATFORMS) keyInput(p).value = binding?.keys[p] ?? '';
  els.hold.checked = binding?.hold ?? false;
  els.formError.textContent = '';
  showErrors();
  els.reset.hidden = binding?.source !== 'user';
  els.remove.hidden = !binding?.id;
  els.editor.hidden = false;
  els.action.focus();
}

function closeEditor(): void {
  stopRecording();
  editing = undefined;
  els.editor.hidden = true;
}

async function submit(edit: BindingEdit): Promise<void> {
  if (!editing) return;
  const outcome = await api.edit(editing.app.id, edit);
  if (outcome.ok) {
    closeEditor();
    await reload();
  } else {
    els.formError.textContent = outcome.message;
  }
}

els.save.addEventListener('click', () => {
  if (!editing || !showErrors()) return;
  const keys = Object.fromEntries(PLATFORMS.map((p) => [p, keyInput(p).value.trim()]).filter(([, v]) => v)) as Partial<Record<Platform, string>>;
  void submit({
    kind: 'set',
    ...(editing.binding?.id ? { id: editing.binding.id } : {}),
    action: els.action.value,
    keys,
    hold: els.hold.checked,
  });
});
els.cancel.addEventListener('click', closeEditor);
els.reset.addEventListener('click', () => {
  if (editing?.binding?.id) void submit({ kind: 'reset', id: editing.binding.id });
});
els.remove.addEventListener('click', () => {
  if (editing?.binding?.id) void submit({ kind: 'remove', id: editing.binding.id });
});
for (const p of PLATFORMS) {
  keyInput(p).addEventListener('input', () => void showErrors());
  recordButton(p).addEventListener('click', () => {
    stopRecording();
    recording = p;
    recordButton(p).textContent = 'Press keys…';
    keyInput(p).focus();
  });
}

// Record: the next key combo pressed (Esc cancels) goes into the platform field.
window.addEventListener(
  'keydown',
  (event) => {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.code === 'Escape') {
      stopRecording();
      return;
    }
    const text = comboTextFromEvent(event, recording);
    if (!text) return; // modifier on its own: keep waiting
    keyInput(recording).value = text;
    stopRecording();
    showErrors();
  },
  true,
);

// ── Browsing ────────────────────────────────────────────────────────────────

els.apps.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-app]');
  if (!button) return;
  selected = button.dataset['app'] ?? 'all';
  closeEditor();
  render();
});

const openRow = (target: EventTarget | null): void => {
  const row = (target as HTMLElement | null)?.closest<HTMLTableRowElement>('tr[data-app]');
  const app = apps.find((a) => a.id === row?.dataset['app']);
  const binding = app?.bindings[Number(row?.dataset['index'])];
  if (app && binding) openEditor(app, binding);
};
els.rows.addEventListener('click', (event) => openRow(event.target));
els.rows.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') openRow(event.target);
});

els.add.addEventListener('click', () => {
  const app = apps.find((a) => a.id === selected);
  if (app) openEditor(app, undefined);
});
els.search.addEventListener('input', render);
els.folder.addEventListener('click', () => void api.openFolder());

window.addEventListener('keydown', (event) => {
  if (recording || activeTab !== 'shortcuts') return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    els.search.focus();
    els.search.select();
  } else if (event.key === 'Escape' && !els.editor.hidden) {
    closeEditor();
  }
});

// ── Tabs: Shortcuts | Appearance ─────────────────────────────────────────────

const appearance = initAppearance(api);
let activeTab: 'shortcuts' | 'appearance' = 'shortcuts';

function showTab(tab: string): void {
  activeTab = tab === 'appearance' ? 'appearance' : 'shortcuts';
  const shortcuts = activeTab === 'shortcuts';
  $<HTMLElement>('tab-shortcuts').hidden = !shortcuts;
  $<HTMLElement>('tab-appearance').hidden = shortcuts;
  $<HTMLElement>('tab-btn-shortcuts').setAttribute('aria-selected', String(shortcuts));
  $<HTMLElement>('tab-btn-appearance').setAttribute('aria-selected', String(!shortcuts));
  els.search.hidden = !shortcuts;
  els.folder.hidden = !shortcuts;
  document.title = shortcuts ? 'nKeys — Shortcuts' : 'nKeys — Appearance';
  if (!shortcuts) void appearance.refresh();
}
$<HTMLButtonElement>('tab-btn-shortcuts').addEventListener('click', () => showTab('shortcuts'));
$<HTMLButtonElement>('tab-btn-appearance').addEventListener('click', () => showTab('appearance'));
api.onTab(showTab);
showTab(location.hash.slice(1));

api.onChanged(() => {
  void applyLook();
  void reload();
  if (activeTab === 'appearance') void appearance.refresh();
});

void applyLook();
void reload();
