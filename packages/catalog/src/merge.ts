import { PLATFORMS, comboId, formatCombo, parseCombo, type Binding, type KeyName, type PackPlatform, type Platform } from '@nkeys/core';
import type { AppInfo, AppMatch, Pack, PackBinding, PackSource } from './schema.ts';

/** One app's shortcuts after merging every layer (PLAN §6.2). */
export interface MergedPack {
  readonly app: AppInfo;
  /** True only when every contributing pack is a draft. */
  readonly draft: boolean;
  readonly singleKeys?: readonly KeyName[];
  readonly bindings: readonly Binding[];
  /** Contributing packs' sources, lowest precedence first. */
  readonly sources: readonly PackSource[];
}

const NO_MATCH = '-';

/** The combo a binding uses on each desktop platform, as one comparable string. */
function keysSignature(keys: Binding['keys']): string {
  try {
    const combo = (p: Platform): string => {
      if (typeof keys === 'string') return comboId(parseCombo(keys, 'neutral'));
      const text = keys[p];
      return text === undefined ? NO_MATCH : comboId(parseCombo(text, p));
    };
    return PLATFORMS.map(combo).join('|');
  } catch {
    return `invalid:${JSON.stringify(keys)}`;
  }
}

const noDesktopKeys = (signature: string): boolean => signature.split('|').every((s) => s === NO_MATCH);

function findIndex(list: readonly Binding[], incoming: PackBinding): number {
  if (incoming.id !== undefined) {
    const byId = list.findIndex((b) => b.id === incoming.id);
    if (byId >= 0) return byId;
  }
  if (incoming.remove !== true && incoming.keysOnly === true) return -1; // keysOnly matches by id only
  if (incoming.keys === undefined) return -1;
  const signature = keysSignature(incoming.keys);
  if (noDesktopKeys(signature)) return -1;
  return list.findIndex((b) => keysSignature(b.keys) === signature);
}

function toBinding(b: Exclude<PackBinding, { remove: true }>): Binding {
  return {
    ...(b.id !== undefined ? { id: b.id } : {}),
    action: b.action,
    keys: b.keys,
    ...(b.hold !== undefined ? { hold: b.hold } : {}),
  };
}

/** Per-platform keys from `lower`, overridden by `higher` for the platforms it names. */
function mergeKeys(lower: Binding['keys'], higher: Binding['keys']): Binding['keys'] {
  if (typeof higher === 'string') return higher;
  const expanded: Partial<Record<PackPlatform, string>> = {};
  if (typeof lower === 'string') {
    const combo = parseCombo(lower, 'neutral');
    for (const p of PLATFORMS) {
      const text = formatCombo(combo, p);
      if (text !== undefined) expanded[p] = text;
    }
  } else {
    Object.assign(expanded, lower);
  }
  return { ...expanded, ...higher };
}

const unique = (values: readonly string[]): string[] => [...new Set(values)];

function mergeMatch(packs: readonly Pack[]): AppMatch | undefined {
  const exe = unique(packs.flatMap((p) => p.app.match?.win?.exe ?? []));
  const bundleId = unique(packs.flatMap((p) => p.app.match?.mac?.bundleId ?? []));
  const wmClass = unique(packs.flatMap((p) => p.app.match?.linux?.wmClass ?? []));
  if (!packs.some((p) => p.app.match)) return undefined;
  return {
    ...(packs.some((p) => p.app.match?.win) ? { win: { exe } } : {}),
    ...(packs.some((p) => p.app.match?.mac) ? { mac: { bundleId } } : {}),
    ...(packs.some((p) => p.app.match?.linux) ? { linux: { wmClass } } : {}),
  };
}

/**
 * Merge one app's packs, given lowest precedence first. A later binding replaces an earlier one with the
 * same id, otherwise the same keys on every desktop platform; anything else is appended. Partial overlaps
 * (same combo on one platform only) are left to the lookup, where the later binding wins on that platform.
 */
export function mergePacks(packs: readonly Pack[]): MergedPack {
  const first = packs[0];
  if (!first) throw new Error('mergePacks needs at least one pack');
  const other = packs.find((p) => p.app.id !== first.app.id);
  if (other) throw new Error(`Cannot merge packs for different apps: ${first.app.id} and ${other.app.id}`);

  const bindings: Binding[] = [];
  for (const pack of packs) {
    for (const incoming of pack.bindings) {
      const index = findIndex(bindings, incoming);
      if (incoming.remove === true) {
        if (index >= 0) bindings.splice(index, 1);
      } else if (index >= 0 && incoming.keysOnly === true) {
        const lower = bindings[index] as Binding;
        bindings[index] = { ...lower, keys: mergeKeys(lower.keys, incoming.keys) };
      } else if (index >= 0) {
        bindings[index] = toBinding(incoming);
      } else {
        bindings.push(toBinding(incoming));
      }
    }
  }

  const last = packs[packs.length - 1] ?? first;
  const versions = [...packs].reverse().find((p) => p.app.versions !== undefined)?.app.versions;
  const singleKeys = [...packs].reverse().find((p) => p.singleKeys !== undefined)?.singleKeys;
  const match = mergeMatch(packs);

  return {
    app: {
      id: first.app.id,
      name: last.app.name,
      ...(match ? { match } : {}),
      ...(versions !== undefined ? { versions } : {}),
    },
    draft: packs.every((p) => p.draft === true),
    ...(singleKeys !== undefined ? { singleKeys } : {}),
    bindings,
    sources: packs.map((p) => p.source),
  };
}
