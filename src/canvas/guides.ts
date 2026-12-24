import type { Point, Rect } from './geometry';

/** A guide line on the board, from (x1, y1) to (x2, y2). */
export interface Guide { x1: number; y1: number; x2: number; y2: number }

/** Left, middle and right of a box (or top, middle and bottom). */
const marks = (start: number, size: number) => [start, start + size / 2, start + size];

/**
 * Alignment guides for a box being dragged: how far to nudge it (dx, dy) so that one of its edges or
 * middles lines up with one of another box's, when within `tol` of it, and the lines showing what
 * it lines up with, each running across both boxes.
 */
export function snapToGuides(box: Rect, others: Rect[], tol: number): { dx: number; dy: number; guides: Guide[] } {
  const nearest = (mine: number[], theirs: (o: Rect) => number[]) => {
    let best = Infinity;
    for (const o of others) {
      for (const t of theirs(o)) for (const m of mine) if (Math.abs(t - m) <= tol && Math.abs(t - m) < Math.abs(best)) best = t - m;
    }
    return best === Infinity ? 0 : best;
  };
  const dx = nearest(marks(box.x, box.w), (o) => marks(o.x, o.w));
  const dy = nearest(marks(box.y, box.h), (o) => marks(o.y, o.h));
  const b = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h };
  // Lines where the moved box now lines up, each long enough to reach every box lined up on it.
  const upright = new Map<number, [number, number]>(), level = new Map<number, [number, number]>();
  const reach = (lines: Map<number, [number, number]>, at: number, from: number, to: number) => {
    const key = Math.round(at * 100) / 100, was = lines.get(key);
    lines.set(key, was ? [Math.min(was[0], from), Math.max(was[1], to)] : [from, to]);
  };
  for (const o of others) {
    for (const t of marks(o.x, o.w)) {
      if (marks(b.x, b.w).some((m) => Math.abs(t - m) < 0.5)) reach(upright, t, Math.min(b.y, o.y), Math.max(b.y + b.h, o.y + o.h));
    }
    for (const t of marks(o.y, o.h)) {
      if (marks(b.y, b.h).some((m) => Math.abs(t - m) < 0.5)) reach(level, t, Math.min(b.x, o.x), Math.max(b.x + b.w, o.x + o.w));
    }
  }
  const guides: Guide[] = [
    ...[...upright].map(([x, [y1, y2]]) => ({ x1: x, y1, x2: x, y2 })),
    ...[...level].map(([y, [x1, x2]]) => ({ x1, y1: y, x2, y2: y })),
  ];
  return { dx, dy, guides };
}

/** Shift keeps the distance to the anchor and locks the direction in 45° steps. */
export function lockLineAngle(anchor: Point, raw: Point): Point {
  const dx = raw.x - anchor.x, dy = raw.y - anchor.y, len = Math.hypot(dx, dy);
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: anchor.x + Math.cos(a) * len, y: anchor.y + Math.sin(a) * len };
}

/** Project onto the nearest axis or diagonal within 5 screen pixels.
 * Limit the angle to 5° too, so short lines can still be drawn freely. */
export function snapLineEnd(anchor: Point, raw: Point, zoom: number): Point {
  const dx = raw.x - anchor.x, dy = raw.y - anchor.y;
  const tolerance = Math.min(5 / zoom, Math.hypot(dx, dy) * Math.sin(Math.PI / 36));
  if (Math.abs(dy) <= tolerance) return { x: raw.x, y: anchor.y };
  if (Math.abs(dx) <= tolerance) return { x: anchor.x, y: raw.y };
  if (Math.abs(Math.abs(dx) - Math.abs(dy)) * Math.SQRT1_2 > tolerance) return raw;
  const span = (Math.abs(dx) + Math.abs(dy)) / 2;
  return { x: anchor.x + Math.sign(dx) * span, y: anchor.y + Math.sign(dy) * span };
}

function guideThrough(a: Point, b: Point, zoom: number): Guide {
  const k = 20 / zoom / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
  const dx = (b.x - a.x) * k, dy = (b.y - a.y) * k;
  return { x1: a.x - dx, y1: a.y - dy, x2: b.x + dx, y2: b.y + dy };
}

// Reconstruct the missing vertex without using its old position. A star has
// two interleaved pentagons: use the matching ring for a tip or a valley.
// In a regular ring, opposite neighbours at steps ±k have midpoint
// centre + radiusVector * cos(k * angle), even after stretching or rotating.
function ringVertex(points: Point[], index: number, tolerance: number): Point | undefined {
  const stride = points.length === 10 ? 2 : 1, n = points.length / stride;
  const at = (i: number) => points[(index + (i + n) * stride) % points.length];
  const t = 2 * Math.PI / n, c = Math.cos(t), s = Math.sin(t);
  const axis = (key: 'x' | 'y') => {
    const m1 = (at(1)[key] + at(-1)[key]) / 2;
    const m2 = (at(2)[key] + at(-2)[key]) / 2;
    const u = (m1 - m2) / (c - Math.cos(2 * t));
    const v = (at(1)[key] - at(-1)[key]) / (2 * s);
    return (i: number) => m1 + u * (Math.cos(i * t) - c) + v * Math.sin(i * t);
  };
  const x = axis('x'), y = axis('y');
  // No unique regular position if several of the remaining corners disagree.
  for (let i = 1; i < n; i++) {
    if (Math.hypot(x(i) - at(i).x, y(i) - at(i).y) > tolerance) return;
  }
  return { x: x(0), y: y(0) };
}

