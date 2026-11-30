import { parsePack, type Pack, type PackIssue } from '@nkeys/catalog';
import { PLATFORMS, parseCombo, type Platform } from '@nkeys/core';
import type { BindingEdit, EditOutcome } from '../shared/managerTypes';
import type { ImportIo } from './imports';

export type { BindingEdit, EditOutcome };

/**
 * The user layer (PLAN §6.2, D24b): one JSON pack per app in `userData/packs`, the highest layer.
 * The Shortcut Manager writes here; hand edits to the files are picked up too.
 */

export interface UserPackIo extends ImportIo {
  /** Full paths of the `.json` files directly in `dir` (empty if the folder doesn't exist). */
  listJson(dir: string): Promise<string[]>;
}

type UserBinding =
  | { readonly id: string; readonly action: string; readonly keys: Partial<Record<Platform, string>>; readonly hold?: boolean }
  | { readonly id: string; readonly remove: true };

export interface UserPackFile {
  readonly schema: 1;
  readonly app: { readonly id: string; readonly name: string };
  readonly bindings: readonly UserBinding[];
  readonly source: Record<string, never>;
}

const TITLE: Record<Platform, string> = { win: 'Windows', mac: 'macOS', linux: 'Linux' };

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'shortcut';

/** Pure: apply one edit to a user pack file. Throws an Error with a readable message on bad input. */
export function applyEdit(current: UserPackFile | undefined, app: { id: string; name: string }, edit: BindingEdit): UserPackFile {
  const bindings = current?.bindings ?? [];
  const without = (id: string): UserBinding[] => bindings.filter((b) => b.id !== id);
  const pack = (next: UserBinding[]): UserPackFile => ({ schema: 1, app: { id: app.id, name: app.name }, bindings: next, source: {} });

  switch (edit.kind) {
    case 'reset':
      return pack(without(edit.id));
    case 'remove':
      return pack([...without(edit.id), { id: edit.id, remove: true }]);
    case 'set': {
      const action = edit.action.trim();
      if (!action) throw new Error('Give the shortcut a name.');
      const keys: Partial<Record<Platform, string>> = {};
      for (const p of PLATFORMS) {
        const text = edit.keys[p]?.trim();
        if (!text) continue;
        try {
          parseCombo(text, p);
        } catch (error) {
          throw new Error(`${TITLE[p]}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        }
        keys[p] = text;
      }
      if (Object.keys(keys).length === 0) throw new Error('Give keys for at least one platform.');

      let id = edit.id;
      if (id === undefined) {
        const base = `user.${slug(action)}`;
        const taken = new Set(bindings.map((b) => b.id));
        id = base;
        for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
      }
      return pack([...without(id), { id, action, keys, ...(edit.hold !== undefined ? { hold: edit.hold } : {}) }]);
    }
  }
}

export class UserPacks {
  readonly dir: string;
  readonly #io: UserPackIo;
  readonly #files = new Map<string, UserPackFile>();
  #issues: PackIssue[] = [];

  constructor(dir: string, io: UserPackIo) {
    this.dir = dir;
    this.#io = io;
  }

  get issues(): readonly PackIssue[] {
    return this.#issues;
  }

  /** (Re)read every pack file in the folder. */
  async load(): Promise<void> {
    this.#files.clear();
    const issues: PackIssue[] = [];
    for (const path of await this.#io.listJson(this.dir)) {
      const text = await this.#io.readText(path);
      if (text === undefined) continue;
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        issues.push({ where: path, message: 'Not valid JSON' });
        continue;
      }
      const parsed = parsePack(raw, 'user');
      issues.push(...parsed.issues.map((i) => ({ ...i, where: `${path} ${i.where}` })));
      if (parsed.pack) this.#files.set(parsed.pack.app.id, raw as UserPackFile);
    }
    this.#issues = issues;
  }

  packs(): Pack[] {
    return [...this.#files.values()].map((raw) => parsePack(raw, 'user').pack).filter((p): p is Pack => p !== null);
  }

  async edit(app: { id: string; name: string }, edit: BindingEdit): Promise<EditOutcome> {
    let next: UserPackFile;
    try {
      next = applyEdit(this.#files.get(app.id), app, edit);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    await this.#io.writeText(`${this.dir}/${app.id}.json`, JSON.stringify(next, null, 2));
    this.#files.set(app.id, next);
    return { ok: true };
  }
}
