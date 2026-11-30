/**
 * A tiny keycap icon drawn in code, so the tray needs no image assets yet (real icons come with packaging, phase 10).
 * Returns raw BGRA pixels for `nativeImage.createFromBitmap`.
 */
export function trayIconBitmap(size: number, rgb: readonly [number, number, number]): Buffer {
  const buf = Buffer.alloc(size * size * 4);
  const inset = 2;
  const stroke = Math.max(2, Math.round(size / 12));
  const radius = size / 5;

  const inRoundedRect = (x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number): boolean => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.min(Math.max(x, x0 + r), x1 - r);
    const cy = Math.min(Math.max(y, y0 + r), y1 - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };

  const outer = [inset, inset, size - inset, size - inset] as const;
  const inner = [inset + stroke, inset + stroke, size - inset - stroke, size - inset - stroke] as const;
  const barTop = Math.round(size * 0.62);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const outline = inRoundedRect(px, py, ...outer, radius) && !inRoundedRect(px, py, ...inner, Math.max(0, radius - stroke));
      const spacebar = px >= size * 0.3 && px <= size * 0.7 && py >= barTop && py <= barTop + stroke;
      if (outline || spacebar) {
        const i = (y * size + x) * 4;
        buf[i] = rgb[2];
        buf[i + 1] = rgb[1];
        buf[i + 2] = rgb[0];
        buf[i + 3] = 255;
      }
    }
  }
  return buf;
}
