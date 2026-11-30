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

describe('overlayBounds — placement presets, offsets and size (D25)', () => {
  const wa = { x: 0, y: 0, width: 1920, height: 1040 };
  const at = (placement: Parameters<typeof overlayBounds>[1]) => overlayBounds(wa, placement);

  it('anchors to each preset with a 24 px edge margin', () => {
    expect(at({ position: 'top-left' })).toMatchObject({ x: 24, y: 24 });
    expect(at({ position: 'top-center' })).toMatchObject({ x: 510, y: 24 });
    expect(at({ position: 'top-right' })).toMatchObject({ x: 1920 - 900 - 24, y: 24 });
    expect(at({ position: 'bottom-left' })).toMatchObject({ x: 24, y: 1040 - 280 - 24 });
    expect(at({ position: 'bottom-center' })).toEqual(overlayBounds(wa));
    expect(at({ position: 'bottom-right' })).toMatchObject({ x: 996, y: 736 });
  });

  it('applies offsets and keeps the window on the display', () => {
    expect(at({ position: 'bottom-center', offsetX: 100, offsetY: -50 })).toMatchObject({ x: 610, y: 686 });
    expect(at({ position: 'top-left', offsetX: -500, offsetY: -500 })).toMatchObject({ x: 0, y: 0 });
    expect(at({ position: 'bottom-right', offsetX: 500, offsetY: 500 })).toMatchObject({ x: 1020, y: 760 });
  });

  it('scales the window with the size setting, within the work area', () => {
    expect(at({ scale: 1.5 })).toMatchObject({ width: 1350, height: 420 });
    expect(at({ scale: 0.75 })).toMatchObject({ width: 675, height: 210 });
    expect(overlayBounds({ x: 0, y: 0, width: 1280, height: 400 }, { scale: 1.75 })).toMatchObject({ width: 1248, height: 400 });
  });
});
