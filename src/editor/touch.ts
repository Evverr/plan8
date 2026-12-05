import { pointerKind } from '../device';
import { linkBox, SIDES, type Point } from '../canvas/geometry';
import { onBranchSide, tabPoint } from '../labs/sideTabs';
import type { Item, Side } from '../model/types';

/** Per-editor touch behavior. A hybrid device can switch input on every gesture. */
export class TouchInput {
  active = false;
  ring: string | null = null;
  expanded: Side | null = null;

  use(e: PointerEvent): void {
    this.active = pointerKind(e.pointerType) === 'touch';
    if (!this.active) this.clear();
  }

  clear(): void {
    this.expanded = null;
    this.ring = null;
  }

  reach(px: number): number {
    return this.active ? Math.max(px, 20) : px;
  }

  get dragThreshold(): number {
    return this.active ? 8 : 4;
  }

  /** Catch either the frame tab or the extended ball, including the gap during
   * animation. Keep the middle of even a small object available for moving it. */
  tabAt(item: Item, w: Point, zoom: number): Side | null {
    const box = linkBox(item);
    const corner = Math.hypot(w.x - box.x - box.w, w.y - box.y - box.h) * zoom;
    let best = Infinity, hit: Side | null = null;
    for (const side of SIDES) {
      if (onBranchSide(box, side, w)) continue;
      const edge = tabPoint(box, side, zoom, false);
      const tip = tabPoint(box, side, zoom, this.expanded === side);
      const horizontal = side === 'left' || side === 'right';
      const depth = (horizontal ? w.x - edge.x : w.y - edge.y)
        * (side === 'left' || side === 'top' ? -1 : 1) * zoom;
      const along = Math.abs(horizontal ? w.y - edge.y : w.x - edge.x) * zoom;
      const extent = Math.hypot(tip.x - edge.x, tip.y - edge.y) * zoom;
      const distance = Math.hypot(along, Math.max(0, -depth, depth - extent));
      // Allow a fingertip to land just inside the outline, but leave the centre free to drag.
      const inward = Math.min(20, 3 + (horizontal ? box.w : box.h) * zoom / 4);
      if (depth < -inward || distance > 22 || distance >= best) continue;
      // Prefer a closer corner handle where the two finger targets overlap.
      if (item.type !== 'mind' && corner < distance) continue;
      best = distance;
      hit = side;
    }
    return hit;
  }
}
