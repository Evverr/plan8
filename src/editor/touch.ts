import type { Editor } from './editor';
import { pinchZoom } from './camera';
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

  beginHold(select: () => void, pressedAt: number): void {
    this.cancelHold();
    // Count from contact even while the first finger could still be joined by a second.
    const elapsed = Math.max(0, performance.now() - pressedAt);
    this.holdTimer = setTimeout(select, Math.max(0, SELECTION_HOLD_MS - elapsed));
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

const TAP_MS = 400;

// Recognise a pair before either finger can activate a tool. In stylus-only
// mode a single finger is restricted to selection and manipulation as before.
export class TouchNavigation {
  private single?: { id: number; act: () => void; timer: ReturnType<typeof setTimeout> };

  private cancelSingle() {
    clearTimeout(this.single?.timer);
    this.single = undefined;
  }

  // Start ordinary gestures at the original contact, on movement or release.
  // A stationary hold also commits, in time for long-press selection.
  commitSingle(e: PointerEvent) {
    const pending = this.single;
    if (!pending || pending.id !== e.pointerId) return;
    this.clear();
    pending.act();
  }

  tracks(id: number) { return this.fingers.has(id); }
  get paired() { return this.fingers.size === 2; }

  private dragStart?: Point;
  private tap?: { starts: Map<number, Point>; time: number };
  private fingers = new Map<number, Point>();
  private pinch?: { distance: number; zoom: number; anchor: Point };

  clear() {
    this.cancelSingle();
    this.tap = undefined;
    this.dragStart = undefined;
    this.fingers.clear();
    this.pinch = undefined;
  }

  down(ed: Editor, e: PointerEvent, single?: () => void) {
    if (!single) e.preventDefault();
    if (ed.pointers.size || this.fingers.size >= 2) { this.tap = undefined; return; }
    ed.canvas!.setPointerCapture(e.pointerId);
    const p = ed.local(e);
    if (!this.fingers.size) {
      this.tap = { starts: new Map(), time: e.timeStamp };
      if (single) {
        const timer = setTimeout(() => this.commitSingle(e), TAP_MS);
        this.single = { id: e.pointerId, act: single, timer };
      }
    } else {
      this.cancelSingle();
    }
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
    if (!start || e.timeStamp - this.tap.time > TAP_MS ||
      Math.hypot(p.x - start.x, p.y - start.y) > 10) this.tap = undefined;
  }

  move(ed: Editor, e: PointerEvent) {
    if (!this.fingers.has(e.pointerId) || ed.pointers.size) return;
    const p = ed.local(e);
    this.checkTap(e, p);
    this.fingers.set(e.pointerId, p);
    const start = this.dragStart;
    if (this.single && start) {
      if (Math.hypot(p.x - start.x, p.y - start.y) >= 3) this.commitSingle(e);
      return;
    }
    if (start && Math.hypot(p.x - start.x, p.y - start.y) > 10) {
      this.dragStart = undefined;
      return start;
    }
    // Small involuntary movements during a two-finger tap must not zoom the board.
    if (!this.pinch || this.tap) return;
    const [a, b] = this.fingers.values();
    const { zoom, distance, anchor } = this.pinch;
    const z = pinchZoom(ed, zoom * Math.hypot(a.x - b.x, a.y - b.y) / distance);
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
