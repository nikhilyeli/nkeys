import { ShortcutLookup, type ActivePack, type BindingIssue, type Platform } from '@nkeys/core';
import { mergePacks, type MergedPack } from './merge.ts';
import { LAYERS, type LayerName, type Pack } from './schema.ts';

/** What the desktop app knows about the focused window (PLAN §6.5). */
export interface ForegroundApp {
  readonly platform: Platform;
  /** Windows: process executable, with or without a path. */
  readonly exe?: string;
  /** macOS: frontmost application's bundle identifier. */
  readonly bundleId?: string;
  /** Linux X11: WM_CLASS of the active window. */
  readonly wmClass?: string;
}

interface Compiled {
  readonly active: ActivePack;
  readonly lookup: ShortcutLookup;
}

const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path;
const sameText = (a: string, b: string): boolean => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;

/**
 * Holds every layer's packs and serves merged, ready-to-use packs per app. Pure: the desktop app
 * reads files and downloads, parses them with `parsePack`, and hands the results to `setLayer`.
 */
export class PackStore {
  readonly #layers = new Map<LayerName, readonly Pack[]>();
  readonly #merged = new Map<string, MergedPack>();
  readonly #compiled = new Map<string, Compiled>();

  /** Replace everything in one layer (e.g. after a catalog update or re-import). */
  setLayer(layer: LayerName, packs: readonly Pack[]): void {
    this.#layers.set(layer, packs);
    this.#merged.clear();
    this.#compiled.clear();
  }

  appIds(): string[] {
    const ids = new Set<string>();
    for (const packs of this.#layers.values()) for (const p of packs) ids.add(p.app.id);
    return [...ids].sort();
  }

  get(appId: string): MergedPack | undefined {
    const cached = this.#merged.get(appId);
    if (cached) return cached;
    const packs = this.packsFor(appId);
    if (packs.length === 0) return undefined;
    const merged = mergePacks(packs);
    this.#merged.set(appId, merged);
    return merged;
  }

  /** One app's packs from every layer, lowest precedence first. */
  packsFor(appId: string): Pack[] {
    return LAYERS.flatMap((layer) => (this.#layers.get(layer) ?? []).filter((p) => p.app.id === appId));
  }

  /** The app id whose pack matches the focused window, if any. */
  match(app: ForegroundApp): string | undefined {
    return this.appIds().find((id) => {
      const match = this.get(id)?.app.match;
      switch (app.platform) {
        case 'win':
          return app.exe !== undefined && (match?.win?.exe ?? []).some((e) => sameText(e, baseName(app.exe ?? '')));
        case 'mac':
          return app.bundleId !== undefined && (match?.mac?.bundleId ?? []).some((b) => sameText(b, app.bundleId ?? ''));
        case 'linux':
          return app.wmClass !== undefined && (match?.linux?.wmClass ?? []).some((w) => sameText(w, app.wmClass ?? ''));
      }
    });
  }

  /** The merged pack in the shape the core engine takes. Cached until a layer changes. */
  active(appId: string): ActivePack | undefined {
    return this.#compile(appId)?.active;
  }

  /** Duplicate or unparseable keys in the merged pack, for the tray's "Pack status" view. */
  lookupIssues(appId: string): readonly BindingIssue[] {
    return this.#compile(appId)?.lookup.issues ?? [];
  }

  #compile(appId: string): Compiled | undefined {
    const cached = this.#compiled.get(appId);
    if (cached) return cached;
    const merged = this.get(appId);
    if (!merged) return undefined;
    const lookup = new ShortcutLookup(merged.bindings);
    const compiled: Compiled = {
      lookup,
      active: {
        app: merged.app.name,
        ...(merged.singleKeys !== undefined ? { singleKeys: merged.singleKeys } : {}),
        lookup,
      },
    };
    this.#compiled.set(appId, compiled);
    return compiled;
  }
}
