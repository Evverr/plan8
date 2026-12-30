import type { Gesture } from '../editor/gestures';
import { lockLineAngle, snapLineEnd, snapRectangleEdge, snapVertex } from '../canvas/guides';
import { drawResizeHandle, handleOpacity } from '../canvas/renderer';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { isLocked } from './labs';
import { stretchArrowTail, taperedArrow } from './taperedArrow';
import { VERTEX_RADIUS, GRIP_STROKE, arrowPoints, arcMiddle, bendAt, center, distToSegment, fromLocal, toLocal, inkNodes, shapeLinePath, flattenPath, pathNodes, samePoint, type PathNode, type Point } from '../canvas/geometry';

/**
 * Paths drawn with "Перо" (src/labs): a figure (a polygon with corners of its own) or a line (an ink
 * line through its corners), each corner sharp or smooth, with handles for the curves either side.
 * Their nodes are changed in "правка узлов": a double click on one shows them all, each corner and
 * handle dragged (a handle turning its pair along, but with Alt), a double click on a corner making it
 * sharp or smooth; Esc, Enter or a click elsewhere leaves it.
 */

/** Whether an item is a path whose nodes can be changed (not turned: its nodes are on the board). */
export const editablePath = (it?: Item | null): it is Item => !!it && !it.shapeLine && !it.smartArrow && !it.rot && !it.host && !it.inst
  && ((it.type === 'polygon' && !!it.vx && !it.shape && !it.labelCenter) || (it.type === 'ink' && !!it.sharp));

/** A path's nodes on the board. */
export function nodesOf(it: Item): PathNode[] {
  if (it.type === 'polygon') return pathNodes(it.vx ?? [], it.vh, (x, y) => ({ x: it.x + x * it.w, y: it.y + y * it.h }));
  return inkNodes(it);
}

const curved = (nodes: PathNode[]) => nodes.some((n) => !samePoint(n.i, n.p) || !samePoint(n.o, n.p));
const r1 = (v: number) => Math.round(v * 10) / 10, r4 = (v: number) => Math.round(v * 10000) / 10000;

/** What makes an item (a figure or a line) go through these nodes, boxed around its outline. */
export function shapedBy(it: Pick<Item, 'type' | 'sw' | 'w' | 'iw' | 'inkStyle' | 'shapeLine' | 'arrowScale' | 'elbowRadius' | 'elbowCorners'>, nodes: PathNode[]): Partial<Item> {
  const figure = it.type === 'polygon';
  const flat = it.shapeLine === 'arrow' && nodes.length === 2 ? taperedArrow(nodes[0].p, nodes[1].p, it.arrowScale)
    : flattenPath(shapeLinePath(nodes, it.inkStyle, it), figure);
  const k = figure ? 1 : it.w / (it.iw || it.w || 1), sw = figure ? 0 : (it.sw ?? 2) * k, pad = sw / 2;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of flat) {
    left = Math.min(left, p.x); top = Math.min(top, p.y);
    right = Math.max(right, p.x); bottom = Math.max(bottom, p.y);
  }
  // Keep the filled arrow's bounds as precise as its two stored endpoints.
  const round = it.shapeLine === 'arrow' ? r4 : r1;
  const x = round(left - pad), y = round(top - pad);
  const w = Math.max(1, round(right + pad - x)), h = Math.max(1, round(bottom + pad - y));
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

// Move the endpoint on each dragged side independently. For a zero span
// use the other axis to decide which endpoint follows the corner.
export function stretchSegment(it: Item, delta: Point, sx: number, sy: number, symmetric: boolean): Partial<Item> {
  const [a, b] = inkNodes(it).map(n => ({ ...n.p }));
  const xSide = Math.sign(b.x - a.x), ySide = Math.sign(b.y - a.y);
  const move = (axis: 'x' | 'y', side: number, direction: number, other: number) => {
    if (!side) return;
    const moveB = direction ? direction === side : other >= 0;
    const [moving, fixed] = moveB ? [b, a] : [a, b];
    moving[axis] += delta[axis];
    if (symmetric) fixed[axis] -= delta[axis];
  };
  move('x', sx, xSide, ySide * sy);
  move('y', sy, ySide, xSide * sx);
  if (Math.hypot(b.x - a.x, b.y - a.y) < 1) return {};
  return rebox(it, (it.smartArrow ? arrowPoints(a, b) : [a, b]).map(p => ({ p, i: p, o: p })));
}

