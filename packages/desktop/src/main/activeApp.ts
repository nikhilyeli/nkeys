import type { ForegroundApp } from '@nkeys/catalog';

/** Focused-app identity and polling (PLAN §6.5). Pure: the native lookup is injected (see foreground.ts). */

/** The subset of a get-windows result nKeys reads. The window title is never used. */
export interface WindowLike {
  readonly platform: 'windows' | 'macos' | 'linux';
  readonly owner: {
    readonly name: string;
    readonly processId: number;
    readonly path?: string;
    readonly bundleId?: string;
  };
}

export type ForegroundIdentity = ForegroundApp & { readonly pid?: number };

const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? '';

/** Reduce a window to the app identity packs match on: exe (Windows), bundle id (macOS) or WM_CLASS (Linux). */
export function identify(window: WindowLike | undefined): ForegroundIdentity | undefined {
  if (!window) return undefined;
  const pid = window.owner.processId;
  switch (window.platform) {
    case 'windows': {
      const exe = window.owner.path ? baseName(window.owner.path) : '';
      return exe ? { platform: 'win', exe, pid } : undefined;
    }
    case 'macos':
      return window.owner.bundleId ? { platform: 'mac', bundleId: window.owner.bundleId, pid } : undefined;
    case 'linux':
      return window.owner.name ? { platform: 'linux', wmClass: window.owner.name, pid } : undefined;
  }
}

export function sameApp(a: ForegroundIdentity | undefined, b: ForegroundIdentity | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.platform === b.platform && a.exe === b.exe && a.bundleId === b.bundleId && a.wmClass === b.wmClass && a.pid === b.pid;
}

export interface WatcherOptions {
  readonly detect: () => Promise<WindowLike | undefined>;
  readonly onChange: (app: ForegroundIdentity | undefined) => void;
  /** Delay between the end of one lookup and the start of the next. Default 500 ms (PLAN §6.5). */
  readonly intervalMs?: number;
  /** Called once per distinct error message; polling continues. */
  readonly onError?: (message: string) => void;
}

/** Polls the focused app and reports changes. Lookups never overlap. */
export class ActiveAppWatcher {
  readonly #options: WatcherOptions;
  readonly #seenErrors = new Set<string>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running = false;
  #hasLast = false;
  #last: ForegroundIdentity | undefined;

  constructor(options: WatcherOptions) {
    this.#options = options;
  }

  start(): void {
    if (this.#running) return;
    this.#running = true;
    void this.#tick();
  }

  stop(): void {
    this.#running = false;
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  async #tick(): Promise<void> {
    try {
      const current = identify(await this.#options.detect());
      if (!this.#running) return;
      if (!this.#hasLast || !sameApp(current, this.#last)) {
        this.#hasLast = true;
        this.#last = current;
        this.#options.onChange(current);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!this.#seenErrors.has(message)) {
        this.#seenErrors.add(message);
        this.#options.onError?.(message);
      }
    }
    if (this.#running) this.#timer = setTimeout(() => void this.#tick(), this.#options.intervalMs ?? 500);
  }
}
