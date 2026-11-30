import { KEYCODES, type KeyName, type Platform, type RawKeyEvent } from '@nkeys/core';

/** Demo mode replays a short Photoshop session without the keyboard hook (PLAN §3 additions). */
export const DEMO_APP_ID = 'adobe.photoshop';

export interface DemoStep {
  /** Milliseconds from the start of the loop. */
  readonly at: number;
  readonly event: Omit<RawKeyEvent, 'time'>;
}

export interface DemoShot {
  readonly at: number;
  /** File-name-safe scene name, used for screenshots. */
  readonly name: string;
}

export interface DemoScript {
  readonly steps: readonly DemoStep[];
  /** Moments where the overlay shows a scene worth a screenshot. */
  readonly shots: readonly DemoShot[];
  readonly loopMs: number;
}

const KEY_GAP_MS = 30;

/** Pure: the scripted key events for one loop, using the platform's own physical modifiers. */
export function demoScript(platform: Platform): DemoScript {
  const mod: KeyName = platform === 'mac' ? 'Meta' : 'Ctrl';
  const steps: DemoStep[] = [];
  const key = (type: 'down' | 'up', name: KeyName, at: number): void => {
    steps.push({ at, event: { type, keycode: KEYCODES[name] } });
  };
  /** Press keys in order, then release them in reverse. */
  const chord = (at: number, ...names: KeyName[]): void => {
    let t = at;
    for (const n of names) key('down', n, (t += KEY_GAP_MS));
    for (const n of [...names].reverse()) key('up', n, (t += KEY_GAP_MS));
  };
  /** Hold a key with OS auto-repeat (500 ms delay, then every 33 ms). */
  const hold = (at: number, name: KeyName, until: number, repeatEvery = 33): void => {
    key('down', name, at);
    for (let t = at + 500; t < until; t += repeatEvery) key('down', name, t);
    key('up', name, until);
  };

  chord(500, mod, 'J'); // Duplicate Layer
  chord(1_100, mod, 'T'); // Free Transform
  hold(1_700, 'BracketRight', 2_300, 50); // Increase Brush Size ×3
  chord(3_400, 'Shift', 'BracketRight'); // Increase Brush Hardness
  hold(5_200, 'Space', 7_600); // Hand Tool (hold)
  chord(8_600, mod, 'Alt', 'G'); // Create Clipping Mask
  chord(9_400, mod, 'Q'); // not in the pack: keycaps only

  steps.sort((a, b) => a.at - b.at);

  return {
    steps,
    shots: [
      { at: 900, name: '01-duplicate-layer' },
      { at: 1_500, name: '02-free-transform-stacked' },
      { at: 2_500, name: '03-brush-size-repeat' },
      { at: 3_800, name: '04-brush-hardness' },
      { at: 6_800, name: '05-space-held' },
      { at: 9_000, name: '06-clipping-mask' },
      { at: 9_800, name: '07-unknown-shortcut' },
    ],
    loopMs: 12_500,
  };
}
