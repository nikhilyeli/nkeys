import { ComboParseError, isMouseGesture, parseCombo, type Binding, type ComboNotation, type KeyName, type PackPlatform } from '@nkeys/core';
import { z } from 'zod';

/** Pack file format version this build understands (PLAN §6.1). */
export const PACK_SCHEMA_VERSION = 1;

/** Layers lowest to highest precedence (PLAN §6.2). */
export const LAYERS = ['bundled', 'catalog', 'imported', 'user'] as const;
export type LayerName = (typeof LAYERS)[number];

export const PACK_PLATFORMS = ['win', 'mac', 'linux', 'ios', 'ipados', 'android'] as const satisfies readonly PackPlatform[];

export interface AppMatch {
  readonly win?: { readonly exe: readonly string[] };
  readonly mac?: { readonly bundleId: readonly string[] };
  readonly linux?: { readonly wmClass: readonly string[] };
}

export interface AppInfo {
  /** Lower-case dotted id, e.g. `adobe.photoshop`. Packs for the same app in different layers share it. */
  readonly id: string;
  readonly name: string;
  readonly match?: AppMatch;
  /** Free-form version range the shortcuts were checked against, e.g. `>=25`. */
  readonly versions?: string;
}

export interface PackSource {
  /** Which layer the pack was loaded into; set by the loader, not trusted from the file. */
  readonly kind: LayerName;
  readonly url?: string;
  /** ISO date the shortcuts were last checked against `url`. */
  readonly checked?: string;
}

export type PackShortcut = Binding & {
  /** Review flag for catalog maintainers: not yet confirmed against the vendor source. */
  readonly unverified?: boolean;
  /**
   * Set by importers: change only the keys of the lower layer's binding with this id, for the platforms given,
   * keeping its action name and flags. With no such binding it is added as-is.
   */
  readonly keysOnly?: boolean;
  readonly remove?: undefined;
};

/** A higher layer can delete a lower layer's binding by id or by keys. */
export interface PackRemoval {
  readonly id?: string;
  readonly keys?: Binding['keys'];
  readonly remove: true;
}

export type PackBinding = PackShortcut | PackRemoval;

/** A pack's shortcuts, without removal entries. */
export function shortcutsOf(pack: Pick<Pack, 'bindings'>): PackShortcut[] {
  return pack.bindings.filter((b): b is PackShortcut => b.remove !== true);
}

export interface Pack {
  readonly schema: 1;
  readonly app: AppInfo;
  /** Drafts are shipped but not yet checked against the vendor's documentation. */
  readonly draft?: boolean;
  /** Keys shown without a modifier. Absent: use the defaults. Empty: show none. */
  readonly singleKeys?: readonly KeyName[];
  readonly bindings: readonly PackBinding[];
  readonly source: PackSource;
}

export interface PackIssue {
  readonly app?: string;
  /** Location in the pack, e.g. `bindings[3]`, `singleKeys[1]`, `pack`, or a file name. */
  readonly where: string;
  readonly message: string;
}

export interface ParseResult {
  readonly pack: Pack | null;
  readonly issues: readonly PackIssue[];
}

// ── Zod schemas ─────────────────────────────────────────────────────────────

const nonEmpty = z.string().trim().min(1);
const names = z.array(nonEmpty);

const appSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, 'app.id must be lower-case words joined by "." or "-"'),
  name: nonEmpty,
  match: z
    .object({
      win: z.object({ exe: names }).optional(),
      mac: z.object({ bundleId: names }).optional(),
      linux: z.object({ wmClass: names }).optional(),
    })
    .optional(),
  versions: nonEmpty.optional(),
});

const envelopeSchema = z.object({
  schema: z.literal(PACK_SCHEMA_VERSION),
  app: appSchema,
  draft: z.boolean().optional(),
  singleKeys: z.array(z.unknown()).optional(),
  bindings: z.array(z.unknown()),
  source: z
    .object({
      url: nonEmpty.optional(),
      checked: nonEmpty.optional(),
    })
    .optional(),
});

const keysSchema = z.union([nonEmpty, z.partialRecord(z.enum(PACK_PLATFORMS), nonEmpty)]);

const shortcutSchema = z.object({
  id: nonEmpty.optional(),
  action: z.string().trim().min(1, 'action must not be empty').max(120),
  keys: keysSchema,
  hold: z.boolean().optional(),
  unverified: z.boolean().optional(),
  keysOnly: z.boolean().optional(),
});

const removalSchema = z.object({
  id: nonEmpty.optional(),
  keys: keysSchema.optional(),
  remove: z.literal(true),
});

// ── Parsing ─────────────────────────────────────────────────────────────────

const NOTATION: Record<PackPlatform, ComboNotation> = {
  win: 'win',
  linux: 'linux',
  mac: 'mac',
  ios: 'mac',
  ipados: 'mac',
  android: 'linux',
};

function firstZodMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'invalid';
  const path = issue.path.join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}

/** Throws ComboParseError if any key string is invalid in its notation. */
function checkKeys(keys: Binding['keys']): void {
  if (typeof keys === 'string') {
    parseCombo(keys, 'neutral');
    return;
  }
  const entries = Object.entries(keys) as [PackPlatform, string][];
  if (entries.length === 0) throw new Error('keys must name at least one platform');
  for (const [platform, text] of entries) parseCombo(text, NOTATION[platform]);
}