// Scale the path inside the stroke padding, then rebuild the actual bounds.
// Changing only the stored box scales both axes by its width in the ink renderer.
export function resizePenPath(it: Item, w: number, h: number, dl: number, dt: number): Partial<Item> {
  const width = penWidth(it);
  const scaleAxis = (v: number, oldSize: number, size: number) =>
    oldSize <= width + .1 ? size / 2 : size / 2 + (v - oldSize / 2) * Math.max(0, size - width) / (oldSize - width);
  const scale = (p: Point) => ({
    x: it.x + dl + scaleAxis(p.x - it.x, it.w, w),
    y: it.y + dt + scaleAxis(p.y - it.y, it.h, h),
  });
  const nodes = inkNodes(it).map(n => ({ ...n, p: scale(n.p), i: scale(n.i), o: scale(n.o) }));
  return rebox(it, it.smartArrow
    ? arrowPoints(nodes[0].p, nodes[1].p).map(p => ({ p, i: p, o: p }))
    : nodes);
}

export function penWidth(it: Item): number {
  return (it.sw ?? 2) * it.w / (it.iw || it.w || 1);
}

// Legacy smart arrows store their wings as extra vertices. Keep only the shaft
// when applying independent endpoint decorations.
export function restyleLine(it: Item, width: number): Partial<Item> {
  const nodes = inkNodes(it);
  return { ...rebox({ ...it, sw: width, iw: it.w }, it.smartArrow ? nodes.slice(0, 2) : nodes), smartArrow: undefined };
}

export function withLineStyle(it: Item, inkStyle: Item['inkStyle']): Partial<Item> {
  if (it.inkStyle === inkStyle) return {};
  const ends = inkNodes(it).map(({ p }) => ({ p, i: p, o: p }));
  return { inkStyle, ...rebox({ ...it, inkStyle }, ends) };
}

export function withPenWidth(it: Item, width: number): Partial<Item> {
  if (it.smartShape) return { sw: width };
  return rebox({ ...it, sw: width, iw: it.w }, inkNodes(it));
}

type Grip = { index: number; part: 'p' | 'bend'; p: Point };
export const shapeGripKey = (it: Item, grip: Grip) =>
  `${it.shapeLine === 'arrow' ? 'arrow' : 'line'}:${it.id}:${grip.part}:${grip.index}`;
function grips(it: Item): Grip[] {
  if (it.smartShape && it.type === 'ellipse') {
    // Off the axes so the connector tabs remain available.
    const c = center(it);
    return [
      { index: 0, part: 'p', p: { x: c.x + it.w * Math.SQRT1_2 / 2, y: c.y - it.h * Math.SQRT1_2 / 2 } },
      { index: 1, part: 'bend', p: { x: c.x - it.w / 4, y: c.y + it.h * Math.sqrt(3) / 4 } },
    ];
  }
  const nodes = nodesOf(it);
  const out: Grip[] = nodes.map(({ p }, index) => ({ index, part: 'p', p }));
  if (it.smartArrow) return out.slice(0, 2);
  if (it.smartShape || it.inkStyle || it.shapeLine === 'arrow') return out;
  for (let i = 0; i + 1 < nodes.length; i++) {
    const a = nodes[i], b = nodes[i + 1];
    // Keep existing free Bézier handles editable without changing their curve.
    if (samePoint(a.o, a.p) && samePoint(b.i, b.p) && !samePoint(a.p, b.p))
      out.push({ index: i, part: 'bend', p: arcMiddle(a.p, b.p, a.bend) });
  }
  return out;
}

export function hasGrips(it?: Item): it is Item {
  if (!it || it.host || it.inst || it.feedbackCard || isLocked(it)) return false;
  if (it.type === 'ink') return !!it.sharp || it.shapeLine === 'arrow';
  return !!it.smartShape && (it.type === 'ellipse' || (it.type === 'polygon' && !!it.vx));
}

export function penGripAt(ed: Editor, it: Item | undefined, w: Point): Grip | undefined {
  if (!hasGrips(it) || editing === it.id || !(ed.tool === 'smart' || (ed.tool === 'select' && it.shapeLine))) return;
  const local = toLocal(it, w);
  let closest: Grip | undefined, distance = ed.reach(8);
  for (const grip of grips(it)) {
    const d = Math.hypot(grip.p.x - local.x, grip.p.y - local.y);
    if (d < distance) { closest = grip; distance = d; }
  }
  return closest;
}

type EdgeGrip = { index: number; part: 'edge' };

/** A straight side moves both of its endpoints. Single segments and arrows
 * have no adjacent sides to reshape, so their ordinary drag stays available. */
