import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { isLocked } from './labs';
import { arcMiddle, bendAt, center, fromLocal, toLocal, inkNodes, flattenPath, pathNodes, samePoint, type PathNode, type Point } from '../canvas/geometry';

/**
 * Paths drawn with "Перо" (src/labs): a figure (a polygon with corners of its own) or a line (an ink
 * line through its corners), each corner sharp or smooth, with handles for the curves either side.
 * Their nodes are changed in "правка узлов": a double click on one shows them all, each corner and
 * handle dragged (a handle turning its pair along, but with Alt), a double click on a corner making it
 * sharp or smooth; Esc, Enter or a click elsewhere leaves it.
 */

/** Whether an item is a path whose nodes can be changed (not turned: its nodes are on the board). */
export const editablePath = (it?: Item | null): it is Item => !!it && !it.rot && !it.host && !it.inst
  && ((it.type === 'polygon' && !!it.vx && !it.shape) || (it.type === 'ink' && !!it.sharp));

/** A path's nodes on the board. */
export function nodesOf(it: Item): PathNode[] {
  if (it.type === 'polygon') return pathNodes(it.vx ?? [], it.vh, (x, y) => ({ x: it.x + x * it.w, y: it.y + y * it.h }));
  return inkNodes(it);
}

const curved = (nodes: PathNode[]) => nodes.some((n) => !samePoint(n.i, n.p) || !samePoint(n.o, n.p));
const r1 = (v: number) => Math.round(v * 10) / 10, r4 = (v: number) => Math.round(v * 10000) / 10000;

/** What makes an item (a figure or a line) go through these nodes, boxed around its outline. */
export function shapedBy(it: Pick<Item, 'type' | 'sw' | 'w' | 'iw'>, nodes: PathNode[]): Partial<Item> {
  const figure = it.type === 'polygon', flat = flattenPath(nodes, figure);
  const k = figure ? 1 : it.w / (it.iw || it.w || 1), sw = figure ? 0 : (it.sw ?? 2) * k, pad = sw / 2;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of flat) {
    left = Math.min(left, p.x); top = Math.min(top, p.y);
    right = Math.max(right, p.x); bottom = Math.max(bottom, p.y);
  }
  const x = r1(left - pad), y = r1(top - pad);
  const w = Math.max(1, r1(right + pad - x)), h = Math.max(1, r1(bottom + pad - y));
  const has = curved(nodes);
  if (figure) {
    const u = (p: Point) => [r4((p.x - x) / w), r4((p.y - y) / h)];
    return { x, y, w, h, vx: nodes.flatMap((n) => u(n.p)), vh: has ? nodes.flatMap((n) => [...u(n.i), ...u(n.o)]) : undefined };
  }
  const u = (p: Point) => [r4(p.x - x), r4(p.y - y)];
  const bends = nodes.slice(0, -1).map(n => n.bend ?? 0);
  return { x, y, w, h, bends: bends.some(Boolean) ? bends : undefined, iw: w, sw: r4(sw), pts: nodes.flatMap((n) => u(n.p)), ph: has ? nodes.flatMap((n) => [...u(n.i), ...u(n.o)]) : undefined };
}

// Reboxing a rotated stroke moves its rotation centre. Keep the edited points in place.
function rebox(it: Item, nodes: PathNode[]): Partial<Item> {
  const patch = shapedBy(it, nodes);
  if (it.rot) {
    const c = center({ ...it, ...patch }), world = fromLocal(it, c);
    patch.x = patch.x! + world.x - c.x;
    patch.y = patch.y! + world.y - c.y;
  }
  return patch;
}

export function penWidth(it: Item): number {
  return (it.sw ?? 2) * it.w / (it.iw || it.w || 1);
}

export function withPenWidth(it: Item, width: number): Partial<Item> {
  return rebox({ ...it, sw: width, iw: it.w }, inkNodes(it));
}

type Grip = { index: number; part: 'p' | 'bend'; p: Point };
function grips(it: Item): Grip[] {
  const nodes = inkNodes(it);
  const out: Grip[] = nodes.map(({ p }, index) => ({ index, part: 'p', p }));
  for (let i = 0; i + 1 < nodes.length; i++) {
    const a = nodes[i], b = nodes[i + 1];
    // Keep existing free Bézier handles editable without changing their curve.
    if (samePoint(a.o, a.p) && samePoint(b.i, b.p) && !samePoint(a.p, b.p))
      out.push({ index: i, part: 'bend', p: arcMiddle(a.p, b.p, a.bend) });
  }
  return out;
}