function parseBinding(raw: unknown): PackBinding {
  if (typeof raw === 'object' && raw !== null && (raw as { remove?: unknown }).remove === true) {
    const r = removalSchema.parse(raw);
    if (r.id === undefined && r.keys === undefined) throw new Error('a removal needs an id or keys');
    if (r.keys !== undefined) checkKeys(r.keys);
    return {
      ...(r.id !== undefined ? { id: r.id } : {}),
      ...(r.keys !== undefined ? { keys: r.keys } : {}),
      remove: true,
    };
  }
  const b = shortcutSchema.parse(raw);
  checkKeys(b.keys);
  return {
    ...(b.id !== undefined ? { id: b.id } : {}),
    action: b.action,
    keys: b.keys,
    ...(b.hold !== undefined ? { hold: b.hold } : {}),
    ...(b.unverified !== undefined ? { unverified: b.unverified } : {}),
    ...(b.keysOnly !== undefined ? { keysOnly: b.keysOnly } : {}),
  };
}

function parseSingleKey(raw: unknown): KeyName {
  if (typeof raw !== 'string') throw new Error('single keys must be strings');
  const combo = parseCombo(raw, 'neutral');
  if (combo.mods.length > 0) throw new Error(`"${raw}" has modifiers; single keys can't`);
  if (isMouseGesture(combo.key)) throw new Error(`"${raw}" is a mouse gesture; those need a modifier (e.g. Alt+Drag)`);
  return combo.key;
}

function messageOf(error: unknown): string {
  if (error instanceof z.ZodError) return firstZodMessage(error);
  if (error instanceof ComboParseError || error instanceof Error) return error.message;
  return String(error);
}

/**
 * Validate a pack. The envelope (schema, app, bindings array) must be valid or the pack is rejected;
 * a bad binding or single key is skipped with an issue, never dropping the whole pack.
 */
export function parsePack(input: unknown, layer: LayerName): ParseResult {
  if (typeof input === 'object' && input !== null) {
    const version = (input as { schema?: unknown }).schema;
    if (typeof version === 'number' && version !== PACK_SCHEMA_VERSION) {
      return { pack: null, issues: [{ where: 'pack', message: `Unsupported pack schema version ${version} (this build reads ${PACK_SCHEMA_VERSION})` }] };
    }
  }

  const envelope = envelopeSchema.safeParse(input);
  if (!envelope.success) {
    const appId = (input as { app?: { id?: unknown } } | null)?.app?.id;
    return {
      pack: null,
      issues: [{ ...(typeof appId === 'string' ? { app: appId } : {}), where: 'pack', message: firstZodMessage(envelope.error) }],
    };
  }

  const data = envelope.data;
  const app = data.app.id;
  const issues: PackIssue[] = [];

  const bindings: PackBinding[] = [];
  const seenIds = new Set<string>();
  data.bindings.forEach((raw, index) => {
    const where = `bindings[${index}]`;
    try {
      const binding = parseBinding(raw);
      if (binding.remove !== true && binding.id !== undefined) {
        if (seenIds.has(binding.id)) issues.push({ app, where, message: `Duplicate id "${binding.id}" in this pack` });
        seenIds.add(binding.id);
      }
      bindings.push(binding);
    } catch (error) {
      issues.push({ app, where, message: messageOf(error) });
    }
  });

  let singleKeys: KeyName[] | undefined;
  if (data.singleKeys !== undefined) {
    singleKeys = [];
    data.singleKeys.forEach((raw, index) => {
      try {
        const key = parseSingleKey(raw);
        if (!singleKeys?.includes(key)) singleKeys?.push(key);
      } catch (error) {
        issues.push({ app, where: `singleKeys[${index}]`, message: messageOf(error) });
      }
    });
  }

  const match = data.app.match;
  const pack: Pack = {
    schema: PACK_SCHEMA_VERSION,
    app: {
      id: app,
      name: data.app.name,
      ...(match
        ? {
            match: {
              ...(match.win ? { win: { exe: match.win.exe } } : {}),
              ...(match.mac ? { mac: { bundleId: match.mac.bundleId } } : {}),
              ...(match.linux ? { linux: { wmClass: match.linux.wmClass } } : {}),
            },
          }
        : {}),
      ...(data.app.versions !== undefined ? { versions: data.app.versions } : {}),
    },
    ...(data.draft !== undefined ? { draft: data.draft } : {}),
    ...(singleKeys !== undefined ? { singleKeys } : {}),
    bindings,
    source: {
      kind: layer,
      ...(data.source?.url !== undefined ? { url: data.source.url } : {}),
      ...(data.source?.checked !== undefined ? { checked: data.source.checked } : {}),
    },
  };
  return { pack, issues };
}

/** Parse pack JSON text (a downloaded catalog file, an imported or user file). */
export function parsePackJson(text: string, layer: LayerName, where = 'pack'): ParseResult {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch (error) {
    return { pack: null, issues: [{ where, message: `Not valid JSON: ${messageOf(error)}` }] };
  }
  return parsePack(input, layer);
}
