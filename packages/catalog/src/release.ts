import { z } from 'zod';
import { parsePackJson, shortcutsOf, type PackIssue } from './schema.ts';

/**
 * The online catalog bundle (PLAN §6.4): an index of pack files with SHA-256 hashes, built from this repo's packs.
 * Pure: callers read files and supply the hash function (Node's crypto in tools and the app).
 */

export interface CatalogEntry {
  readonly id: string;
  readonly name: string;
  /** Plain file name next to index.json, e.g. `photoshop.json`. */
  readonly file: string;
  /** Lower-case hex SHA-256 of the file's exact bytes (UTF-8 text). */
  readonly sha256: string;
  readonly bindings: number;
  readonly draft: boolean;
}

export interface CatalogIndex {
  readonly schema: 1;
  /** Release version, e.g. `2026.11.30` or `2026.11.30.2`. */
  readonly version: string;
  /** ISO time the bundle was built. */
  readonly generated: string;
  readonly packs: readonly CatalogEntry[];
}

const FILE_NAME = /^[a-z0-9][a-z0-9.-]*\.json$/;

const indexSchema = z.object({
  schema: z.literal(1),
  version: z.string().regex(/^[0-9][0-9A-Za-z.-]{0,40}$/),
  generated: z.string().min(1).max(40),
  packs: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/),
        name: z.string().min(1).max(120),
        file: z.string().regex(FILE_NAME).max(80),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        bindings: z.number().int().min(0).max(100_000),
        draft: z.boolean(),
      }),
    )
    .max(1_000),
});

/** Validate a downloaded index.json. Undefined if anything is off, so a bad download changes nothing. */
export function parseCatalogIndex(input: unknown): CatalogIndex | undefined {
  const result = indexSchema.safeParse(input);
  return result.success ? (result.data as CatalogIndex) : undefined;
}

export interface BuildOptions {
  readonly version: string;
  readonly generated: string;
  readonly hash: (text: string) => string | Promise<string>;
}

/**
 * Build the index for a set of pack files. Any issue (invalid pack, bad entry, bad file name, duplicate app)
 * is reported so the build can fail: the catalog only ships packs that validate completely.
 */
export async function buildCatalogIndex(
  files: readonly { readonly file: string; readonly text: string }[],
  options: BuildOptions,
): Promise<{ index: CatalogIndex; issues: PackIssue[] }> {
  const issues: PackIssue[] = [];
  const entries: CatalogEntry[] = [];
  const seen = new Set<string>();

  for (const { file, text } of files) {
    if (!FILE_NAME.test(file)) {
      issues.push({ where: file, message: 'File names must be lower-case letters, digits, dots or hyphens, ending in .json' });
      continue;
    }
    const { pack, issues: packIssues } = parsePackJson(text, 'catalog', file);
    issues.push(...packIssues.map((i) => ({ ...i, where: i.where === file ? file : `${file} ${i.where}` })));
    if (!pack) continue;
    if (seen.has(pack.app.id)) {
      issues.push({ app: pack.app.id, where: file, message: `Another file already has app id ${pack.app.id}` });
      continue;
    }
    seen.add(pack.app.id);
    if (packIssues.length > 0) continue;
    entries.push({
      id: pack.app.id,
      name: pack.app.name,
      file,
      sha256: await options.hash(text),
      bindings: shortcutsOf(pack).length,
      draft: pack.draft === true,
    });
  }

  entries.sort((a, b) => a.id.localeCompare(b.id));
  return { index: { schema: 1, version: options.version, generated: options.generated, packs: entries }, issues };
}
