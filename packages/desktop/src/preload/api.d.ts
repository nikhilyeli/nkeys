import type { BadgeModel, PointerSignal } from '@nkeys/core';
import type { OverlayConfig } from '../shared/config';

export interface NkeysApi {
  readonly platform: string;
  /** Subscribe to badge updates from the main process. Returns an unsubscribe function. */
  onBadge(callback: (badge: BadgeModel) => void): () => void;
  /** Subscribe to overlay config changes (columns, timings). Returns an unsubscribe function. */
  onConfig(callback: (config: OverlayConfig) => void): () => void;
  /** Mouse ring and widget signals (D27). */
  onPointer(callback: (signal: PointerSignal) => void): () => void;
  /** Pointer position in the pointer window (D27). */
  onPointerAt(callback: (at: { x: number; y: number }) => void): () => void;
}

declare global {
  interface Window {
    readonly nkeys: NkeysApi;
  }
}
