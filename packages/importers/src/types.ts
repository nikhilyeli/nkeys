import type { Platform } from '@nkeys/core';

/** A pack as plain data, ready for `parsePack(pack, 'imported')` from @nkeys/catalog. */
export interface RawPack {
  readonly schema: 1;
  readonly app: { readonly id: string; readonly name: string };
  readonly bindings: readonly RawBinding[];
  readonly source: { readonly checked?: string };
}

export type RawBinding =
  | {
      readonly id: string;
      readonly action: string;
      readonly keys: Readonly<Partial<Record<Platform, string>>>;
      /** Change only this platform's keys of the bundled binding with this id, keeping its name. */
      readonly keysOnly: true;
    }
  | { readonly id: string; readonly remove: true };

export interface ImportIssue {
  /** `file`, or the entry, e.g. `[3]` or `Object Mode › transform.translate`. */
  readonly where: string;
  readonly message: string;
}

export interface ImportResult {
  readonly pack: RawPack;
  readonly issues: readonly ImportIssue[];
  /** Entries left out on purpose (mouse events, other editors, duplicates), not errors. */
  readonly skipped: number;
}

/** `workbench.action.toggleFullScreen` → `Toggle Full Screen`; `mesh.loopcut_slide` → `Loopcut Slide`. */
export function humanizeCommand(id: string): string {
  const last = id.split('.').pop() ?? id;
  return last
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(' ');
}
