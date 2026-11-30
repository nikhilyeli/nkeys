/**
 * The global keyboard hook (uiohook-napi). Loaded lazily so a missing or broken native binary becomes
 * a guided error instead of a crash at startup.
 */

export type KeyListener = (type: 'down' | 'up', keycode: number) => void;

interface UiohookLike {
  on(event: 'keydown' | 'keyup', listener: (e: { keycode: number }) => void): unknown;
  removeAllListeners(event?: string): unknown;
  start(): void;
  stop(): void;
}

export class KeyboardHook {
  #hook: UiohookLike | undefined;
  #running = false;

  get running(): boolean {
    return this.#running;
  }

  /** Start listening. Resolves to an error message instead of throwing. */
  async start(listener: KeyListener): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.#running) return { ok: true };
    try {
      const { uIOhook } = (await import('uiohook-napi')) as unknown as { uIOhook: UiohookLike };
      uIOhook.removeAllListeners('keydown');
      uIOhook.removeAllListeners('keyup');
      uIOhook.on('keydown', (e) => listener('down', e.keycode));
      uIOhook.on('keyup', (e) => listener('up', e.keycode));
      uIOhook.start();
      this.#hook = uIOhook;
      this.#running = true;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  stop(): void {
    if (!this.#running || !this.#hook) return;
    try {
      this.#hook.stop();
    } catch {
      // Already stopped by the OS; nothing to clean up.
    }
    this.#hook.removeAllListeners('keydown');
    this.#hook.removeAllListeners('keyup');
    this.#running = false;
  }
}
