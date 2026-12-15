import { bezierPoint, boxOf, fromLocal, inkPoints, linkCornerRadius, linkEndScale, rectsIntersect, type Bezier, type LinkShape, type Point, type Rect } from '../canvas/geometry';
import type { Item, Link } from '../model/types';
import { penWidth } from './paths';

interface Line { id: string; born?: number; pts: Point[]; width: number }
interface Segment { line: Line; order: number; i: number; a: Point; dx: number; dy: number; left: number; right: number; top: number; bottom: number }
interface Gap extends Point { ux: number; uy: number; halfLength: number; halfWidth: number; outline?: Point[] }
export type LineGaps = Map<string, Gap[]>;

export const spacedLink = (l: Link) => !l.mind && !l.noGaps;

// Trim the visible route only. The actual anchors remain on the objects for
// dragging and reconnecting. A free end stays exactly where it was dropped.
export function insetLink(shape: LinkShape, l: Link, get: (id: string) => Item | undefined, z: number, defaultWidth: number): LinkShape {
  const { pts, curve } = shape, last = pts.length - 1;
  const width = (l.lw ?? defaultWidth) / z;
  // Arrowheads already compensate for the round tip in the renderer.
  const start = l.heads === 'start' || l.heads === 'both', end = l.heads !== 'none' && l.heads !== 'start';
  const margin = (l.noGaps ? 2 : 8) * linkEndScale(z) / z;
  const left = get(l.from)?.pt ? 0 : margin + (start ? 0 : width / 2);
  const right = get(l.to)?.pt ? 0 : margin + (end ? 0 : width / 2);
  if (last < 1 || !(left + right)) return shape;
  const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
  let total = 0;
  for (let i = 1; i <= last; i++) total += length(pts[i - 1], pts[i]);
  // On a very short connection reduce both margins before the tips cross.
  const scale = Math.min(1, (total - width - 1 / z) / (left + right));
  if (scale <= 0) return shape;
  const cut = (distance: number, dir: 1 | -1) => {
    let i = dir === 1 ? 0 : last;
    while (i + dir >= 0 && i + dir <= last) {
      const a = pts[i], b = pts[i + dir], size = length(a, b);
      if (size > distance) {
        let f = distance / size;
        // Bézier parameters do not advance at constant speed. Refine inside
        // this one sample interval, especially at an arc's flat end.
        if (curve && distance) {
          let lo = 0, hi = 1;
          for (let k = 0; k < 16; k++) {
            const d = length(a, bezierPoint(curve, (i + dir * f) / last));
            if (Math.abs(distance - d) * z < 0.01) break;
            if (d < distance) lo = f; else hi = f;
            f = (lo + hi) / 2;
          }
        }
        return { i, t: (i + dir * f) / last, p: { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) } };
      }
      distance -= size;
      i += dir;
    }
    return { i, t: i / last, p: pts[i] };
  };
  const a = cut(left * scale, 1), b = cut(right * scale, -1);
  if (!curve) return { pts: [a.p, ...pts.slice(a.i + 1, b.i), b.p] };
  // Keep the original cubic between the cuts, including its end tangents.
  const [p, q, r, s] = curve;
  const control = (at: Point, t: number, dt: number) => {
    const u = 1 - t;
    const step = (k: 'x' | 'y') => at[k] + dt * (u * u * (q[k] - p[k]) + 2 * t * u * (r[k] - q[k]) + t * t * (s[k] - r[k]));
    return { x: step('x'), y: step('y') };
  };
  const first = bezierPoint(curve, a.t), final = bezierPoint(curve, b.t);
  const trimmed: Bezier = [first, control(first, a.t, b.t - a.t), control(final, b.t, a.t - b.t), final];
  // The renderer positions the tips before sampling this cubic for crossings.
  return { curve: trimmed, pts: [first, final] };
}