function hasGrips(it?: Item): it is Item {
  return !!it && it.type === 'ink' && !!it.sharp && !it.host && !it.inst && !isLocked(it);
}

export function penGripAt(ed: Editor, it: Item | undefined, w: Point): Grip | undefined {
  if (!hasGrips(it) || editing === it.id) return;
  const local = toLocal(it, w);
  let closest: Grip | undefined, distance = ed.reach(8);
  for (const grip of grips(it)) {
    const d = Math.hypot(grip.p.x - local.x, grip.p.y - local.y);
    if (d < distance) { closest = grip; distance = d; }
  }
  return closest;
}

export function pressPenGrip(ed: Editor, it: Item, grip: Grip, w: Point): void {
  ed.board.beginGesture();
  ed.gesture = { type: 'pathNode', id: it.id, index: grip.index, part: grip.part,
    start: toLocal(it, w), nodes: inkNodes(it), original: it };
}

function drawPenGrips(ctx: CanvasRenderingContext2D, ed: Editor, it: Item) {
  ctx.save();
  ctx.lineWidth = 1.5;
  for (const grip of grips(it)) {
    const p = ed.toScreen(fromLocal(it, grip.p)), mid = grip.part === 'bend';
    ctx.fillStyle = mid ? '#4DA3FF' : '#fff';
    ctx.strokeStyle = mid ? '#fff' : '#4DA3FF';
    ctx.beginPath(); ctx.arc(p.x, p.y, mid ? 4 : 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// The path whose nodes are being changed, and the last press on a corner (a double click there).
let editing: string | null = null;
let lastTap = { t: 0, index: -1 };

export const nodeEditing = () => editing;

export function startNodeEdit(ed: Editor, id: string): void {
  editing = id;
  ed.setSelection([id]);
  ed.requestRender();
}

export function stopNodeEdit(ed: Editor): void {
  if (!editing) return;
  editing = null;
  ed.requestRender();
}

/** What of the path being changed is at screen point `sp`: a handle (of a smooth corner) or a corner. */
function partAt(ed: Editor, it: Item, sp: Point): { index: number; part: 'p' | 'i' | 'o' } | null {
  let best: { index: number; part: 'p' | 'i' | 'o' } | null = null;
  let distance = ed.touch.reach(7);
  for (const [index, n] of nodesOf(it).entries()) {
    for (const part of ['p', 'i', 'o'] as const) {
      if (part !== 'p' && samePoint(n[part], n.p)) continue;
      const s = ed.toScreen(n[part]), d = Math.hypot(s.x - sp.x, s.y - sp.y);
      if (d <= distance) { best = { index, part }; distance = d; }
    }
  }
  return best;
}

/** A press while nodes are being changed: a corner or a handle taken to drag (a corner pressed twice
 *  made sharp or smooth); false when it's elsewhere (and changing them is over). */
export function pressNode(ed: Editor, sp: Point, w: Point): boolean {
  const it = editing ? ed.board.get(editing) : undefined;
  if (!editablePath(it)) { editing = null; return false; }
  const at = partAt(ed, it, sp);
  if (!at) { stopNodeEdit(ed); return false; }
  const now = performance.now();
  if (at.part === 'p' && lastTap.index === at.index && now - lastTap.t < 380) {
    lastTap = { t: 0, index: -1 };
    toggleSmooth(ed, it, at.index);
    return true;
  }
  if (at.part === 'p') lastTap = { t: now, index: at.index };
  ed.board.beginGesture();
  ed.gesture = { type: 'pathNode', id: it.id, index: at.index, part: at.part, start: w, nodes: nodesOf(it) };
  return true;
}

/** A corner or handle dragged by `d` from where it was: a handle turns its pair along, opposite, keeping
 *  that one's length (but with Alt, or when the pair is on its corner). */
export function moveNode(ed: Editor, g: { id: string; index: number; part: 'p' | 'i' | 'o' | 'bend'; start: Point; nodes: PathNode[]; original?: Item }, w: Point, alt: boolean): void {
  const it = ed.board.get(g.id);
  if (!it) return;
  if (g.original) w = toLocal(g.original, w);
  const d = { x: w.x - g.start.x, y: w.y - g.start.y }, add = (p: Point) => ({ x: p.x + d.x, y: p.y + d.y });
  const nodes = g.nodes.map((n) => ({ ...n })), n = nodes[g.index], was = g.nodes[g.index];
  if (g.part === 'bend') {
    const end = nodes[g.index + 1].p;
    const bend = bendAt(n.p, end, add(arcMiddle(n.p, end, n.bend)), 3 / ed.cam.z);
    if (bend) n.bend = bend;
    else delete n.bend;
  } else if (g.part === 'p') nodes[g.index] = { ...was, p: add(was.p), i: add(was.i), o: add(was.o) };
  else {
    const other = g.part === 'o' ? 'i' : 'o', moved = add(was[g.part]);
    n[g.part] = moved;
    if (g.part === 'o') delete n.bend;
    else if (g.index) delete nodes[g.index - 1].bend;
    const len = Math.hypot(was[other].x - was.p.x, was[other].y - was.p.y), dx = moved.x - was.p.x, dy = moved.y - was.p.y, l = Math.hypot(dx, dy);
    if (!alt && len > 0.5 && l > 0.5) n[other] = { x: was.p.x - (dx / l) * len, y: was.p.y - (dy / l) * len };
  }
  ed.board.update(it.id, rebox(g.original ?? it, nodes));
}

/** A corner made smooth (handles along its neighbours, a third of the way to each) or sharp. */
function toggleSmooth(ed: Editor, it: Item, index: number): void {
  const nodes = nodesOf(it), n = nodes[index], closed = it.type === 'polygon';
  if (!samePoint(n.i, n.p) || !samePoint(n.o, n.p)) nodes[index] = { p: n.p, i: n.p, o: n.p };
  else {
    const prev = nodes[index - 1] ?? (closed ? nodes[nodes.length - 1] : null), next = nodes[index + 1] ?? (closed ? nodes[0] : null);
    if (prev) delete prev.bend;
    const a = prev?.p ?? n.p, b = next?.p ?? n.p, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    const li = prev ? Math.hypot(n.p.x - a.x, n.p.y - a.y) / 3 : 0, lo = next ? Math.hypot(b.x - n.p.x, b.y - n.p.y) / 3 : 0;
    nodes[index] = { p: n.p, i: { x: n.p.x - (dx / l) * li, y: n.p.y - (dy / l) * li }, o: { x: n.p.x + (dx / l) * lo, y: n.p.y + (dy / l) * lo } };
  }
  ed.board.update(it.id, shapedBy(it, nodes));
}

/** Handles as lines from their corner to a dot; corners as small squares. Screen points `s`. */
export function drawNodes(ctx: CanvasRenderingContext2D, ed: Editor, nodes: PathNode[], hot = -1): void {
  ctx.save();
  ctx.strokeStyle = '#4DA3FF';
  ctx.lineWidth = 1;
  for (const n of nodes) {
    const p = ed.toScreen(n.p);
    for (const h of [n.i, n.o]) {
      if (samePoint(h, n.p)) continue;
      const q = ed.toScreen(h);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
    }
  }
  nodes.forEach((n, i) => {
    const p = ed.toScreen(n.p);
    ctx.fillStyle = i === hot ? '#4DA3FF' : '#fff';
    ctx.fillRect(Math.round(p.x) - 3.5, Math.round(p.y) - 3.5, 7, 7);
    ctx.strokeRect(Math.round(p.x) - 3.5, Math.round(p.y) - 3.5, 7, 7);
  });
  ctx.restore();
}

/** The nodes of the path being changed, while it's still the one picked. */
export function drawEditedPath(ctx: CanvasRenderingContext2D, ed: Editor): void {
  const it = ed.selection.size === 1 ? ed.board.get([...ed.selection][0]) : undefined;
  if (editablePath(it) && editing === it.id) return drawNodes(ctx, ed, nodesOf(it));
  editing = null;
  if (hasGrips(it) && ed.tool === 'select') drawPenGrips(ctx, ed, it);
}
