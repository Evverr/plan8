import type { Editor } from './editor';
import { clamp, MAX_Z } from './camera';
import { pointerKind, SELECTION_HOLD_MS } from '../device';
import { linkBox, SIDES, type Point } from '../canvas/geometry';
import { onBranchSide, tabPoint } from '../labs/sideTabs';
import type { Item, Side } from '../model/types';

/** Per-editor touch behavior. A hybrid device can switch input on every gesture. */
export class TouchInput {
  active = false;
  private holdTimer?: ReturnType<typeof setTimeout>;
  // Some browsers send contextmenu only after the finger lifts.
  heldForSelection = false;

  beginHold(select: () => void): void {
    this.cancelHold();
    this.holdTimer = setTimeout(select, SELECTION_HOLD_MS);
  }

  cancelHold(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
  }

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

// Keep pending touches out of the editor’s pointer set. A resting palm must never
// start a stroke, end a pen gesture or turn it into a pinch.
export class StylusNavigation {
  private dragStart?: Point;
  private tap?: { starts: Map<number, Point>; time: number };
  private fingers = new Map<number, Point>();
  private pinch?: { distance: number; zoom: number; anchor: Point };

  clear() {
    this.tap = undefined;
    this.dragStart = undefined;
    this.fingers.clear();
    this.pinch = undefined;
  }

  down(ed: Editor, e: PointerEvent) {
    e.preventDefault();
    if (ed.pointers.size || this.fingers.size >= 2) { this.tap = undefined; return; }
    ed.canvas!.setPointerCapture(e.pointerId);
    const p = ed.local(e);
    if (!this.fingers.size) this.tap = { starts: new Map(), time: e.timeStamp };
    // Contact size varies by tablet and pressure. Reject palms by pen activity,
    // duration and motion instead of discarding ordinary wide fingertip taps.
    if (this.tap?.starts.size === 2) this.tap = undefined;
    this.tap?.starts.set(e.pointerId, p);
    this.dragStart = this.fingers.size ? undefined : p;
    this.fingers.set(e.pointerId, p);
    const [a, b] = this.fingers.values();
    if (!b) return;
    this.pinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      zoom: ed.cam.z,
      anchor: ed.toWorld((a.x + b.x) / 2, (a.y + b.y) / 2),
    };
  }

  private checkTap(e: PointerEvent, p: Point) {
    if (!this.tap) return;
    const start = this.tap.starts.get(e.pointerId);
    if (!start || e.timeStamp - this.tap.time > 400 ||
      Math.hypot(p.x - start.x, p.y - start.y) > 10) this.tap = undefined;
  }

  move(ed: Editor, e: PointerEvent) {
    if (!this.fingers.has(e.pointerId) || ed.pointers.size) return;
    const p = ed.local(e);
    this.checkTap(e, p);
    this.fingers.set(e.pointerId, p);
    const start = this.dragStart;
    if (start && Math.hypot(p.x - start.x, p.y - start.y) > 10) {
      this.dragStart = undefined;
      return start;
    }
    // Small involuntary movements during a two-finger tap must not zoom the board.
    if (!this.pinch || this.tap) return;
    const [a, b] = this.fingers.values();
    const { zoom, distance, anchor } = this.pinch;
    const z = clamp(zoom * Math.hypot(a.x - b.x, a.y - b.y) / distance, ed.minZoom(), MAX_Z);
    ed.cam = { z, x: (a.x + b.x) / 2 - anchor.x * z, y: (a.y + b.y) / 2 - anchor.y * z };
    ed.needsFit = false;
    ed.camChanged();
  }

  release(ed: Editor, e: PointerEvent): { point: Point; menu: boolean } | undefined {
    if (!this.fingers.has(e.pointerId)) return;
    if (e.type !== 'pointerup' || ed.pointers.size) { this.up(e.pointerId); return; }
    this.checkTap(e, ed.local(e));
    this.fingers.delete(e.pointerId);
    this.pinch = undefined;
    if (this.fingers.size || !this.tap) return;
    const [a, b] = this.tap.starts.values();
    this.tap = undefined;
    return b ? { point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, menu: true }
      : { point: a, menu: false };
  }

  up(id: number) {
    // Normal capture loss follows pointerup, including the first finger of a pair.
    if (this.fingers.has(id)) this.clear();
  }
}
