/**
 * Build the online catalog bundle (PLAN §6.4, D8): validates every pack in packages/catalog/packs and writes
 * index.json (with a SHA-256 per pack) plus the pack files, byte for byte, into the output folder.
 *
 *   npm run catalog:build                 → dist/catalog
 *   node tools/catalog/build.ts <out-dir>
 *   CATALOG_VERSION=2026.11.30.2 npm run catalog:build
 *
 * Exits with code 1 if any pack has an issue, so CI never publishes a partly valid catalog.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildCatalogIndex } from '@nkeys/catalog/release';

const root = resolve(import.meta.dirname, '..', '..');
const packsDir = join(root, 'packages', 'catalog', 'packs');
const outDir = resolve(process.argv[2] ?? join(root, 'dist', 'catalog'));
const now = new Date();
const version = process.env['CATALOG_VERSION'] ?? now.toISOString().slice(0, 10).replaceAll('-', '.');

const names = (await readdir(packsDir)).filter((n) => n.endsWith('.json')).sort();
const files = await Promise.all(names.map(async (file) => ({ file, text: await readFile(join(packsDir, file), 'utf8') })));

const { index, issues } = await buildCatalogIndex(files, {
  version,
  generated: now.toISOString(),
  hash: (text) => createHash('sha256').update(text, 'utf8').digest('hex'),
});

if (issues.length > 0) {
  for (const i of issues) console.error(`✗ ${i.where}: ${i.message}`);
  console.error(`Catalog not built: ${issues.length} issue(s).`);
  process.exit(1);
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
for (const { file, text } of files) await writeFile(join(outDir, file), text, 'utf8');
await writeFile(join(outDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');

for (const p of index.packs) console.log(`✓ ${p.id.padEnd(20)} ${String(p.bindings).padStart(3)} shortcuts${p.draft ? '  (draft)' : ''}  ${p.sha256.slice(0, 12)}…`);
console.log(`Catalog ${index.version}: ${index.packs.length} packs → ${outDir}`);
