import { KEYCODES, type DisplayMode, type KeyName, type Platform, type RawKeyEvent, type RawMouseEvent } from '@nkeys/core';

/** Demo mode replays a short session without the keyboard hook (PLAN §3 additions). */
export const DEMO_APP_ID = 'adobe.photoshop';

export type DemoStep =
  | {
      /** Milliseconds from the start of the loop. */
      readonly at: number;
      readonly event: Omit<RawKeyEvent, 'time'>;
    }
  | {
      readonly at: number;
      /** Switch the active pack, as the focused-app detector will in phase 6. */
      readonly pack: string;
    }
  | {
      readonly at: number;
      /** Switch between shortcuts-only and every key press (D22). */
      readonly mode: DisplayMode;
    }
  | {
      readonly at: number;
      /** A mouse event (phase 9b). */
      readonly mouse: Omit<RawMouseEvent, 'time'>;
    };

export interface DemoShot {
  readonly at: number;
  /** File-name-safe scene name, used for screenshots. */
  readonly name: string;
  /** Which window to capture: the card overlay (default) or the mouse ring's window (D27). */
  readonly target?: 'overlay' | 'pointer';
}

export interface DemoScript {
  readonly steps: readonly DemoStep[];
  /** Moments where the overlay shows a scene worth a screenshot. */
  readonly shots: readonly DemoShot[];
  readonly loopMs: number;
}

const KEY_GAP_MS = 30;

/** Pure: the scripted key events for one loop, using the platform's own physical keys. */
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
  /** Hold a key with OS auto-repeat (500 ms delay, then every `repeatEvery` ms). */
  const hold = (at: number, name: KeyName, until: number, repeatEvery = 33): void => {
    key('down', name, at);
    for (let t = at + 500; t < until; t += repeatEvery) key('down', name, t);
    key('up', name, until);
  };

  // Photoshop
  chord(500, mod, 'J'); // Duplicate Layer
  chord(1_100, mod, 'T'); // Free Transform
  hold(1_700, 'BracketRight', 2_300, 50); // Increase Brush Size ×3
  chord(3_400, 'Shift', 'BracketRight'); // Increase Brush Hardness
  hold(5_200, 'Space', 7_600); // Hand Tool (hold)
  chord(8_600, mod, 'Alt', 'G'); // Create Clipping Mask
  chord(9_400, mod, 'Q'); // not in the pack: keycaps only

  // VS Code: shortcuts whose keys differ per platform
  steps.push({ at: 11_000, pack: 'microsoft.vscode' });
  if (platform === 'linux') chord(11_200, 'Ctrl', 'Shift', 'I');
  else chord(11_200, 'Shift', 'Alt', 'F'); // Format Document
  chord(11_800, 'Ctrl', 'Backquote'); // Toggle Terminal: Ctrl+` everywhere, ⌃` on macOS

  // Every key press (D22): typing collects into one card, Enter shows as a keycap
  steps.push({ at: 13_000, mode: 'all' });
  let t = 15_000;
  for (const ch of 'Hello nKeys') {
    const name = (ch === ' ' ? 'Space' : ch.toUpperCase()) as KeyName;
    const upper = ch !== ch.toLowerCase();
    if (upper) key('down', 'Shift', t++);
    key('down', name, t++);
    key('up', name, (t += 30));
    if (upper) key('up', 'Shift', t++);
    t += 90;
  }
  chord(t + 200, 'Enter');
  steps.push({ at: 18_500, mode: 'shortcuts' });

  // Modifier + mouse (phase 9b), back in Photoshop: Alt + drag (held while dragging), then Alt + scroll ×3
  steps.push({ at: 18_900, pack: 'adobe.photoshop' });
  key('down', 'Alt', 19_000);
  steps.push({ at: 19_100, mouse: { type: 'down', button: 1, x: 400, y: 300 } });
  for (let i = 1; i <= 5; i++) steps.push({ at: 19_100 + i * 80, mouse: { type: 'move', x: 400 + i * 18, y: 300 + i * 4 } });
  steps.push({ at: 19_800, mouse: { type: 'up', button: 1, x: 490, y: 320 } });
  key('up', 'Alt', 19_900);
  key('down', 'Alt', 20_500);
  for (const at of [20_600, 20_700, 20_800]) steps.push({ at, mouse: { type: 'wheel', rotation: -1 } });
  key('up', 'Alt', 21_000);

  // Waiting card (D26): Ctrl + Alt + Shift held, then completed by E (Stamp Visible)
  key('down', mod, 23_400);
  key('down', 'Alt', 23_500);
  key('down', 'Shift', 23_600);
  key('down', 'E', 24_300);
  key('up', 'E', 24_400);
  key('up', 'Shift', 24_450);
  key('up', 'Alt', 24_500);
  key('up', mod, 24_550);

  // Mouse ring (D27): plain mouse use, which makes no cards. Positions are in the ring window.
  const click = (at: number, button: number, x: number, y: number, holdMs = 60): void => {
    steps.push({ at, mouse: { type: 'down', button, x, y } });
    steps.push({ at: at + holdMs, mouse: { type: 'up', button, x, y } });
  };
  click(25_000, 1, 220, 150);
  click(25_200, 1, 220, 150); // double-click
  click(25_900, 2, 220, 150, 400); // right button held
  steps.push({ at: 26_800, mouse: { type: 'down', button: 1, x: 160, y: 200 } });
  for (let i = 1; i <= 6; i++) steps.push({ at: 26_800 + i * 60, mouse: { type: 'move', x: 160 + i * 14, y: 200 - i * 9 } });
  steps.push({ at: 27_400, mouse: { type: 'up', button: 1, x: 244, y: 146 } });
  for (const at of [27_900, 28_000, 28_100]) steps.push({ at, mouse: { type: 'wheel', rotation: 1, x: 220, y: 150 } });
  key('down', 'Ctrl', 28_700); // Ctrl + wheel: zoom, and how Windows sends a trackpad pinch
  for (const at of [28_800, 28_900]) steps.push({ at, mouse: { type: 'wheel', rotation: -1, x: 220, y: 150 } });
  key('up', 'Ctrl', 29_200);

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
      { at: 11_600, name: '08-vscode-format-document' },
      { at: 12_200, name: '09-vscode-toggle-terminal' },
      { at: 16_400, name: '10-every-key-typing' },
      { at: 16_800, name: '11-every-key-enter' },
      { at: 19_600, name: '12-alt-drag' },
      { at: 21_100, name: '13-alt-scroll' },
      { at: 24_100, name: '14-waiting' },
      { at: 25_250, name: 'ring-double-click', target: 'pointer' },
      { at: 26_150, name: 'ring-right-button', target: 'pointer' },
      { at: 27_200, name: 'ring-drag', target: 'pointer' },
      { at: 28_150, name: 'ring-scroll', target: 'pointer' },
      { at: 28_950, name: 'ring-zoom', target: 'pointer' },
    ],
    loopMs: 30_000,
  };
}
