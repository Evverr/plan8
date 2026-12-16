import type { Point, Rect } from '../canvas/geometry';
import type { Item } from '../model/types';

export const OPINION_SIZE = { w: 969, h: 308 };

/** Shared by canvas, pointer handling and hit testing. Keep circles round on a non-uniform resize. */
export function opinionLayout(it: Rect) {
  const k = Math.min(it.w / OPINION_SIZE.w, it.h / OPINION_SIZE.h);
  const panel = { x: it.x, y: it.y, w: it.w, h: it.h * 156 / OPINION_SIZE.h };
  const band = { x: it.x + 13 * k, y: it.y + 55 * k, w: it.w - 26 * k, h: panel.h - 90 * k };
  const tray = { x: it.x + (it.w - 213 * k) / 2, y: it.y + it.h - 113 * k, w: 213 * k, h: 113 * k };
  return { panel, band, tray, k };
}

// Fixed scattered starting positions keep the tray identical for all viewers and during a drag.
const slots = [
  [106.5, 56.5, 'blue'], [33, 35, 'pink'], [76, 23, 'yellow'], [155, 28, 'green'],
  [51, 82, 'purple'], [132, 88, 'red'], [181, 69, 'teal'],
] as const;

export type OpinionPlacement = Point & {
  space?: 'tray' | 'board'; participantId?: string; initials: string; color: string; order?: number;
};

export function opinionPosition(it: Rect, p: Point) {
  const { tray } = opinionLayout(it);
  const inTray = p.x >= tray.x && p.x <= tray.x + tray.w && p.y >= tray.y && p.y <= tray.y + tray.h;
  const box = inTray ? tray : it;
  // Unbounded fractions preserve the exact drop, even beyond the two panels.
  return { space: inTray ? 'tray' as const : 'board' as const, x: (p.x - box.x) / box.w, y: (p.y - box.y) / box.h };
}

export function opinionCircles(it: Item) {
  const { tray, band, k } = opinionLayout(it), r = 15 * k;
  const circles = slots.map(([x, y, swatch], i) => ({
    id: 'tray-' + i, x: tray.x + x * k, y: tray.y + y * k, r, swatch,
    placement: undefined as OpinionPlacement | undefined,
  }));
  for (const [id, value] of Object.entries(it)) {
    if (!id.startsWith('opinion:')) continue;
    const placement = value as OpinionPlacement;
    // Older boards may still contain a returned copy. The tray has its own seven sources.
    if (!Number.isFinite(placement?.x) || !Number.isFinite(placement.y) || placement.space === 'tray') continue;
    // Original per-user answers were stored relative to the inset gradient.
    const box = placement.space === 'board' ? it
      : { x: band.x + r, y: band.y + r, w: band.w - 2 * r, h: band.h - 2 * r };
    const x = box.x + placement.x * box.w, y = box.y + placement.y * box.h;
    circles.push({ id, x, y, r, placement, swatch: 'blue' });
  }
  return circles.sort((a, b) => (a.placement?.order ?? 0) - (b.placement?.order ?? 0));
}

export function opinionCircleAt(it: Item, p: Point) {
  return opinionCircles(it).reverse().find(m => Math.hypot(m.x - p.x, m.y - p.y) <= m.r);
}
