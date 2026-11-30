/**
 * Build the public shortcut website (D24c): one self-contained, searchable HTML page listing every pack's
 * shortcuts with Windows, macOS and Linux keycaps. Deployed to GitHub Pages by CI; open locally to preview.
 *
 *   npm run site:build              → dist/site/index.html
 *   node tools/catalog/site.ts <out-dir>
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parsePackJson, shortcutsOf } from '@nkeys/catalog/schema';
import { PLATFORMS, parseCombo, renderColumn, type Binding, type Platform } from '@nkeys/core';

const root = resolve(import.meta.dirname, '..', '..');
const packsDir = join(root, 'packages', 'catalog', 'packs');
const outDir = resolve(process.argv[2] ?? join(root, 'dist', 'site'));

type Columns = Record<Platform, string[] | null>;

function columnsOf(binding: Binding): Columns {
  const out = {} as Columns;
  for (const p of PLATFORMS) {
    try {
      const text = typeof binding.keys === 'string' ? binding.keys : binding.keys[p];
      out[p] = text === undefined ? null : renderColumn(parseCombo(text, typeof binding.keys === 'string' ? 'neutral' : p), p);
    } catch {
      out[p] = null;
    }
  }
  return out;
}

const apps = [];
for (const file of (await readdir(packsDir)).filter((n) => n.endsWith('.json')).sort()) {
  const { pack, issues } = parsePackJson(await readFile(join(packsDir, file), 'utf8'), 'catalog', file);
  if (!pack || issues.length > 0) {
    console.error(`✗ ${file}: ${issues[0]?.message ?? 'invalid'}`);
    process.exit(1);
  }
  apps.push({
    id: pack.app.id,
    name: pack.app.name,
    draft: pack.draft === true,
    source: pack.source.url ?? null,
    shortcuts: shortcutsOf(pack).map((b) => ({ action: b.action, hold: b.hold === true, columns: columnsOf(b) })),
  });
}
apps.sort((a, b) => a.name.localeCompare(b.name));

// JSON inside <script>: escape "<" so no data can close the tag.
const data = JSON.stringify({ generated: new Date().toISOString().slice(0, 10), apps }).replace(/</g, '\\u003c');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>nKeys — Keyboard shortcut directory</title>
<meta name="description" content="Searchable keyboard shortcuts for Windows, macOS and Linux, from the nKeys shortcut catalog." />
<style>
:root { color-scheme: light dark; --bg:#f6f7f9; --panel:#fff; --raised:#eef0f4; --line:rgb(15 23 42/12%); --text:#161a22; --muted:#677084; --accent:#2f7de1; --cap:#eef0f4; --edge:#c3c9d4; }
@media (prefers-color-scheme: dark) { :root { --bg:#111318; --panel:#171a21; --raised:#1e222b; --line:rgb(255 255 255/10%); --text:#e8eaf0; --muted:#8f96a3; --accent:#4f9dff; --cap:#2b303b; --edge:#14161b; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 system-ui,-apple-system,'Segoe UI',Ubuntu,sans-serif; }
header { padding:28px 16px 12px; max-width:1100px; margin:0 auto; }
h1 { margin:0 0 4px; font-size:26px; }
p.lead { margin:0 0 16px; color:var(--muted); }
.controls { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
input[type=search] { flex:1 1 280px; padding:10px 12px; border:1px solid var(--line); border-radius:10px; background:var(--panel); color:inherit; font:inherit; }
.chips { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
.chip { padding:4px 12px; border:1px solid var(--line); border-radius:999px; background:var(--panel); color:inherit; font:inherit; font-size:13px; cursor:pointer; }
.chip[aria-pressed=true] { background:var(--accent); border-color:var(--accent); color:#fff; }
main { max-width:1100px; margin:0 auto; padding:0 16px 40px; }
section { margin-top:22px; background:var(--panel); border:1px solid var(--line); border-radius:14px; overflow:hidden; }
h2 { margin:0; padding:12px 16px; font-size:17px; border-bottom:1px solid var(--line); display:flex; gap:8px; align-items:center; }
.tag { font-size:11px; font-weight:500; padding:0 8px; border-radius:999px; border:1px solid var(--line); color:var(--muted); }
.wrap { overflow-x:auto; }
table { width:100%; border-collapse:collapse; }
th, td { text-align:left; padding:8px 16px; border-bottom:1px solid var(--line); white-space:nowrap; }
th { font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
td.action { white-space:normal; min-width:200px; }
tr:last-child td { border-bottom:none; }
kbd { display:inline-block; min-width:16px; padding:1px 7px 2px; border-radius:5px; background:var(--cap); border:1px solid var(--line); border-bottom:2px solid var(--edge); font:600 12px/1.4 system-ui,-apple-system,'Segoe UI','Segoe UI Symbol',sans-serif; text-align:center; }
.plus, .none { color:var(--muted); font-size:12px; margin:0 2px; }
.empty { color:var(--muted); padding:24px 0; }
footer { max-width:1100px; margin:0 auto; padding:0 16px 32px; color:var(--muted); font-size:13px; }
a { color:var(--accent); }
</style>
</head>
<body>
<header>
  <h1>Keyboard shortcut directory</h1>
  <p class="lead">Windows, macOS and Linux shortcuts side by side, from the <a href="https://github.com/nikhilyeli/nkeys">nKeys</a> catalog. Apps marked “draft” are not yet checked against the vendor’s documentation.</p>
  <div class="controls"><input id="q" type="search" placeholder="Search actions, keys or apps — e.g. undo, ctrl+j, ⌘t" aria-label="Search shortcuts" autofocus /></div>
  <div class="chips" id="chips" aria-label="Filter by app"></div>
</header>
<main id="list"></main>
<footer id="foot"></footer>
<script type="application/json" id="data">${data}</script>
<script>
(() => {
  const { generated, apps } = JSON.parse(document.getElementById('data').textContent);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const P = ['win', 'mac', 'linux'];
  let app = 'all';
  const q = document.getElementById('q');
  const chips = document.getElementById('chips');
  const list = document.getElementById('list');
  document.getElementById('foot').textContent = 'Catalog built ' + generated + ' · ' + apps.reduce((n, a) => n + a.shortcuts.length, 0) + ' shortcuts in ' + apps.length + ' apps.';

  const chip = (id, label) => { const b = el('button', 'chip', label); b.type = 'button'; b.dataset.app = id; return b; };
  chips.append(chip('all', 'All apps'), ...apps.map((a) => chip(a.id, a.name)));
  chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { app = b.dataset.app; render(); } });

  const cell = (keys) => {
    const td = el('td');
    if (!keys) { td.append(el('span', 'none', '—')); return td; }
    keys.forEach((k, i) => { if (i) td.append(el('span', 'plus', '+')); td.append(el('kbd', '', k)); });
    return td;
  };
  const hay = (a, s) => [a.name, s.action, ...P.flatMap((p) => s.columns[p] ? [s.columns[p].join('+'), s.columns[p].join('')] : [])].join(' ').toLowerCase();

  function render() {
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.app === app));
    const words = q.value.toLowerCase().split(/\\s+/).filter(Boolean);
    list.replaceChildren();
    let shown = 0;
    for (const a of apps) {
      if (app !== 'all' && a.id !== app) continue;
      const rows = a.shortcuts.filter((s) => words.every((w) => hay(a, s).includes(w)));
      if (!rows.length) continue;
      shown += rows.length;
      const sec = el('section');
      const h = el('h2', '', a.name);
      if (a.draft) h.append(el('span', 'tag', 'draft'));
      const table = el('table');
      const head = el('tr');
      for (const t of ['Action', 'Windows', 'macOS', 'Linux']) head.append(el('th', '', t));
      table.append(el('thead'), el('tbody'));
      table.tHead.append(head);
      for (const s of rows) {
        const tr = el('tr');
        tr.append(el('td', 'action', s.action + (s.hold ? ' (hold)' : '')), ...P.map((p) => cell(s.columns[p])));
        table.tBodies[0].append(tr);
      }
      const wrap = el('div', 'wrap'); wrap.append(table);
      sec.append(h, wrap);
      list.append(sec);
    }
    if (!shown) list.append(el('p', 'empty', 'No shortcuts match.'));
  }
  q.addEventListener('input', render);
  render();
})();
</script>
</body>
</html>
`;

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'index.html'), html, 'utf8');
console.log(`Site: ${apps.length} apps, ${apps.reduce((n, a) => n + a.shortcuts.length, 0)} shortcuts → ${join(outDir, 'index.html')}`);
