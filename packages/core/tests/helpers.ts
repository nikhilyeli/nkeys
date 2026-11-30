import { KEYCODES, type KeyName } from '../src/keymap.ts';
import type { RawKeyEvent } from '../src/types.ts';

export const down = (key: KeyName, time: number): RawKeyEvent => ({ type: 'down', keycode: KEYCODES[key], time });
export const up = (key: KeyName, time: number): RawKeyEvent => ({ type: 'up', keycode: KEYCODES[key], time });

/** Press `keys` in order (modifiers first), then release them in reverse, 1 ms apart. */
export function chord(keys: readonly KeyName[], start: number): RawKeyEvent[] {
  const events: RawKeyEvent[] = [];
  let t = start;
  for (const k of keys) events.push(down(k, t++));
  for (const k of [...keys].reverse()) events.push(up(k, t++));
  return events;
}
