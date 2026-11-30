import { ComboParseError, comboId, parseCombo, renderColumn, type Combo } from './translate.ts';
import { PLATFORMS, type PackPlatform, type Platform } from './types.ts';

/**
 * One shortcut from a pack (PLAN §6.1). `keys` is either neutral notation shared by all platforms,
 * or per-platform notation where vendors differ. Pack loading and layer merging live in @nkeys/catalog.
 */
export interface Binding {
  readonly id?: string;
  readonly action: string;
  readonly keys: string | Readonly<Partial<Record<PackPlatform, string>>>;
  readonly hold?: boolean;
}

export interface ResolvedBinding {
  readonly binding: Binding;
  /** The combo this binding uses on each platform it defines. */
  readonly combos: Readonly<Partial<Record<Platform, Combo>>>;
}

export interface BindingIssue {
  readonly index: number;
  readonly id?: string;
  readonly message: string;
}

/** Fast combo → binding lookup per capture platform. Invalid bindings are skipped and reported, never thrown. */
export class ShortcutLookup {
  readonly issues: readonly BindingIssue[];
  readonly #byPlatform: Record<Platform, Map<string, ResolvedBinding>> = {
    win: new Map(),
    mac: new Map(),
    linux: new Map(),
  };

  constructor(bindings: readonly Binding[]) {
    const issues: BindingIssue[] = [];
    const issue = (index: number, binding: Binding, message: string): void => {
      issues.push(binding.id === undefined ? { index, message } : { index, id: binding.id, message });
    };

    bindings.forEach((binding, index) => {
      let combos: Partial<Record<Platform, Combo>>;
      try {
        combos = combosFor(binding);
      } catch (error) {
        issue(index, binding, error instanceof ComboParseError ? error.message : String(error));
        return;
      }
      const resolved: ResolvedBinding = { binding, combos };
      for (const platform of PLATFORMS) {
        const combo = combos[platform];
        if (!combo) continue;
        const map = this.#byPlatform[platform];
        const id = comboId(combo);
        const previous = map.get(id);
        if (previous && previous.binding !== binding) {
          issue(index, binding, `Duplicate keys ${id} on ${platform}: "${binding.action}" replaces "${previous.binding.action}"`);
        }
        map.set(id, resolved);
      }
    });
    this.issues = issues;
  }

  find(combo: Combo, platform: Platform): ResolvedBinding | undefined {
    return this.#byPlatform[platform].get(comboId(combo));
  }
}

function combosFor(binding: Binding): Partial<Record<Platform, Combo>> {
  if (typeof binding.keys === 'string') {
    const combo = parseCombo(binding.keys, 'neutral');
    return { win: combo, mac: combo, linux: combo };
  }
  const out: Partial<Record<Platform, Combo>> = {};
  for (const platform of PLATFORMS) {
    const text = binding.keys[platform];
    if (text !== undefined) out[platform] = parseCombo(text, platform);
  }
  return out;
}

export type BadgeColumns = Readonly<Record<Platform, readonly string[] | null>>;

/**
 * Keycaps for every platform. A per-platform binding shows each platform's own combo (null where it has none);
 * otherwise the captured combo is translated mechanically.
 */
export function columnsFor(captured: Combo, resolved: ResolvedBinding | undefined): BadgeColumns {
  const perPlatform = resolved !== undefined && typeof resolved.binding.keys !== 'string';
  const column = (platform: Platform): readonly string[] | null => {
    if (!perPlatform) return renderColumn(captured, platform);
    const own = resolved.combos[platform];
    return own ? renderColumn(own, platform) : null;
  };
  return { win: column('win'), mac: column('mac'), linux: column('linux') };
}
