import type { PackStore } from '@nkeys/catalog';
import { Engine, KEYCODES, PointerTracker, type BadgeModel, type Platform, type PointerSignal } from '@nkeys/core';
import { DEMO_APP_ID, demoScript } from './demoScript';

export interface DemoOptions {
  readonly platform: Platform;
  readonly store: PackStore;
  readonly send: (badge: BadgeModel) => void;
  /** Replay forever (default) or stop after one loop. */
  readonly loop?: boolean;
  /** Called at each scripted scene, e.g. to take a screenshot. */
  readonly onShot?: (name: string, target: 'overlay' | 'pointer') => void | Promise<void>;
  /** Mouse ring and widget (D27): signals, and where the demo pointer is. */
  readonly pointer?: (signal: PointerSignal) => void;
  readonly placePointer?: (x: number, y: number) => void;
}

export interface DemoRun {
  stop(): void;
  /** Resolves when a non-looping demo finishes (or the demo is stopped). */
  readonly done: Promise<void>;
}

/** Replay the scripted session (Photoshop, then VS Code) through the real engine and packs, on real timers. */
export function startDemo(options: DemoOptions): DemoRun {
  const script = demoScript(options.platform);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopped = false;
  let finish: () => void = () => {};
  const done = new Promise<void>((resolve) => (finish = resolve));

  const after = (ms: number, fn: () => void): void => {
    const t = setTimeout(() => {
      timers.delete(t);
      if (!stopped) fn();
    }, ms);
    timers.add(t);
  };

  const runLoop = (): void => {
    const engine = new Engine({ platform: options.platform });
    const pointer = new PointerTracker();
    let ctrl = false;
    engine.setPack(options.store.active(DEMO_APP_ID) ?? null);
    const start = Date.now();
    for (const step of script.steps) {
      after(step.at, () => {
        if ('pack' in step) {
          engine.setPack(options.store.active(step.pack) ?? null);
          return;
        }
        if ('mode' in step) {
          engine.setDisplayMode(step.mode);
          return;
        }
        if ('mouse' in step) {
          if (step.mouse.x !== undefined && step.mouse.y !== undefined) options.placePointer?.(step.mouse.x, step.mouse.y);
          for (const signal of pointer.handle({ ...step.mouse, time: start + step.at }, { zoom: ctrl })) options.pointer?.(signal);
          for (const badge of engine.handleMouse({ ...step.mouse, time: start + step.at })) options.send(badge);
          return;
        }
        if (step.event.keycode === KEYCODES.Ctrl || step.event.keycode === KEYCODES.CtrlRight) ctrl = step.event.type === 'down';
        for (const badge of engine.handle({ ...step.event, time: start + step.at })) options.send(badge);
      });
    }
    for (const shot of script.shots) after(shot.at, () => void options.onShot?.(shot.name, shot.target ?? 'overlay'));
    after(script.loopMs, () => (options.loop === false ? finish() : runLoop()));
  };

  runLoop();
  return {
    stop() {
      stopped = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      finish();
    },
    done,
  };
}
