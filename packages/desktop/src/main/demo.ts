import type { PackStore } from '@nkeys/catalog';
import { Engine, type BadgeModel, type Platform } from '@nkeys/core';
import { DEMO_APP_ID, demoScript } from './demoScript';

export interface DemoOptions {
  readonly platform: Platform;
  readonly store: PackStore;
  readonly send: (badge: BadgeModel) => void;
  /** Replay forever (default) or stop after one loop. */
  readonly loop?: boolean;
  /** Called at each scripted scene, e.g. to take a screenshot. */
  readonly onShot?: (name: string) => void | Promise<void>;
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
          for (const badge of engine.handleMouse({ ...step.mouse, time: start + step.at })) options.send(badge);
          return;
        }
        for (const badge of engine.handle({ ...step.event, time: start + step.at })) options.send(badge);
      });
    }
    for (const shot of script.shots) after(shot.at, () => void options.onShot?.(shot.name));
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
