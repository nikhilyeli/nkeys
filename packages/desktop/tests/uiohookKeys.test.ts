import { KEYCODES } from '@nkeys/core';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

/*
 * @nkeys/core keeps its own copy of the uiohook keycodes so it never imports native code (PLAN §4).
 * These checks keep that copy in step with uiohook-napi.
 */

// ── Compile time (runs in `npm run typecheck`, no native load) ──────────────
type Ours = typeof KEYCODES;
type Upstream = (typeof import('uiohook-napi'))['UiohookKey'];
type Name<K> = `${K & (string | number)}`;

/** Upstream keys we lack, or whose literal value differs from ours (keys typed as plain `number` are checked at runtime). */
type Mismatched = {
  [K in keyof Upstream]: Name<K> extends keyof Ours
    ? number extends Upstream[K]
      ? never
      : Ours[Name<K> & keyof Ours] extends Upstream[K]
        ? never
        : K
    : K;
}[keyof Upstream];
/** Our keys that upstream does not have. */
type Extra = { [K in keyof Ours]: K extends Name<keyof Upstream> ? never : K }[keyof Ours];

const noMismatch: [Mismatched] extends [never] ? true : Mismatched = true;
const noExtra: [Extra] extends [never] ? true : Extra = true;

// ── Runtime (full table, including computed numpad codes) ───────────────────
function loadUpstream(): Record<string, number> | undefined {
  try {
    return (createRequire(import.meta.url)('uiohook-napi') as { UiohookKey: Record<string, number> }).UiohookKey;
  } catch {
    return undefined; // native binary can't load here (e.g. a CI runner without X11 libraries)
  }
}
const upstream = loadUpstream();

describe('core keycodes match uiohook-napi', () => {
  it('match at the type level', () => {
    expect([noMismatch, noExtra]).toEqual([true, true]);
  });

  it.skipIf(upstream === undefined)('match at runtime, including computed numpad codes', () => {
    expect({ ...KEYCODES }).toEqual({ ...upstream });
  });
});
