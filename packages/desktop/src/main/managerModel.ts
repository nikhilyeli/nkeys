import type { PackStore } from '@nkeys/catalog';
import { PLATFORMS, formatCombo, parseCombo, renderColumn, type BadgeColumns, type Binding, type Platform } from '@nkeys/core';
import type { ManagerApp, ManagerBinding, SourceLayer } from '../shared/managerTypes';

export type { ManagerApp, ManagerBinding };

/** Data for the Shortcut Manager and library (D23, D24a). Pure; sent to the manager window over IPC. */

function platformKeys(binding: Binding): Partial<Record<Platform, string>> {
  const out: Partial<Record<Platform, string>> = {};
  for (const p of PLATFORMS) {
    try {
      const combo = typeof binding.keys === 'string' ? parseCombo(binding.keys, 'neutral') : binding.keys[p] ? parseCombo(binding.keys[p] ?? '', p) : undefined;
      const text = combo && formatCombo(combo, p);
      if (text) out[p] = text;
    } catch {
      // invalid keys were already reported when the pack was loaded
    }
  }
  return out;
}

function columnsOf(keys: Partial<Record<Platform, string>>): BadgeColumns {
  const column = (p: Platform): readonly string[] | null => {
    const text = keys[p];
    return text ? renderColumn(parseCombo(text, p), p) : null;
  };
  return { win: column('win'), mac: column('mac'), linux: column('linux') };
}

export function buildManagerApps(store: PackStore): ManagerApp[] {
  const apps: ManagerApp[] = [];
  for (const id of store.appIds()) {
    const merged = store.get(id);
    if (!merged) continue;
    const packs = store.packsFor(id);
    const sourceOf = (b: Binding): SourceLayer => {
      for (let i = packs.length - 1; i >= 0; i--) {
        const pack = packs[i];
        if (pack && b.id !== undefined && pack.bindings.some((x) => x.remove !== true && x.id === b.id)) return pack.source.kind;
      }
      return packs[0]?.source.kind ?? 'bundled';
    };
    apps.push({
      id,
      name: merged.app.name,
      draft: merged.draft,
      bindings: merged.bindings.map((b) => {
        const keys = platformKeys(b);
        return {
          ...(b.id !== undefined ? { id: b.id } : {}),
          action: b.action,
          keys,
          columns: columnsOf(keys),
          source: sourceOf(b),
          hold: b.hold === true,
        };
      }),
    });
  }
  return apps.sort((a, b) => a.name.localeCompare(b.name));
}

export { searchApps, type SearchResult } from '../shared/managerSearch';
