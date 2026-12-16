import type { Point, Rect } from '../canvas/geometry';

export const OPINION_SIZE = { w: 969, h: 308 };

/** Shared by canvas, pointer handling and hit testing. Keep circles round on a non-uniform resize. */
export function opinionLayout(it: Rect) {
  const k = Math.min(it.w / OPINION_SIZE.w, it.h / OPINION_SIZE.h);
  const panel = { x: it.x, y: it.y, w: it.w, h: it.h * 156 / OPINION_SIZE.h };
  const band = { x: it.x + 13 * k, y: it.y + 55 * k, w: it.w - 26 * k, h: panel.h - 90 * k };
  const tray = { x: it.x + (it.w - 213 * k) / 2, y: it.y + it.h - 113 * k, w: 213 * k, h: 113 * k };
  return { panel, band, tray, k };
}

/** A marker stores fractions of the usable band, including the extreme positions. */
export function opinionPoint(band: Rect, radius: number, p: Point): Point {
  return { x: band.x + radius + p.x * (band.w - 2 * radius), y: band.y + radius + p.y * (band.h - 2 * radius) };
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function opinionPosition(band: Rect, radius: number, p: Point): Point {
  return { x: clamp((p.x - band.x - radius) / (band.w - 2 * radius)), y: clamp((p.y - band.y - radius) / (band.h - 2 * radius)) };
}

// Scatter small groups as in the design. For a busy board use rows so each marker remains reachable.
const slots = [[43,32], [110,31], [179,25], [46,78], [87,62], [122,90], [152,63], [76,22]];
export function traySlot(tray: Rect, i: number, n: number) {
  const k = tray.w / 213;
  if (n <= slots.length) {
    const [x, y] = n === 1 ? [106.5, 56.5] : slots[i];
    return { x: tray.x + x * k, y: tray.y + y * k, r: 15 * k };
  }
  const cols = Math.ceil(Math.sqrt(n * 2)), rows = Math.ceil(n / cols);
  const dx = tray.w / cols, dy = tray.h / rows;
  return { x: tray.x + (i % cols + .5) * dx, y: tray.y + (Math.floor(i / cols) + .5) * dy, r: Math.min(15 * k, dx * .46, dy * .46) };
}