// A guide passes through an anchor perpendicular to its normal. Working in
// board coordinates keeps the same construction after rotating the figure.
export function snapVertex(points: Point[], index: number, raw: Point, zoom: number,
  smart?: { closed: boolean }): { point: Point; guides: Guide[] } {
  const tolerance = 5 / zoom;
  const n = points.length, a = points[(index + 1) % n], b = points[(index + n - 1) % n];
  type Axis = { anchor: Point; nx: number; ny: number; offset: number; priority: number; parallel?: Point };
  const axes: Axis[] = [];
  function consider(anchor: Point, dx: number, dy: number, priority = 0, parallel?: Point) {
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) return;
    const nx = dx / length, ny = dy / length;
    const offset = (anchor.x - raw.x) * nx + (anchor.y - raw.y) * ny;
    if (Math.abs(offset) <= tolerance) axes.push({ anchor, nx, ny, offset, priority, parallel });
  }
  const closed = smart?.closed ?? true;
  const nearby = (p: Point) => Math.hypot(p.x - raw.x, p.y - raw.y) <= tolerance;
  const exact = (point: Point) => ({ point, guides: [guideThrough(a, point, zoom), guideThrough(b, point, zoom)] });
  if (closed && (n === 5 || n === 6 || n === 10)) {
    const target = ringVertex(points, index, tolerance);
    if (target && nearby(target)) return exact(target);
  }
  if (closed && n === 3) {
    for (const sign of [-1, 1]) {
      const k = sign * Math.sqrt(3) / 2;
      const apex = { x: (a.x + b.x) / 2 - k * (b.y - a.y), y: (a.y + b.y) / 2 + k * (b.x - a.x) };
      if (nearby(apex)) return exact(apex);
    }
    consider({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b.x - a.x, b.y - a.y);
  } else if (closed && n === 4) {
    const opposite = points[(index + 2) % n];
    const fourth = { x: a.x + b.x - opposite.x, y: a.y + b.y - opposite.y };
    if (nearby(fourth)) return exact(fourth);
    consider(a, a.x - opposite.x, a.y - opposite.y);
    consider(b, b.x - opposite.x, b.y - opposite.y);
    // Each moving side can independently become parallel to the opposite one.
    consider(a, opposite.y - b.y, b.x - opposite.x, 0, b);
    consider(b, opposite.y - a.y, a.x - opposite.x, 0, a);
  }
  if (smart) {
    // Prefer the figure's geometry, then its neighbours.
    const neighbours = [];
    if (closed || index + 1 < n) neighbours.push(a);
    if (closed || index > 0) neighbours.push(b);
    for (const p of neighbours) {
      consider(p, 1, 0, 1);
      consider(p, 0, 1, 1);
    }
  }
  if (!axes.length) return { point: raw, guides: [] };
  axes.sort((u, v) => u.priority - v.priority || Math.abs(u.offset) - Math.abs(v.offset));
  const u = axes[0], used = [u];
  let point = { x: raw.x + u.offset * u.nx, y: raw.y + u.offset * u.ny };
  // Combine compatible guides without jumping to a distant intersection.
  for (const v of axes.slice(1)) {
    const det = u.nx * v.ny - u.ny * v.nx;
    if (Math.abs(det) < 1e-6) continue;
    const dx = (u.offset * v.ny - v.offset * u.ny) / det;
    const dy = (v.offset * u.nx - u.offset * v.nx) / det;
    if (Math.hypot(dx, dy) > tolerance * 1.5) continue;
    point = { x: raw.x + dx, y: raw.y + dy };
    used.push(v);
    break;
  }
  const guides = used.map(({ anchor }) => guideThrough(anchor, point, zoom));
  for (const axis of used) {
    if (axis.parallel) guides.push(guideThrough(axis.parallel, points[(index + 2) % n], zoom));
  }
  return { point, guides };
}

/** Translate the whole side, correcting only drift along it. Each endpoint
 * can make a right angle with its fixed neighbour, even on a tilted box. */
export function snapRectangleEdge(points: Point[], index: number, raw: Point, zoom: number):
  { point: Point; guides: Guide[] } {
  const a = points[index], b = points[(index + 1) % 4];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1e-6) return { point: raw, guides: [] };
  const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
  const candidates = [points[(index + 3) % 4], points[(index + 2) % 4]].map((anchor, i) => ({
    anchor, offset: (anchor.x - raw.x) * ux + (anchor.y - raw.y) * uy - i * length,
    along: i * length,
  })).sort((u, v) => Math.abs(u.offset) - Math.abs(v.offset));
  const shift = candidates[0].offset;
  if (Math.abs(shift) > 5 / zoom) return { point: raw, guides: [] };
  const point = { x: raw.x + ux * shift, y: raw.y + uy * shift };
  const guides = candidates.filter(c => Math.abs(c.offset - shift) < 0.1 / zoom).map(({ anchor, along }) => {
    return guideThrough(anchor, { x: point.x + ux * along, y: point.y + uy * along }, zoom);
  });
  return { point, guides };
}
