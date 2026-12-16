import { toggleHits } from '../model/selection';
import { isLocked } from './labs';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { boxOf, center, distToSegment, fromLocal, hugsContents, inkPoints, instanceBounds, linkShape, pointInPolygon, polyPoints, toLocal } from '../canvas/geometry';
import type { Point, Rect } from '../canvas/geometry';

type Contour = { points: Point[]; closed: boolean };

const cross = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function between(a: number, b: number, c: number): boolean {
  return c >= Math.min(a, b) && c <= Math.max(a, b);
}

function intersects(a: Point, b: Point, c: Point, d: Point): boolean {
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  if ((abC < 0 && abD > 0 || abD < 0 && abC > 0) && (cdA < 0 && cdB > 0 || cdB < 0 && cdA > 0)) return true;
  return (abC === 0 && between(a.x, b.x, c.x) && between(a.y, b.y, c.y))
    || (abD === 0 && between(a.x, b.x, d.x) && between(a.y, b.y, d.y))
    || (cdA === 0 && between(c.x, d.x, a.x) && between(c.y, d.y, a.y))
    || (cdB === 0 && between(c.x, d.x, b.x) && between(c.y, d.y, b.y));
}

function extents(points: Point[]): Rect {
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of points) {
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
  }
  return { x, y, w: right - x, h: bottom - y };
}

function reaches(a: Rect, b: Rect, pad = 0): boolean {
  return a.x <= b.x + b.w + pad && a.x + a.w >= b.x - pad
    && a.y <= b.y + b.h + pad && a.y + a.h >= b.y - pad;
}

function rectOutline({ x, y, w, h }: Rect): Point[] {
  return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
}

function outline(item: Item, shown: Item[]): Point[] {
  if (hugsContents(item)) return rectOutline(instanceBounds(item, shown));
  const points = item.type === 'polygon' ? polyPoints(item) : rectOutline(item);
  return item.rot ? points.map(p => fromLocal(item, p)) : points;
}

function touchesEllipse(item: Item, contour: Contour): boolean {
  const c = center(item), origin = { x: 0, y: 0 };
  const normalized = contour.points.map(p => {
    const local = toLocal(item, p);
    return { x: 2 * (local.x - c.x) / item.w, y: 2 * (local.y - c.y) / item.h };
  });
  if (contour.closed && pointInPolygon({ x: 1, y: 0 }, normalized)) return true;
  return normalized.some((a, i) => {
    const b = normalized[i + 1] ?? (contour.closed ? normalized[0] : undefined);
    if (!b) return false;
    return Math.max(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)) >= 1 && distToSegment(origin, a, b) <= 1;
  });
}

/** During drawing only the traced edge counts. On release the enclosed area counts too. */
function touches(contour: Contour, path: Point[], closed: boolean, radius = 0): boolean {
  if (!path.length) return false;
  const { points } = contour;
  if (contour.closed && path.some(p => pointInPolygon(p, points))) return true;
  const count = closed || path.length === 1 ? path.length : path.length - 1;
  const edges = contour.closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = path[i], b = path[(i + 1) % path.length];
    for (let j = 0; j < edges; j++) {
      const c = points[j], d = points[(j + 1) % points.length];
      if (intersects(a, b, c, d)) return true;
      if (radius && Math.min(distToSegment(a, c, d), distToSegment(b, c, d), distToSegment(c, a, b), distToSegment(d, a, b)) <= radius)
        return true;
    }
  }
  return false;
}

function touchesItem(contour: Contour, bounds: Rect, item: Item, shown: Item[]): boolean {
  if (item.type === 'ink') {
    const points = inkPoints(item).map(p => fromLocal(item, p));
    const radius = (item.sw ?? 2) * item.w / (item.iw || item.w || 1) / 2;
    if (!points.length || !reaches(bounds, extents(points), radius)) return false;
    const contained = points.some((point, i) => contour.points.every(p => distToSegment(p, point, points[i + 1] ?? point) < radius));
    return !contained && touches(contour, points, false, radius);
  }
  const box = hugsContents(item) ? instanceBounds(item, shown) : boxOf(item);
  // Never test whether a lasso vertex lies inside the object: a loop inside a frame merely
  // covers part of its interior. The object's own outline must enter, touch, or lie in the loop.
  if (!reaches(bounds, box)) return false;
  return item.type === 'ellipse' && item.w > 0 && item.h > 0
    ? touchesEllipse(item, contour)
    : touches(contour, outline(item, shown), true);
}

function lassoHits(ed: Editor, points: Point[], closed = false): Set<string> {
  const picked = new Set<string>();
  if (points.length < 2) return picked;
  if (closed) {
    const start = points[0], next = points.find(p => p.x !== start.x || p.y !== start.y);
    if (!next || !points.some(p => cross(start, next, p) !== 0)) return picked;
  }

  const contour = { points, closed }, bounds = extents(points), shown = ed.shown();
  for (const item of shown) {
    const host = item.host ? ed.board.get(item.host) : undefined;
    if (item.pt || isLocked(item) || isLocked(host) || (item.tie && isLocked(ed.board.get(item.tie))) || (host && ed.cardParts(host))) continue;
    const shape = ed.cardParts(item)?.shape ?? item;
    if (touchesItem(contour, bounds, shape, shown)) picked.add(item.tie ?? item.id);
  }
  for (const link of ed.shownLinks()) {
    const shape = linkShape(link, id => ed.board.get(id));
    if (shape && reaches(bounds, extents(shape.pts)) && touches(contour, shape.pts, false)) picked.add(link.id);
  }
  return picked;
}

/** Shift keeps the previous selection in both the open preview and the closed contour. */
export function lassoSelection(ed: Editor, points: Point[], { closed = false, addOnly = false } = {}): Set<string> {
  const hits = lassoHits(ed, points, closed);
  return addOnly ? new Set([...ed.selection, ...hits]) : toggleHits(ed.selection, hits);
}
