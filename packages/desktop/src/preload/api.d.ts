import type { BadgeModel } from '@nkeys/core';

export interface NkeysApi {
  readonly platform: string;
  /** Subscribe to badge updates from the main process. Returns an unsubscribe function. */
  onBadge(callback: (badge: BadgeModel) => void): () => void;
}

declare global {
  interface Window {
    readonly nkeys: NkeysApi;
  }
}