// Follow the stroke the canvas draws, including arcTo at a bend. The unrounded
// corner used by the editing handles can be several pixels away from the line.
function route({ pts, curve }: LinkShape, z: number): Point[] {
  if (curve) {
    const [a, b, c, d] = curve;
    const bend = (p: Point, q: Point, r: Point) => Math.hypot(p.x - 2 * q.x + r.x, p.y - 2 * q.y + r.y);
    // Sample the final cubic to within about 0.04 screen pixels.
    const steps = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(20 * z * Math.max(bend(a, b, c), bend(b, c, d))))));
    return Array.from({ length: steps + 1 }, (_, i) => bezierPoint(curve, i / steps));
  }
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], p = pts[i], b = pts[i + 1], r = linkCornerRadius(pts[i - 1], p, b);
    const start = Math.atan2(p.y - a.y, p.x - a.x), end = Math.atan2(b.y - p.y, b.x - p.x);
    const turn = Math.atan2(Math.sin(end - start), Math.cos(end - start));
    if (!r || Math.abs(Math.sin(turn)) < 1e-6) { out.push(p); continue; }
    const distance = r * Math.tan(Math.abs(turn) / 2), side = r * Math.sign(turn);
    const x = p.x - distance * Math.cos(start) - side * Math.sin(start);
    const y = p.y - distance * Math.sin(start) + side * Math.cos(start);
    const steps = Math.ceil(Math.abs(turn) * Math.sqrt(r * z));
    for (let j = 0; j <= steps; j++) {
      const angle = start + turn * j / steps;
      out.push({ x: x + side * Math.sin(angle), y: y - side * Math.cos(angle) });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Each interior vertex belongs to just its outgoing segment. Count it only
// when the incoming and outgoing legs are on opposite sides of the other line.
function crosses(s: Segment, t: number, other: Segment): boolean {
  const eps = 1e-8;
  if (t < -eps || t >= 1 - eps) return false;
  if (t > eps) return true;
  const prev = s.line.pts[s.i - 1];
  return !!prev && ((prev.x - s.a.x) * other.dy - (prev.y - s.a.y) * other.dx)
    * (s.dx * other.dy - s.dy * other.dx) < 0;
}

// Follow the centre line in both directions, joining the parallel offsets at
// each vertex. A single tangent would leave unequal margins inside a bend.
function gapOutline(g: Gap, s: Segment): Point[] {
  const pts = s.line.pts;
  const walk = (dir: 1 | -1) => {
    const left: Point[] = [], right: Point[] = [];
    let ux = dir * g.ux, uy = dir * g.uy, p: Point = g, remaining = g.halfLength;
    const add = (at: Point, nx: number, ny: number) => {
      left.push({ x: at.x + nx, y: at.y + ny });
      right.push({ x: at.x - nx, y: at.y - ny });
    };
    for (let i = dir === 1 ? s.i + 1 : s.i; pts[i + dir]; i += dir) {
      const q = pts[i], next = pts[i + dir];
      const distance = Math.hypot(q.x - p.x, q.y - p.y);
      if (distance >= remaining) break;
      const len = Math.hypot(next.x - q.x, next.y - q.y);
      if (!len) continue;
      const vx = (next.x - q.x) / len, vy = (next.y - q.y) / len;
      // Limit the join at a sharp reversal so it cannot reach a distant stroke.
      const k = g.halfWidth / Math.max(0.5, 1 + ux * vx + uy * vy);
      add(q, -(uy + vy) * k, (ux + vx) * k);
      remaining -= distance;
      p = q;
      ux = vx;
      uy = vy;
    }
    add({ x: p.x + ux * remaining, y: p.y + uy * remaining }, -uy * g.halfWidth, ux * g.halfWidth);
    return { left, right };
  };
  const a = walk(-1), b = walk(1);
  return [...a.right.reverse(), ...b.left, ...b.right.reverse(), ...a.left];
}

/** All coordinates and widths here are in board units. Older boards have no
 * timestamps, so keep their existing order, before newly created lines. */
export function crossings(lines: Line[], view: Rect, z: number): LineGaps {
  const gaps: LineGaps = new Map();
  if (lines.length < 2) return gaps;
  const segments: Segment[] = [];
  for (const [index, line] of lines.entries()) {
    const order = line.born ?? index - lines.length;
    for (let i = 0; i < line.pts.length - 1; i++) {
      const a = line.pts[i], b = line.pts[i + 1], dx = b.x - a.x, dy = b.y - a.y;
      if (!dx && !dy) continue;
      const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
      if (right < view.x || left > view.x + view.w || bottom < view.y || top > view.y + view.h) continue;
      segments.push({ line, order, i, a, dx, dy, left, right, top, bottom });
    }
  }
  // Sweep from the left so separated portions of a large board never meet.
  segments.sort((a, b) => a.left - b.left);
  for (let i = 0; i < segments.length; i++) {
    const a = segments[i];
    for (let j = i + 1; j < segments.length && segments[j].left <= a.right; j++) {
      const b = segments[j];
      if (a.line === b.line || a.bottom < b.top || b.bottom < a.top) continue;
      const det = a.dx * b.dy - a.dy * b.dx;
      if (Math.abs(det) < 1e-9) continue;
      const x = b.a.x - a.a.x, y = b.a.y - a.a.y;
      const t = (x * b.dy - y * b.dx) / det, u = (x * a.dy - y * a.dx) / det;
      if (!crosses(a, t, b) || !crosses(b, u, a)) continue;
      // Two collaborators can create a line in the same millisecond.
      const aFirst = a.order < b.order || (a.order === b.order && a.line.id < b.line.id);
      const old = aFirst ? a : b, fresh = aFirst ? b : a;
      const len = Math.hypot(fresh.dx, fresh.dy), product = len * Math.hypot(old.dx, old.dy);
      const sin = Math.abs(det) / product, cos = Math.abs(old.dx * fresh.dx + old.dy * fresh.dy) / product;
      // Keep the stroke's full width. Only the air around it shrinks below 100%.
      const halfWidth = fresh.line.width / 2 + 3 / Math.max(1, z);
      const halfLength = (old.line.width / 2 + cos * halfWidth) / sin + 2 / z;
      const holes = gaps.get(old.line.id) ?? [];
      const hole: Gap = { x: a.a.x + t * a.dx, y: a.a.y + t * a.dy, ux: fresh.dx / len, uy: fresh.dy / len,
        halfLength, halfWidth };
      if (fresh.line.pts.length > 2) hole.outline = gapOutline(hole, fresh);
      holes.push(hole);
      gaps.set(old.line.id, holes);
    }
  }
  return gaps;
}

export function lineGaps(items: Item[], get: (id: string) => Item | undefined, links: Link[], shapes: (LinkShape | null)[],
  view: Rect, z: number, defaultWidth: number, lifted: Set<string> | null): LineGaps {
  const lines: Line[] = [];
  for (const it of items) {
    if (it.type !== 'ink' || !it.sharp || it.hl || it.noGaps || it.hid || it.fo === 0 || lifted?.has(it.id)
      || (it.host && get(it.host)?.hid) || !rectsIntersect(boxOf(it), view)) continue;
    let pts = inkPoints(it);
    if (it.smartArrow) pts = pts.slice(0, 2);
    if (it.rot) pts = pts.map(p => fromLocal(it, p));
    lines.push({ id: it.id, born: it.born, pts, width: penWidth(it) });
  }
  for (const [i, l] of links.entries()) {
    const sh = shapes[i];
    if (!sh || !spacedLink(l) || l.lo === 0) continue;
    // Skip invisible routes before sampling bends and curves.
    const ps = sh.curve ?? sh.pts;
    if (ps.every(p => p.x < view.x) || ps.every(p => p.x > view.x + view.w)
      || ps.every(p => p.y < view.y) || ps.every(p => p.y > view.y + view.h)) continue;
    lines.push({ id: l.id, born: l.born, pts: route(sh, z), width: (l.lw ?? defaultWidth) / z });
  }
  const gaps = crossings(lines, view, z);
  // Insertion gaps are independent of crossing gaps, including for transparent labels.
  if (links.some(l => l.inserts?.length)) {
    const shown = new Set(items.map(it => it.id));
    for (const l of links) for (const { id } of l.inserts ?? []) {
      const it = get(id);
      if (!it || !shown.has(id) || it.hid || (it.host && get(it.host)?.hid)) continue;
      const r = boxOf(it), pad = l.mind ? 3 : (l.noGaps ? 2 : 8) * linkEndScale(z) / z;
      const holes = gaps.get(l.id) ?? [];
      holes.push({ x: r.x + r.w / 2, y: r.y + r.h / 2, ux: 1, uy: 0, halfLength: r.w / 2 + pad, halfWidth: r.h / 2 + pad });
      gaps.set(l.id, holes);
    }
  }
  return gaps;
}

/** Clip just this stroke, leaving the background and other strokes intact.
 * Separate clips keep overlapping holes open even at a three-way crossing. */
export function clipGaps(ctx: CanvasRenderingContext2D, view: Rect, holes: Gap[]) {
  for (const g of holes) {
    const path = new Path2D();
    path.rect(view.x, view.y, view.w, view.h);
    if (g.outline) {
      path.moveTo(g.outline[0].x, g.outline[0].y);
      for (let i = 1; i < g.outline.length; i++) path.lineTo(g.outline[i].x, g.outline[i].y);
    } else {
      const dx = g.ux * g.halfLength, dy = g.uy * g.halfLength;
      const nx = -g.uy * g.halfWidth, ny = g.ux * g.halfWidth;
      path.moveTo(g.x - dx - nx, g.y - dy - ny);
      path.lineTo(g.x + dx - nx, g.y + dy - ny);
      path.lineTo(g.x + dx + nx, g.y + dy + ny);
      path.lineTo(g.x - dx + nx, g.y - dy + ny);
    }
    path.closePath();
    ctx.clip(path, 'evenodd');
  }
}