export function straightEdgeAt(ed: Editor, it: Item, w: Point, limit = Infinity): EdgeGrip | undefined {
  if (it.smartArrow || it.type === 'ellipse') return;
  const nodes = nodesOf(it);
  if (nodes.length < 3) return;
  const p = toLocal(it, w), closed = it.type === 'polygon';
  const width = closed ? (it.sw ?? 2) : penWidth(it);
  let nearest = Math.min(limit, width / 2 + ed.reach(4)), edge: EdgeGrip | undefined;
  for (let i = 0; i < nodes.length - (closed ? 0 : 1); i++) {
    const a = nodes[i], b = nodes[(i + 1) % nodes.length];
    if (a.bend || !samePoint(a.o, a.p) || !samePoint(b.i, b.p)) continue;
    const distance = distToSegment(p, a.p, b.p);
    if (distance < nearest) {
      nearest = distance;
      edge = { index: i, part: 'edge' };
    }
  }
  return edge;
}

export function pressPenGrip(ed: Editor, it: Item, grip: Grip | EdgeGrip, w: Point): void {
  ed.board.beginGesture();
  if (it.shapeLine && ed.tool === 'select' && grip.part !== 'edge') ed.hotShapeGrip = shapeGripKey(it, grip);
  ed.gesture = { type: 'pathNode', id: it.id, index: grip.index, part: grip.part,
    start: toLocal(it, w), nodes: it.type === 'ellipse' ? [] : nodesOf(it), original: it };
  ed.requestRender();
}

