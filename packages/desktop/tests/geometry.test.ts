import { describe, expect, it } from 'vitest';
import { OVERLAY_SIZE, overlayBounds, pickDisplay } from '../src/main/geometry.ts';

describe('overlayBounds', () => {
  it('centres horizontally in the work area, 24 px above its bottom edge', () => {
    expect(overlayBounds({ x: 0, y: 0, width: 1920, height: 1040 })).toEqual({
      x: 510,
      y: 1040 - OVERLAY_SIZE.height - 24,
      width: OVERLAY_SIZE.width,
      height: OVERLAY_SIZE.height,
    });
  });

  it('respects a work area offset (second display, top or left taskbar)', () => {
    const b = overlayBounds({ x: 1920, y: 40, width: 2560, height: 1400 });
    expect(b.x).toBe(1920 + (2560 - OVERLAY_SIZE.width) / 2);
    expect(b.y).toBe(40 + 1400 - OVERLAY_SIZE.height - 24);
  });

  it('shrinks to fit a narrow work area, keeping a 16 px side margin', () => {
    const b = overlayBounds({ x: 0, y: 0, width: 800, height: 600 });
    expect(b.width).toBe(768);
    expect(b.x).toBe(16);
  });

  it('returns whole pixels', () => {
    const b = overlayBounds({ x: 0, y: 0, width: 1367, height: 767 });
    for (const v of Object.values(b)) expect(Number.isInteger(v)).toBe(true);
  });
});

describe('pickDisplay', () => {
  const primary = { id: 1 };
  const second = { id: 2 };

  it('uses the preferred display when it is connected', () => {
    expect(pickDisplay([primary, second], 2, primary)).toBe(second);
  });

  it('falls back to the primary display when the preferred one is gone', () => {
    expect(pickDisplay([primary], 2, primary)).toBe(primary);
    expect(pickDisplay([primary, second], undefined, primary)).toBe(primary);
  });
});