function drawPenGrips(ctx: CanvasRenderingContext2D, ed: Editor, it: Item) {
  ctx.save();
  const active = ed.gesture?.type === 'pathNode' && ed.gesture.id === it.id ? ed.gesture : undefined;
  if (active?.part === 'edge') {
    const nodes = nodesOf(it);
    const a = ed.toScreen(fromLocal(it, nodes[active.index].p));
    const b = ed.toScreen(fromLocal(it, nodes[(active.index + 1) % nodes.length].p));
    ctx.strokeStyle = '#007CFF';
    ctx.lineWidth = Math.max(2, (it.type === 'ink' ? penWidth(it) : it.sw ?? 2) * ed.cam.z);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.lineWidth = GRIP_STROKE;
  const line = it.shapeLine && ed.tool !== 'smart';
  for (const grip of grips(it)) {
    const p = ed.toScreen(fromLocal(it, grip.p)), mid = grip.part === 'bend';
    const held = active?.part === grip.part && active.index === grip.index;
    if (line) {
      if (mid && !held && !ed.byFinger && ed.hotShapeLine !== it.id) continue;
      ctx.globalAlpha = handleOpacity(shapeGripKey(it, grip));
      if (!mid) {
        drawResizeHandle(ctx, ed.canvasTheme, p, ed.byFinger);
        continue;
      }
    }
    ctx.fillStyle = held ? '#007CFF' : mid ? '#4DA3FF' : '#fff';
    ctx.strokeStyle = held || mid ? '#fff' : '#4DA3FF';
    ctx.beginPath();
    ctx.arc(p.x, p.y, held ? 7 : mid ? 4 : VERTEX_RADIUS, 0, Math.PI * 2);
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
export function moveNode(ed: Editor, g: Extract<Gesture, { type: 'pathNode' }>, w: Point,
  keys: Partial<Pick<MouseEvent, 'altKey' | 'metaKey' | 'ctrlKey' | 'shiftKey'>> = {}): void {
  const it = ed.board.get(g.id);
  if (!it) return;
  if (g.original) w = toLocal(g.original, w);
  const d = { x: w.x - g.start.x, y: w.y - g.start.y }, add = (p: Point) => ({ x: p.x + d.x, y: p.y + d.y });
  if (g.original?.type === 'ellipse') {
    const original = g.original, c = center(original);
    const min = Math.max(2, (original.sw ?? 2) * 2);
    let width = original.w, height = original.h;
    if (g.index === 0) {
      // Project the drag onto the radius, preserving the aspect ratio and centre.
      const dx = original.w * Math.SQRT1_2 / 2, dy = -original.h * Math.SQRT1_2 / 2;
      const factor = Math.max(min / Math.min(width, height), 1 + (d.x * dx + d.y * dy) / (dx * dx + dy * dy));
      width *= factor; height *= factor;
    } else height = Math.max(min, original.h + 4 * d.y / Math.sqrt(3));
    ed.board.update(it.id, { x: c.x - width / 2, y: c.y - height / 2, w: width, h: height });
    return;
  }
  const nodes = g.nodes.map((n) => ({ ...n })), n = nodes[g.index], was = g.nodes[g.index];
  if (g.part === 'edge') {
    const original = g.original;
    if (original?.type === 'polygon' && nodes.length === 4 && (original.smartShape || ed.tool === 'smart')) {
      const points = g.nodes.map(node => fromLocal(original, node.p));
      const snap = snapRectangleEdge(points, g.index, fromLocal(original, add(was.p)), ed.cam.z);
      const p = toLocal(original, snap.point);
      d.x = p.x - was.p.x;
      d.y = p.y - was.p.y;
      g.guides = snap.guides;
      ed.requestRender();
    }
    // Always use the original geometry, including the closing side of a polygon.
    for (const i of [g.index, (g.index + 1) % nodes.length]) {
      const v = g.nodes[i];
      nodes[i] = { ...v, p: add(v.p), i: add(v.i), o: add(v.o) };
    }
  } else if (g.part === 'bend') {
    const end = nodes[g.index + 1].p;
    const bend = bendAt(n.p, end, add(arcMiddle(n.p, end, n.bend)), 3 / ed.cam.z);
    if (bend) n.bend = bend;
    else delete n.bend;
  } else if (g.part === 'p') {
    const original = g.original;
    const smart = ed.tool === 'smart';
    if (original?.shapeLine && !smart && nodes.length === 2) {
      const anchor = fromLocal(original, nodes[1 - g.index].p);
      const raw = fromLocal(original, add(was.p));
      const end = original.shapeLine === 'arrow' && keys.shiftKey ? lockLineAngle(anchor, raw) : snapLineEnd(anchor, raw, ed.cam.z);
      if (original.shapeLine === 'arrow') {
        const keepHead = keys.metaKey || keys.ctrlKey;
        if (!keepHead) g.lastScaledEnd = end;
        const drag = keepHead
          ? stretchArrowTail(anchor, g.lastScaledEnd ?? fromLocal(original, was.p), end, original.arrowScale)
          : { end, scale: original.arrowScale };
        const p = toLocal(original, drag.end);
        nodes[g.index] = { p, i: p, o: p };
        const arrowScale = drag.scale === 1 ? undefined : drag.scale;
        ed.board.update(it.id, { ...rebox({ ...original, arrowScale }, nodes), arrowScale });
        return;
      }
      const p = toLocal(original, end);
      d.x = p.x - was.p.x;
      d.y = p.y - was.p.y;
    } else if (original && (smart || (original.smartShape && original.type === 'polygon'))) {
      // Arrow wings are generated geometry, not neighbouring editable vertices.
      const vertices = original.smartArrow ? g.nodes.slice(0, 2) : g.nodes;
      const points = vertices.map(node => fromLocal(original, node.p));
      const snap = snapVertex(points, g.index, fromLocal(original, add(was.p)), ed.cam.z,
        smart ? { closed: original.type === 'polygon' } : undefined);
      g.guides = snap.guides;
      const p = toLocal(original, snap.point);
      d.x = p.x - was.p.x;
      d.y = p.y - was.p.y;
      ed.requestRender();
    }
    nodes[g.index] = { ...was, p: add(was.p), i: add(was.i), o: add(was.o) };
  } else {
    const other = g.part === 'o' ? 'i' : 'o', moved = add(was[g.part]);
    n[g.part] = moved;
    if (g.part === 'o') delete n.bend;
    else if (g.index) delete nodes[g.index - 1].bend;
    const len = Math.hypot(was[other].x - was.p.x, was[other].y - was.p.y), dx = moved.x - was.p.x, dy = moved.y - was.p.y, l = Math.hypot(dx, dy);
    if (!keys.altKey && len > 0.5 && l > 0.5) n[other] = { x: was.p.x - (dx / l) * len, y: was.p.y - (dy / l) * len };
  }
  const result = it.smartArrow ? arrowPoints(nodes[0].p, nodes[1].p).map(p => ({ p, i:p, o:p })) : nodes;
  ed.board.update(it.id, rebox(g.original ?? it, result));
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
  const tip = ed.hotFeedback && ed.feedbackView().anchors.get(ed.hotFeedback);
  if (tip) {
    ctx.save();
    ctx.globalAlpha = .8;
    drawResizeHandle(ctx, ed.canvasTheme, ed.toScreen(tip), ed.byFinger);
    ctx.restore();
  }
  const it = ed.selection.size === 1 ? ed.viewItem([...ed.selection][0]) : undefined;
  if (editablePath(it) && editing === it.id) return drawNodes(ctx, ed, nodesOf(it));
  editing = null;
  if (hasGrips(it) && (ed.tool === 'smart' || (it.shapeLine && ed.tool === 'select'))) drawPenGrips(ctx, ed, it);
}
