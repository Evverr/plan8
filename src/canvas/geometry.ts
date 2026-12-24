import { cornerSizes, roundedRoute } from '../labs/lineCorners';
import { diagramOutline, isDiagramShape, type DiagramShape } from '../labs/diagramShapes';
import { bevelSize, rayRadius } from '../labs/shapeGeometry';
import { contourPorts } from '../labs/contourLinks';
import { labOn } from '../labs/labs';
import { cylinderOutline } from '../labs/cylinder';
import { taperedArrow } from '../labs/taperedArrow';
import { opinionCircleAt, opinionLayout } from '../labs/opinionLayout';
import { CLOUD_SIZE, cornerCount, isOrdinaryFrame, type Item, type Link, type LineCorners, type PolyShape, type Side } from '../model/types';

import { mindRadius } from './mindMetrics';
import { branchCurve, branchFrom, mindWay } from '../model/mind';
import { mindLinkSides } from '../model/mindLinks';

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** Height of the clickable label strip above a frame, in board units. */
export const FRAME_LABEL = 30;

/** Hiding a frame title removes its strip. Components have their own label. */
export const frameLabelHeight = (it: Item): number =>
  it.type === 'frame' && !(it.hideFrameTitle && isOrdinaryFrame(it)) ? FRAME_LABEL : 0;

export const center = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** An item's turn in radians (items keep it in degrees). */
export const angleOf = (it: { rot?: number }): number => ((it.rot ?? 0) * Math.PI) / 180;

/** p turned by a radians about c, clockwise on screen. */
export function turn(p: Point, c: Point, a: number): Point {
  if (!a) return p;
  const cos = Math.cos(a), sin = Math.sin(a), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

type Turned = Rect & { rot?: number };

/** A board point in a turned item's own frame, where the item lies square: and back again. */
export const toLocal = (it: Turned, p: Point): Point => turn(p, center(it), -angleOf(it));
export const fromLocal = (it: Turned, p: Point): Point => turn(p, center(it), angleOf(it));

/** Where an item resized to w × h goes so that its top left corner stays put, turned or not. */
export function resizedAt(it: Turned, w: number, h: number): Point {
  const tl = fromLocal(it, it), c = turn({ x: tl.x + w / 2, y: tl.y + h / 2 }, tl, angleOf(it));
  return { x: c.x - w / 2, y: c.y - h / 2 };
}

/** Where a (turned) item resized to w × h goes with its own top left corner moved `dl` along its top and
 *  `dt` down its side (stretched by its left or top side, the other side staying put). */
export function resizedFrom(it: Turned, w: number, h: number, dl: number, dt: number): Point {
  const a = angleOf(it), s = turn({ x: dl, y: dt }, { x: 0, y: 0 }, a), tl0 = fromLocal(it, it), tl = { x: tl0.x + s.x, y: tl0.y + s.y };
  const c = turn({ x: tl.x + w / 2, y: tl.y + h / 2 }, tl, a);
  return { x: c.x - w / 2, y: c.y - h / 2 };
}

function onOpinion(it: Item, p: Point) {
  const { panel, tray } = opinionLayout(it);
  return pointInRect(p, panel) || pointInRect(p, tray) || !!opinionCircleAt(it, p);
}

/** Solid areas hide the selection controls of items underneath. */
export const solid = (o: Item): boolean => !o.rot && !o.hd
  && (!!o.opinion || o.type === 'task' || o.type === 'sticky' || o.type === 'image' || o.type === 'table' || ((o.type === 'rect' || o.type === 'ellipse') && o.color !== 'none'));

/** Whether a point of `it` is under something solid over it (`items` bottom to top): its handle there,
 *  say, neither drawn nor taken hold of. */
export function coveredAt(items: Item[], it: Item, p: Point): boolean {
  const at = items.findIndex((i) => i.id === it.id);
  return at >= 0 && items.slice(at + 1).some((o) => solid(o) && (o.opinion ? onOpinion(o, p) : pointInRect(p, o)));
}

/** The box square to the board around an item, turned or not. */
export function boxOf(it: Turned): Rect {
  const a = angleOf(it);
  if (!a) return it;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), w = it.w * c + it.h * s, h = it.w * s + it.h * c;
  return { x: it.x + it.w / 2 - w / 2, y: it.y + it.h / 2 - h / 2, w, h };
}

// Ellipses retain their own axes. Only the selection box follows the board.
// During a turn, rotate the box that was visible when the pointer went down.
export function smartFrame(it: Item, startAngle?: number): Item {
  if (!it.smartShape || it.type !== 'ellipse') return it;
  const angle = startAngle ?? it.rot ?? 0, a = angle * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a), centerPoint = center(it);
  const w = Math.hypot(it.w * c, it.h * s), h = Math.hypot(it.w * s, it.h * c);
  return { ...it, x: centerPoint.x - w / 2, y: centerPoint.y - h / 2, w, h,
    rot: startAngle === undefined ? undefined : (it.rot ?? 0) - startAngle };
}

export const VERTEX_RADIUS = 5, GRIP_STROKE = 1.5;

/** Display and hit testing only. Keep the actual resize geometry independent of zoom.
 * The renderer already adds 3 px. Ink boxes also include half the stroke. */
export function smartSelectionFrame(it: Item, zoom: number, startAngle?: number): Item {
  const frame = smartFrame(it, startAngle);
  if (!it.smartShape && !(it.type === 'ink' && it.sharp)) return frame;
  const inkPad = it.type === 'ink' ? (it.sw ?? 2) * it.w / (it.iw || it.w || 1) / 2 : 0;
  // Half of each 1.5 px outline plus one clear pixel between them.
  const extra = Math.max(0, (VERTEX_RADIUS + GRIP_STROKE + 1 - 3) / zoom - inkPad);
  return { ...frame, x: frame.x - extra, y: frame.y - extra, w: frame.w + 2 * extra, h: frame.h + 2 * extra };
}

// Scaling a tilted ellipse along the board axes can change its inclination.
// Recover the principal axes of the scaled ellipse from its symmetric matrix.
export function resizeSmartEllipse(it: Item, frame: Rect, next: Rect): Partial<Item> {
  const sx = next.w / frame.w, sy = next.h / frame.h, a = angleOf(it);
  const c = Math.cos(a), s = Math.sin(a), u = it.w ** 2, v = it.h ** 2;
  const xx = sx*sx*(u*c*c + v*s*s), yy = sy*sy*(u*s*s + v*c*c), xy = sx*sy*(u-v)*c*s;
  const delta = Math.hypot(xx-yy, 2*xy);
  let angle = Math.atan2(2*xy, xx-yy) / 2;
  let w = Math.sqrt((xx+yy+delta)/2), h = Math.sqrt(Math.max(0, (xx+yy-delta)/2));
  // Keep the diameter grip on the same axis as before the resize.
  if (Math.abs(Math.cos(angle-a)) < Math.SQRT1_2) { angle += Math.PI/2; [w,h] = [h,w]; }
  if (Math.cos(angle-a) < 0) angle += Math.PI;
  const mid = center(next);
  return { x: mid.x-w/2, y: mid.y-h/2, w, h, rot: angle*180/Math.PI || undefined };
}

export const normRect = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
});

export const rectsIntersect = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Older frames did not store membership. Use the same containment rule for moving and painting. */
export function frameMemberIds(f: Item, items: Item[]): string[] {
  if (f.members) return f.members;
  const bounds = boxOf(f);
  return items.filter((it) => it.type !== 'frame' && rectContains(bounds, boxOf(it))).map((it) => it.id);
}

export const rectContains = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x && inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

export const pointInRect = (p: Point, r: Rect): boolean =>
  p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

const ring = (n: number, inner?: number) => Array.from({ length: inner ? n * 2 : n }, (_, i) => {
  const a = -Math.PI / 2 + (!inner && n % 2 === 0 ? Math.PI / n : 0) + (i * Math.PI * 2) / (inner ? n * 2 : n), r = inner && i % 2 ? inner : 1;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
});
const pointBounds = (pts: Point[]) => {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  return { x0, y0, w, h };
};
const fit = (pts: Point[]) => {
  const { x0, y0, w, h } = pointBounds(pts);
  return pts.map((p) => ({ x: (p.x - x0) / w, y: (p.y - y0) / h }));
};

export { cornerCount, MAX_CORNERS } from '../model/types';

const regularPoints = (count: number, it: Item) => ring(count, it.shape === 'star' ? rayRadius(count, it.rayDepth) : undefined);

/** When the count changes, fit the box to the regular outline. Keep the centre and longest
 * dimension fixed so repeated steps never shrink the figure or push it across the board. */
export function changeCornerCount(it: Item, value: number): Partial<Item> {
  const corners = cornerCount({ shape: it.shape, corners: value });
  if (!corners || corners === cornerCount(it)) return {};
  const bounds = pointBounds(regularPoints(corners, it));
  const scale = Math.max(it.w, it.h) / Math.max(bounds.w, bounds.h);
  const w = bounds.w * scale, h = bounds.h * scale;
  return { corners, w, h, x: it.x + (it.w - w) / 2, y: it.y + (it.h - h) / 2 };
}

// Original cubic outline from Figma 214:7083, in its 135 × 102 view box.
// Paint the curves directly. Sample the same curves once for hits and connectors.
const CLOUD_CURVES = [
  [85.8545, 0, 97.2674, 8.3106, 101.851, 20.042],
  [102.397, 20.0138, 102.947, 20, 103.5, 20],
  [120.897, 20, 135, 34.103, 135, 51.5],
  [135, 65.9342, 125.291, 78.0988, 112.048, 81.8242],
  [107.028, 92.5604, 96.1343, 100, 83.5, 100],
  [78.1174, 100, 73.0509, 98.6485, 68.6191, 96.2686],
  [63.4943, 99.8787, 57.2452, 102, 50.5, 102],
  [36.6236, 102, 24.8434, 93.0273, 20.6436, 80.5674],
  [8.4426, 74.8042, 0, 62.3889, 0, 48],
  [0, 28.1177, 16.1177, 12, 36, 12],
  [39.6856, 12, 43.2416, 12.555, 46.5898, 13.584],
  [52.2758, 5.37653, 61.7594, 0, 72.5, 0]
];
export function traceCloud(ctx: CanvasPath, b: Rect) {
  const x = (v: number) => b.x + v * b.w / CLOUD_SIZE.w, y = (v: number) => b.y + v * b.h / CLOUD_SIZE.h;
  ctx.moveTo(x(72.5), y(0));
  for (const [a, b1, c, d, e, f] of CLOUD_CURVES) ctx.bezierCurveTo(x(a), y(b1), x(c), y(d), x(e), y(f));
  ctx.closePath();
}
let cloudOutline: Point[] | undefined;
function cloudPoints() {
  const point = (x: number, y: number) => ({ x: x / CLOUD_SIZE.w, y: y / CLOUD_SIZE.h });
  return cloudOutline ??= flattenPath(CLOUD_CURVES.map((curve, index) => {
    const next = CLOUD_CURVES[(index + 1) % CLOUD_CURVES.length];
    return { p: point(curve[4], curve[5]), i: point(curve[2], curve[3]), o: point(next[0], next[1]) };
  }), true);
}

/** Corners of the polygon figures in a unit box, each stretched to fill it. */
const POLY: Record<Exclude<PolyShape, DiagramShape>, Point[]> = (() => {
  return {
    triangle: [{ x: 0.5, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
    rhombus: [{ x: 0.5, y: 0 }, { x: 1, y: 0.5 }, { x: 0.5, y: 1 }, { x: 0, y: 0.5 }],
    get cloud() { return cloudPoints(); },
    cylinder: cylinderOutline,
    pentagon: fit(ring(5)),
    // (Drawn from its icon: see polyPoints.)
    star: [],
    longHexagon: [], // The ends depend on the aspect ratio, see polyPoints.
    hexagon: [{ x: 0.25, y: 0 }, { x: 0.75, y: 0 }, { x: 1, y: 0.5 }, { x: 0.75, y: 1 }, { x: 0.25, y: 1 }, { x: 0, y: 0.5 }],
    parallelogram: [], // See polyPoints for imported slopes.
    trapezoid: [], // See polyPoints for side angles.
    arrow: [{ x: 0, y: 0.3 }, { x: 0.6, y: 0.3 }, { x: 0.6, y: 0 }, { x: 1, y: 0.5 }, { x: 0.6, y: 1 }, { x: 0.6, y: 0.7 }, { x: 0, y: 0.7 }],
    cross: [{ x: 1 / 3, y: 0 }, { x: 2 / 3, y: 0 }, { x: 2 / 3, y: 1 / 3 }, { x: 1, y: 1 / 3 }, { x: 1, y: 2 / 3 }, { x: 2 / 3, y: 2 / 3 },
      { x: 2 / 3, y: 1 }, { x: 1 / 3, y: 1 }, { x: 1 / 3, y: 2 / 3 }, { x: 0, y: 2 / 3 }, { x: 0, y: 1 / 3 }, { x: 1 / 3, y: 1 / 3 }],
  };
})();

/** A corner of a path drawn with "Перо" and the handles of the curves either side of it (on it when
 *  the corner is sharp). */
export interface PathNode { p: Point; i: Point; o: Point; bend?: number }
export const samePoint = (a: Point, b: Point) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

// A signed bulge preserves the sweep when either endpoint moves or the line scales.
// Its magnitude is 1 at a semicircle and grows without a discontinuity beyond it.
export function arcMiddle(a: Point, b: Point, bend = 0): Point {
  return { x: (a.x + b.x - (b.y - a.y) * bend) / 2, y: (a.y + b.y + (b.x - a.x) * bend) / 2 };
}

export function bendAt(a: Point, b: Point, p: Point, snap: number): number {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  if (length < 1e-6) return 0;
  const height = ((p.y - a.y) * dx - (p.x - a.x) * dy) / length;
  return Math.abs(height) <= snap ? 0 : 2 * height / length;
}

export function arcBetween(a: Point, b: Point, bend = 0) {
  if (!Number.isFinite(bend) || Math.abs(bend) < 1e-8 || samePoint(a, b)) return null;
  const { x, y } = arcMiddle(a, b, (bend - 1 / bend) / 2);
  return { x, y, radius: Math.hypot(a.x - x, a.y - y), start: Math.atan2(a.y - y, a.x - x), sweep: -4 * Math.atan(bend) };
}

// Include the exact extrema for the selection box. Rendering uses native canvas arcs.
function sampleArc(out: Point[], arc: NonNullable<ReturnType<typeof arcBetween>>, end: Point) {
  const { x, y, radius, start, sweep } = arc;
  const count = Math.min(2048, Math.max(8, Math.ceil(Math.abs(sweep) * Math.sqrt(radius / 0.4))));
  const stops = Array.from({ length: count - 1 }, (_, i) => (i + 1) / count);
  for (let k = -6; k <= 6; k++) {
    const t = (k * Math.PI / 2 - start) / sweep;
    if (t > 0 && t < 1) stops.push(t);
  }
  for (const t of stops.sort((a, b) => a - b)) {
    const angle = start + sweep * t;
    out.push({ x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) });
  }
  out.push(end);
}

/** A path's outline as points: straight from corner to corner, or along the curve their handles make. */
export function flattenPath(nodes: PathNode[], closed: boolean, steps = 16): Point[] {
  const n = nodes.length, out: Point[] = n ? [nodes[0].p] : [];
  for (let s = 0; s < (closed ? n : n - 1); s++) {
    const a = nodes[s], b = nodes[(s + 1) % n];
    const arc = arcBetween(a.p, b.p, a.bend);
    if (arc) { sampleArc(out, arc, b.p); continue; }
    if (samePoint(a.o, a.p) && samePoint(b.i, b.p)) { out.push(b.p); continue; }
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t;
      out.push({ x: c0 * a.p.x + c1 * a.o.x + c2 * b.i.x + c3 * b.p.x, y: c0 * a.p.y + c1 * a.o.y + c2 * b.i.y + c3 * b.p.y });
    }
  }
  if (closed && n > 1) out.pop();
  return out;
}

/** A path's nodes from its corners (x0, y0, x1…) and their handles (in x, y, out x, y for each), through `at`. */
export function pathNodes(pts: number[], hs: number[] | undefined, at: (x: number, y: number) => Point): PathNode[] {
  return Array.from({ length: pts.length >> 1 }, (_, i) => {
    const p = at(pts[i * 2], pts[i * 2 + 1]);
    return hs ? { p, i: at(hs[i * 4], hs[i * 4 + 1]), o: at(hs[i * 4 + 2], hs[i * 4 + 3]) } : { p, i: p, o: p };
  });
}

/** A polygon item's corners on the board (along its curves, for one drawn with "Перо" with some). */
/** The star as the icon draws it (assets/icon-set/favorite-solid.svg), on its 24 grid, its points round:
 *  from this point, by straight runs (one point) and curves (three, the last where it ends). */
const STAR_FROM: Point = { x: 11.2156, y: 3.55591 };
const STAR_RUNS: number[][] = [
  [11.5303, 2.89111, 12.4682, 2.89111, 12.7828, 3.55591], [14.8973, 8.05566], [19.6107, 8.76807],
  [20.3528, 8.88684, 20.5712, 9.77734, 20.0987, 10.2639], [16.6699, 13.7783], [17.4808, 18.7291],
  [17.5876, 19.394, 16.9038, 20.035, 16.2092, 19.6552], [11.9992, 17.3282], [7.78922, 19.6552],
  [7.09468, 20.035, 6.41081, 19.394, 6.51765, 18.7291], [7.32855, 13.7783], [3.89975, 10.2639],
  [3.42723, 9.77734, 3.64568, 8.88684, 4.38771, 8.76807], [9.10231, 8.05566],
];
/** Its outline as points along it. */
const starLine = (): Point[] => {
  const out = [STAR_FROM];
  for (const r of STAR_RUNS) {
    const a = out[out.length - 1];
    if (r.length === 2) { out.push({ x: r[0], y: r[1] }); continue; }
    for (let i = 1; i <= 8; i++) {
      const t = i / 8, u = 1 - t;
      out.push({
        x: u * u * u * a.x + 3 * u * u * t * r[0] + 3 * u * t * t * r[2] + t * t * t * r[4],
        y: u * u * u * a.y + 3 * u * u * t * r[1] + 3 * u * t * t * r[3] + t * t * t * r[5],
      });
    }
  }
  return out;
};
const STAR_BOX = (() => {
  const pts = starLine(), xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
})();
/** Its corners, sharp, each stretched to fill a unit box: a tip where the straight runs either side of
 *  it would meet, then the inner corner after it. For a star given a corner radius of its own. */
const STAR_CORNERS: Point[] = (() => {
  const at = (r: number[]): Point => ({ x: r[r.length - 2], y: r[r.length - 1] });
  const out: Point[] = [], n = STAR_RUNS.length;
  for (let i = 0; i < n; i += 3) {
    const before = at(STAR_RUNS[i ? i - 2 : n - 1]), start = i ? at(STAR_RUNS[i - 1]) : STAR_FROM, end = at(STAR_RUNS[i]), inner = at(STAR_RUNS[i + 1]);
    const dx = start.x - before.x, dy = start.y - before.y, ex = inner.x - end.x, ey = inner.y - end.y;
    const t = ((end.x - before.x) * ey - (end.y - before.y) * ex) / (dx * ey - dy * ex);
    out.push({ x: before.x + dx * t, y: before.y + dy * t }, inner);
  }
  const xs = out.map((p) => p.x), ys = out.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  return out.map((p) => ({ x: (p.x - x) / w, y: (p.y - y) / h }));
})();
/** The corner radius a star drawn as its icon looks to have, by its size. */
export const starRound = (it: { w: number; h: number }): number => Math.round(Math.min(it.w, it.h) * 0.06);

/** Adds the star, filling a box, to the current path. */
export function traceStar(ctx: CanvasPath, b: { x: number; y: number; w: number; h: number }): void {
  const X = (v: number) => b.x + ((v - STAR_BOX.x) / STAR_BOX.w) * b.w, Y = (v: number) => b.y + ((v - STAR_BOX.y) / STAR_BOX.h) * b.h;
  ctx.moveTo(X(STAR_FROM.x), Y(STAR_FROM.y));
  for (const r of STAR_RUNS) {
    if (r.length === 2) ctx.lineTo(X(r[0]), Y(r[1]));
    else ctx.bezierCurveTo(X(r[0]), Y(r[1]), X(r[2]), Y(r[3]), X(r[4]), Y(r[5]));
  }
  ctx.closePath();
}

export function polyPoints(it: Item): Point[] {
  if (it.shape === 'parallelogram' || it.shape === 'flowLeanLeft') {
    const { x, y, w, h } = it, shift = bevelSize(it);
    const left = Math.max(0, shift), right = Math.max(0, -shift);
    return [{ x:x+left, y }, { x:x+w-right, y }, { x:x+w-left, y:y+h }, { x:x+right, y:y+h }];
  }
  if (it.shape === 'trapezoid' || it.shape === 'flowManual') {
    const { x, y, w, h } = it, shift = bevelSize(it);
    const top = Math.max(0, shift), bottom = Math.max(0, -shift);
    return [{ x:x+top, y }, { x:x+w-top, y }, { x:x+w-bottom, y:y+h }, { x:x+bottom, y:y+h }];
  }
  if (it.shape === 'longHexagon') {
    const { x, y, w, h } = it, tip = bevelSize(it);
    return [{ x:x+tip, y }, { x:x+w-tip, y }, { x:x+w, y:y+h/2 },
      { x:x+w-tip, y:y+h }, { x:x+tip, y:y+h }, { x, y:y+h/2 }];
  }
  const count = cornerCount(it);
  if (count && (it.corners !== undefined || (it.shape === 'star' && it.rayDepth != null))) {
    const pts = fit(regularPoints(count, it));
    return pts.map(p => ({ x: it.x + p.x * it.w, y: it.y + p.y * it.h }));
  }
  // A star as its icon draws it, unless it's been given a corner radius of its own.
  if (it.shape === 'star' && it.rad !== undefined) return STAR_CORNERS.map((p) => ({ x: it.x + p.x * it.w, y: it.y + p.y * it.h }));
  if (it.shape === 'star') return starLine().map((p) => ({ x: it.x + ((p.x - STAR_BOX.x) / STAR_BOX.w) * it.w, y: it.y + ((p.y - STAR_BOX.y) / STAR_BOX.h) * it.h }));
  if (it.vx && !it.shape) {
    const nodes = pathNodes(it.vx, it.vh, (x, y) => ({ x: it.x + x * it.w, y: it.y + y * it.h }));
    return it.vh ? flattenPath(nodes, true) : nodes.map((n) => n.p);
  }
  if (isDiagramShape(it.shape))
    return diagramOutline(it, it.shape).map(p => ({ x: it.x + p.x * it.w / 100, y: it.y + p.y * it.h / 100 }));
  return (POLY[it.shape ?? 'triangle'] ?? POLY.triangle).map((p) => ({ x: it.x + p.x * it.w, y: it.y + p.y * it.h }));
}

export const RECT_CORNER = 8;

/** A figure drawn with "Перо" with curves, its corners rounded as in Figma: wherever the outline turns
 *  at a corner (curves either side of it or not), it's cut back on both sides, as far as the radius
 *  takes it at that angle (no more than halfway along either side), and the cut joined by an arc
 *  following on from both; the handles stay as they are. */
export function outlineCurved(ctx: Pick<CanvasPath, 'moveTo' | 'lineTo' | 'bezierCurveTo' | 'closePath'>, it: Item, rad: number) {
  const nodes = pathNodes(it.vx!, it.vh, (x, y) => ({ x: it.x + x * it.w, y: it.y + y * it.h })), n = nodes.length;
  // Each side from its corner to the next, as points, and how far along it each of them is.
  const sides = nodes.map((_, s) => flattenPath([nodes[s], nodes[(s + 1) % n]], false, 32));
  const along = sides.map((pts) => pts.reduce<number[]>((d, p, i) => [...d, i ? d[i - 1] + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0], []));
  const len = (s: number) => along[s][along[s].length - 1];
  // The point `d` along side `s`, and which way the side runs there.
  const at = (s: number, d: number): [Point, Point] => {
    const pts = sides[s], ds = along[s];
    let k = 1;
    while (k < pts.length - 1 && ds[k] < d) k++;
    const a = pts[k - 1], b = pts[k], l = ds[k] - ds[k - 1] || 1, t = Math.max(0, Math.min(1, (d - ds[k - 1]) / l));
    return [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, { x: (b.x - a.x) / l, y: (b.y - a.y) / l }];
  };
  const unit = (v: Point) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
  const turn = (a: Point, b: Point) => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y)));
  // How far back each corner is cut: none where the outline runs on smoothly through it.
  const cut = nodes.map((_, i) => {
    const s0 = (i + n - 1) % n, a = turn(unit(at(s0, len(s0) - 1e-3)[1]), unit(at(i, 1e-3)[1]));
    return a < 0.02 ? 0 : Math.min(rad * Math.tan(Math.min(a, 3.1) / 2), len(s0) / 2, len(i) / 2);
  });
  const [start] = at(0, cut[0]);
  ctx.moveTo(start.x, start.y);
  for (let s = 0; s < n; s++) {
    const next = (s + 1) % n, end = len(s) - cut[next];
    for (let k = 1; k < sides[s].length - 1; k++) if (along[s][k] > cut[s] && along[s][k] < end) ctx.lineTo(sides[s][k].x, sides[s][k].y);
    const [a, da] = at(s, end);
    ctx.lineTo(a.x, a.y);
    if (!cut[next]) continue;
    // The arc: a curve leaving along the side it comes from and arriving along the next one, with
    // handles as long as a circle's for that turn.
    const [b, db] = at(next, cut[next]), u = unit(da), v = unit(db), t = turn(u, v);
    const h = t < 1e-3 ? 0 : (4 / 3) * Math.tan(t / 4) * (Math.hypot(b.x - a.x, b.y - a.y) / 2 / Math.sin(t / 2));
    ctx.bezierCurveTo(a.x + u.x * h, a.y + u.y * h, b.x - v.x * h, b.y - v.y * h, b.x, b.y);
  }
  ctx.closePath();
}

export function pointInPolygon(p: Point, pts: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** How far along the ray from c by (dx, dy) it first crosses the polygon's outline (1 = the full step). */
export function polyExit(pts: Point[], c: Point, dx: number, dy: number): number {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ex = b.x - a.x, ey = b.y - a.y;
    const den = dx * ey - dy * ex;
    if (!den) continue;
    const t = ((a.x - c.x) * ey - (a.y - c.y) * ex) / den, u = ((a.x - c.x) * dy - (a.y - c.y) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}

/** Where the line from the item's centre toward `toward` leaves the item's outline. */
export function edgePoint(item: Item, toward: Point): Point {
  if (item.rot) return fromLocal(item, edgePoint({ ...item, rot: undefined }, toLocal(item, toward)));
  const c = center(item), hw = item.w / 2, hh = item.h / 2;
  const dx = toward.x - c.x, dy = toward.y - c.y;
  if (!dx && !dy) return c;
  let t: number;
  if (item.type === 'ellipse') t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else if (item.type === 'polygon') t = polyExit(polyPoints(item), c, dx, dy);
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  t = Math.min(t, 1);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

export function linkEnds(link: Link, get: (id: string) => Item | undefined): [Point, Point] | null {
  const a = get(link.from), b = get(link.to);
  if (!a || !b) return null;
  const ports = contourPorts(a, b, link.fromContour, link.toContour, link.via);
  return [ports.left?.point ?? edgePoint(a, center(b)), ports.right?.point ?? edgePoint(b, center(a))];
}

export const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
const NORMAL: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

/** Midpoint of an item's side (or the point `at` along it, 0…1, left to right or top to bottom),
 *  pushed `gap` outward, on the board: turned with the item. Curved links attach here, the selection
 *  dots sit just outside. */
export function sidePoint(r: Turned, side: Side, gap = 0, at = 0.5): Point {
  const c = center(r), n = NORMAL[side], along = at - 0.5;
  return fromLocal(r, { x: c.x + n.x * (r.w / 2 + gap) + (n.x ? 0 : along * r.w), y: c.y + n.y * (r.h / 2 + gap) + (n.y ? 0 : along * r.h) });
}

// Inset a displaced connector to meet the rounded edge of the central topic.
export function mindInset(it: Item, side: Side, at = 0.5, outline = 0): number {
  if (it.type !== 'mind' || it.parent || at === 0.5) return 0;
  return roundedInset(it, side, at, mindRadius(it), outline);
}

function roundedInset(it: Item, side: Side, at: number, radius: number, outline = 0): number {
  const length = side === 'left' || side === 'right' ? it.h : it.w;
  const r = radius + outline;
  const d = Math.max(0, r - outline - length * Math.min(at, 1 - at));
  return r - Math.sqrt(Math.max(0, r * r - d * d));
}

/** Where a task's header's line is, down from its top (its ring's middle, see canvas/task.ts). */
const TASK_HEAD = 26;
/** Only the default side anchors follow the header preference. Preserve manually positioned ends. */
export function linkSidePoint(it: Item, side: Side, gap = 0, at?: number): Point {
  if (it.contourLinks && at !== undefined && (at !== 0.5 || it.shape === 'parallelogram')) {
    if (it.type === 'rect') {
      gap -= roundedInset(it, side, at, Math.min(it.rad ?? RECT_CORNER, it.w / 2, it.h / 2));
    } else if (it.type === 'ellipse') {
      const radius = (side === 'left' || side === 'right' ? it.w : it.h) / 2;
      gap -= radius * (1 - Math.sqrt(Math.max(0, 1 - (2 * at - 1) ** 2)));
    } else if (it.type === 'polygon') {
      // Intersect a perpendicular ray with the contour, including both sloping
      // sides of a decision diamond. Keep the port at its fraction on resize.
      const n = NORMAL[side], start = sidePoint({ ...it, rot: 0 }, side, 1, at);
      const hit = polyExit(polyPoints(it), start, -n.x, -n.y);
      if (Number.isFinite(hit)) gap -= hit - 1;
    }
  }
  if (it.type === 'task' && it.tv && !it.rot && labOn('taskHeaderLink') && (side === 'left' || side === 'right') && (at ?? 0.5) === 0.5) return { x: sidePoint(it, side, gap).x, y: it.y + TASK_HEAD };
  return sidePoint(it, side, gap - mindInset(it, side, at), at);
}

/** Where on an item's outline a link's end let go at `p` goes: the side nearest it and how far along
 *  (0…1); its middle when within `snap` of it (board units). */
export function anchorAt(r: Turned, p: Point, snap: number): { side: Side; at: number } {
  const q = toLocal(r, p), c = center(r);
  const d: Record<Side, number> = { top: Math.abs(q.y - r.y), bottom: Math.abs(q.y - r.y - r.h), left: Math.abs(q.x - r.x), right: Math.abs(q.x - r.x - r.w) };
  // (Inside, the side it's nearest; outside, the one it's past.)
  const side = SIDES.reduce((a, s) => (d[s] < d[a] ? s : a), 'top' as Side);
  const across = side === 'top' || side === 'bottom', len = across ? r.w : r.h;
  const at = Math.max(0, Math.min(1, across ? (q.x - r.x) / r.w : (q.y - r.y) / r.h));
  return { side, at: Math.abs(at - 0.5) * len <= snap || Math.abs((across ? q.x : q.y) - (across ? c.x : c.y)) <= snap ? 0.5 : Math.round(at * 1000) / 1000 };
}

/** The side whose midpoint is closest to p. */
export function nearestSide(r: Turned, p: Point): Side {
  let best: Side = 'top', d = Infinity;
  for (const s of SIDES) {
    const q = sidePoint(r, s), dq = Math.hypot(p.x - q.x, p.y - q.y);
    if (dq < d) { d = dq; best = s; }
  }
  return best;
}

export type Bezier = [Point, Point, Point, Point];

/** Smooth curve from a to b that leaves and enters square to the given sides, of items turned by
 *  aRot and bRot radians. A missing side means a loose end. */
export function curveBetween(a: Point, aSide: Side, b: Point, bSide: Side | null, aRot = 0, bRot = 0): Bezier {
  const k = Math.max(30, Math.min(220, Math.hypot(b.x - a.x, b.y - a.y) * 0.45)), o = { x: 0, y: 0 };
  const na = turn(NORMAL[aSide], o, aRot), nb = bSide ? turn(NORMAL[bSide], o, bRot) : o;
  return [a, { x: a.x + na.x * k, y: a.y + na.y * k }, { x: b.x + nb.x * k, y: b.y + nb.y * k }, b];
}

/** Every link as a cubic Bezier; straight links have their control points on the ends. */
export function linkCurve(link: Link, get: (id: string) => Item | undefined, start?: Point): Bezier | null {
  const a = get(link.from), b = get(link.to);
  if (!a || !b) return null;
  const { left, right } = contourPorts(a, b, link.fromContour, link.toContour, link.via);
  // (One without sides, as made by the connector or before there were sides: from the middles of the sides
  // facing each other, a curve too, not straight from edge to edge, nor from inside where they overlap.)
  const ps = left?.side ?? link.fromSide ?? nearestSide(a, center(b)), qs = right?.side ?? link.toSide ?? nearestSide(b, center(a));
  return curveBetween(start ?? left?.point ?? linkSidePoint(a, ps, 0, link.fromSide ? link.fromAt : 0.5), ps,
    right?.point ?? linkSidePoint(b, qs, 0, link.toSide ? link.toAt : 0.5), qs, angleOf(a), angleOf(b));
}

/** How a link runs: through these points, and, a smooth one, as this curve (its points then along it). */
export interface LinkShape { pts: Point[]; curve?: Bezier; cuts?: Rect[] }

/** Below 100%, arrowheads and end spacing shrink more slowly than the board. */
export const linkEndScale = (z: number) => Math.min(1, Math.sqrt(z));

/** Keep square vertices for route editing. Hit testing and labels on edited
 * bends use the circular path, not the invisible outer corner. */
export function linkTrack(link: Link, pts: Point[], zoom?: number) {
  // Stored label positions on older routes use the unrounded path length.
  if (zoom === undefined && link.elbowRadius === undefined && !link.elbowCorners) return pts;
  return link.style === 'elbow' && pts.length > 2
    ? roundedRoute(pts, cornerSizes(pts, link).radii, zoom) : pts;
}

/**
 * A link's shape by its style: a smooth curve out of its sides and into them; a straight line between
 * them; or right angles, out of its side a little way, turning halfway (or once, from a side across to a
 * side along) and into the other side. One without sides goes from the sides facing each other.
 */
/** How far short of a thing put into a line ("Узел на линии", src/labs) the line stops. */
const JOINT_GAP = 3;

/** How an instance (src/model/components.ts) is met by links and shows its link dots: by its contents,
 *  not its own box (as big as its component's, padding and all). Set by the editor. */
let instanceBox: ((it: Item) => Rect) | null = null;
export const setInstanceBox = (fn: (it: Item) => Rect) => { instanceBox = fn; };
export const linkBox = (it: Item): Item => (hugsContents(it) && instanceBox ? { ...it, ...instanceBox(it) } : it);

export function linkShape(link: Link, getItem: (id: string) => Item | undefined, jointGap = JOINT_GAP): LinkShape | null {
  const shape = linkRoute(link, getItem, jointGap);
  if (shape && link.inserts?.length) shape.cuts = link.inserts.flatMap(({ id }) => {
    const it = getItem(id);
    return it && !it.hid && !it.aboveLine ? [boxOf(it)] : [];
  });
  return shape;
}

function linkRoute(link: Link, getItem: (id: string) => Item | undefined, jointGap: number): LinkShape | null {
  // A thing put into a line is met that much further out all round.
  const get = (id: string) => { const found = getItem(id), it = found && linkBox(found); return it?.joint && jointGap ? { ...it, x: it.x - jointGap, y: it.y - jointGap, w: it.w + jointGap * 2, h: it.h + jointGap * 2 } : it; };
  const a = get(link.from), b = get(link.to);
  if (!a || !b) return null;
  if (link.mindStart && link.mind === link.to) {
    if (!link.style && !link.via?.length && !link.fromSide && !link.toSide) {
      const edges = link.mindEdge === undefined ? undefined : new Map([[b.id, link.mindEdge]]);
      const [start, c1, c2, end] = branchCurve(a, b, edges);
      const curve: Bezier = [start, c1, c2, end];
      const from = branchFrom(a, mindWay(b, a));
      const pts = [from, ...Array.from({ length: 25 }, (_, i) => bezierPoint(curve, i / 24))];
      if (end.x > b.x + b.w) pts.push({ x: b.x + b.w, y: end.y });
      return { pts };
    }
    const [fromSide, toSide] = mindLinkSides(a, b);
    link = { ...link, fromSide: link.fromSide ?? fromSide, toSide: link.toSide ?? toSide };
  }
  // The first segment of an edited branch follows its child's direction even with a joint in between.
  const child = link.mindStart && link.mind && a.type === 'mind' && !a.parent && !a.mnb ? getItem(link.mind) : undefined;
  const start = child?.type === 'mind' ? branchFrom(a, mindWay(child, a)) : undefined;
  if (start && child) link = { ...link, fromSide: mindLinkSides(a, child)[0], fromAt: 0.5 };
  if (!link.style && !link.via?.length) {
    const curve = linkCurve(link, get, start)!;
    return { curve, pts: Array.from({ length: 25 }, (_, i) => bezierPoint(curve, i / 24)) };
  }
  const { left, right } = contourPorts(a, b, link.fromContour, link.toContour, link.via);
  const fromSide = left?.side ?? link.fromSide, toSide = right?.side ?? link.toSide;
  const outAt = (side: Side, at?: number) => start ?? left?.point ?? linkSidePoint(a, side, 0, at);
  // A diagram can have much less space between ports than two normal 24-unit stubs.
  if (link.style === 'elbow' && a.contourLinks && b.contourLinks && !a.rot && !b.rot && fromSide && toSide) {
    const p = outAt(fromSide, link.fromAt), q = right?.point ?? linkSidePoint(b, toSide, 0, link.toAt);
    const pts = diagramElbow(p, fromSide, q, toSide, link.via);
    if (pts) return { pts };
    if (a.id !== b.id) return { pts: around(elbowRoute(p, fromSide, q, toSide), fromSide, toSide, a, b) };
  }
  // Through its nodes: from its item's edge (or side) toward the first, on through each, into the other's
  // edge from the last; in a smooth curve through them, or straight from one to the next.
  // Right-angled, with its own bends: out of its sides, through them, square at every turn.
  if (link.via?.length && link.style === 'elbow') {
    const via = link.via, ps = fromSide ?? nearestSide(a, via[0]), qs = toSide ?? nearestSide(b, via[via.length - 1]);
    // Out of its side and into the other square to it (never along it): a bit straight out of each first.
    const p = outAt(ps, fromSide ? link.fromAt : 0.5), q = right?.point ?? linkSidePoint(b, qs, 0, toSide ? link.toAt : 0.5), S = 24;
    const out = { x: p.x + NORMAL[ps].x * S, y: p.y + NORMAL[ps].y * S }, into = { x: q.x + NORMAL[qs].x * S, y: q.y + NORMAL[qs].y * S };
    // (Turning once to its bends from the bit out, and once from them to the bit in, so as to go straight on
    // out of it and into it: no knee of its own there.)
    const level = (sd: Side) => sd === 'left' || sd === 'right', first = via[0], last = via[via.length - 1];
    const off = (u: Point, v: Point) => Math.abs(u.x - v.x) > 0.5 && Math.abs(u.y - v.y) > 0.5;
    const start = off(out, first) ? [level(ps) ? { x: first.x, y: out.y } : { x: out.x, y: first.y }] : [];
    const end = off(last, into) ? [level(qs) ? { x: last.x, y: into.y } : { x: into.x, y: last.y }] : [];
    return { pts: squared([p, out, ...start, ...via, ...end, into, q], level(ps)) };
  }
  if (link.via?.length) {
    const via = link.via, p = fromSide ? outAt(fromSide, link.fromAt) : edgePoint(a, via[0]);
    const q = toSide ? right?.point ?? linkSidePoint(b, toSide, 0, link.toAt) : edgePoint(b, via[via.length - 1]), all = [p, ...via, q];
    return { pts: link.style && link.style !== 'arc' ? all : throughSmoothly(all) };
  }
  // An arc: out of its side (or the one facing the other), into its other end any way it comes.
  if (link.style === 'arc') {
    const ps = fromSide ?? nearestSide(a, center(b)), p = outAt(ps, fromSide ? link.fromAt : 0.5);
    const q = toSide ? right?.point ?? linkSidePoint(b, toSide, 0, link.toAt) : edgePoint(b, p), curve = curveBetween(p, ps, q, null, angleOf(a), angleOf(b));
    return { curve, pts: Array.from({ length: 25 }, (_, i) => bezierPoint(curve, i / 24)) };
  }
  const ps = fromSide ?? nearestSide(a, center(b)), qs = toSide ?? nearestSide(b, center(a));
  const p = fromSide || link.style === 'elbow' ? outAt(ps, fromSide ? link.fromAt : 0.5) : edgePoint(a, center(b));
  const q = toSide || link.style === 'elbow' ? right?.point ?? linkSidePoint(b, qs, 0, toSide ? link.toAt : 0.5) : edgePoint(b, center(a));
  return { pts: link.style === 'straight' ? [p, q] : around(elbowRoute(p, ps, q, qs), ps, qs, a, b) };
}

/** Bends describe lanes, not fixed end points. Move the two outer legs with
 * their ports, retaining each interior lane as long as there is room for it. */
function diagramElbow(p: Point, ps: Side, q: Point, qs: Side, via: Point[] = []): Point[] | undefined {
  const axis = NORMAL[ps].x ? 'x' : 'y', endAxis = NORMAL[qs].x ? 'x' : 'y';
  const dir = NORMAL[ps][axis], endDir = NORMAL[qs][endAxis];
  const span = (q[axis] - p[axis]) * dir;
  if (axis === endAxis && dir !== endDir && via.length <= 2) {
    if (span <= 0) return;
    if (Math.abs(p[axis === 'x' ? 'y' : 'x'] - q[axis === 'x' ? 'y' : 'x']) < .5) return [p, q];
    const margin = Math.min(4, span / 2);
    const preferred = via.length ? (via[0][axis] - p[axis]) * dir : span / 2;
    const lane = p[axis] + dir * Math.max(margin, Math.min(span - margin, preferred));
    return [p, { ...p, [axis]: lane }, { ...q, [axis]: lane }, q];
  }
  if (!via.length) {
    if (axis !== endAxis && span > 0 && (p[endAxis] - q[endAxis]) * endDir > 0)
      return [p, { ...p, [axis]: q[axis] }, q];
    return;
  }
  // A long bypass (or self-loop) keeps its interior bends. If a block passes
  // the nearest turn, extend that lane instead of folding back over the port.
  const at = (end: Point, k: 'x' | 'y', sign: number, lane: number) =>
    end[k] + sign * Math.max(1, (lane - end[k]) * sign);
  const bends = via.map(v => ({ ...v }));
  const last = bends.length - 1;
  const startAt = at(p, axis, dir, bends[0][axis]);
  const endAt = at(q, endAxis, endDir, bends[last][endAxis]);
  if (last === 1 && axis === endAxis) {
    const lane = dir * Math.max(dir * startAt, dir * endAt);
    return straightened([p, { ...p, [axis]: lane }, { ...q, [axis]: lane }, q]);
  }
  if (last < 2) return;
  bends[0] = { ...p, [axis]: startAt };
  bends[1][axis] = startAt;
  bends[last] = { ...q, [endAxis]: endAt };
  bends[last - 1][endAxis] = endAt;
  return squared([p, ...bends, q], axis === 'x');
}

/** Points made a right-angled route: a corner put in where two don't line up (turning the other way
 *  from the stretch before, the first going `across` or up and down), and points in line dropped. */
export function squared(pts: Point[], across: boolean): Point[] {
  const out: Point[] = [pts[0]];
  let flat = across;
  for (const q of pts.slice(1)) {
    const a = out[out.length - 1];
    if (Math.abs(a.x - q.x) > 0.5 && Math.abs(a.y - q.y) > 0.5) out.push(flat ? { x: q.x, y: a.y } : { x: a.x, y: q.y });
    out.push(q);
    // Come in up or down, it goes on across, and the other way round: each point a turn.
    const b = out[out.length - 2];
    flat = Math.abs(b.y - q.y) > 0.5;
  }
  return straightened(out);
}

/** The same points without repeats or points in line between two others. */
function straightened(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const pt of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - pt.x) < 0.5 && Math.abs(last.y - pt.y) < 0.5) continue;
    const prev = out[out.length - 2];
    if (prev && ((Math.abs(prev.x - last.x) < 0.5 && Math.abs(last.x - pt.x) < 0.5) || (Math.abs(prev.y - last.y) < 0.5 && Math.abs(last.y - pt.y) < 0.5))) out.pop();
    out.push(pt);
  }
  return out;
}

/** A right-angled route with its stretch `k` (from pts[k] to pts[k + 1]) moved across to `v` (its y if
 *  it runs across, its x if up and down). Its ends stay on their items: a stretch at an end moved gets a
 *  new bend `stub` out from it. Gives the bends between the ends. */
export function movedStretch(pts: Point[], k: number, v: number, stub = 24, zoom = 1): Point[] {
  const a = pts[k], b = pts[k + 1], flat = Math.abs(a.y - b.y) <= 0.5, n = pts.length;
  // Collapse the short perpendicular bend when the two parallel stretches line up.
  // At either end the fixed stub is itself a neighbouring parallel stretch.
  const axis = flat ? 'y' : 'x';
  let nearest = 2 / zoom + 1e-9;
  const pointer = v;
  for (const neighbour of [pts[k - 1] ?? a, pts[k + 2] ?? b]) {
    const distance = Math.abs(neighbour[axis] - pointer);
    if (distance <= nearest) {
      nearest = distance;
      v = neighbour[axis];
    }
  }
  const at = (p: Point, w: number) => (flat ? { x: p.x, y: w } : { x: w, y: p.y });
  const along = (p: Point, d: number) => (flat ? { x: p.x + d, y: p.y } : { x: p.x, y: p.y + d });
  const dir = Math.sign(flat ? b.x - a.x : b.y - a.y) || 1;
  const head = k === 0 ? [a, along(a, stub * dir), at(along(a, stub * dir), v)] : [at(a, v)];
  const tail = k + 1 === n - 1 ? [at(along(b, -stub * dir), v), along(b, -stub * dir), b] : [at(b, v)];
  const route = straightened([...pts.slice(0, k), ...head, ...tail, ...pts.slice(k + 2)]);
  return route.slice(1, -1);
}

/** A smooth curve through the points (Catmull-Rom, as Béziers), as points close enough to draw it by. */
export function throughSmoothly(pts: Point[], steps = 16): Point[] {
  const out: Point[] = [pts[0]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    for (let k = 1; k <= steps; k++) out.push(bezierPoint([p1, c1, c2, p2], k / steps));
  }
  return out;
}

/** A picked link's handles: its nodes (on the board), and the middles of the stretches between its ends
 *  and nodes, to make a new node at (`at` is where in `via` it would go). */
export function linkHandles(link: Link, shape: LinkShape, zoom = 1) {
  const handles = routeHandles(link, shape);
  if (!shape.cuts?.length) return handles;
  const stride = link.style === 'elbow' || link.style === 'straight' ? 1 : 16;
  const margin = (link.style === 'elbow' ? 14 : 10) / zoom;
  handles.middles = handles.middles.flatMap(({ p, at }) => {
    const pts = link.style === 'elbow' || link.via?.length ? shape.pts.slice(at * stride, (at + 1) * stride + 1) : shape.pts;
    const free = freeMiddle({ pts, cuts: shape.cuts }, margin, p);
    return free ? [{ p: free, at }] : [];
  });
  return handles;
}

function routeHandles(link: Link, shape: LinkShape): { nodes: Point[]; middles: Array<{ p: Point; at: number }> } {
  // A right-angled one: the middle of each of its stretches, to move that stretch (see movedStretch).
  if (link.style === 'elbow') {
    const pts = shape.pts;
    return { nodes: [], middles: pts.slice(1).map((q, i) => ({ p: { x: (pts[i].x + q.x) / 2, y: (pts[i].y + q.y) / 2 }, at: i })) };
  }
  const via = link.via ?? [], all = [shape.pts[0], ...via, shape.pts[shape.pts.length - 1]];
  // Without nodes yet, the middle is on the line as it's drawn (a curve's own, not its chord's).
  // On a smooth one, halfway along each stretch of its curve (16 points each, see throughSmoothly).
  const middles = !via.length ? [{ p: pathMiddle(shape.pts).p, at: 0 }]
    : all.slice(1).map((q, i) => ({ p: link.style && link.style !== 'arc' ? { x: (all[i].x + q.x) / 2, y: (all[i].y + q.y) / 2 } : shape.pts[i * 16 + 8], at: i }));
  return { nodes: via, middles };
}

/** A selected link's middle control stays 8 px across. On an elbow stretch with room for it, it grows
 * along the stretch into the same 20 px capsule used by crop edges. Sizes stay constant on screen. */
export function linkMiddleHandleBox(link: Link, shape: LinkShape, middle: { p: Point; at: number }, zoom: number): Rect & { pill: boolean } {
  const diameter = 8 / zoom;
  let w = diameter, h = diameter, pill = false;
  if (link.style === 'elbow') {
    const a = shape.pts[middle.at], b = shape.pts[middle.at + 1];
    if (a && b && Math.hypot(b.x - a.x, b.y - a.y) * zoom >= 20) {
      pill = true;
      const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      w = (horizontal ? 20 : 8) / zoom;
      h = (horizontal ? 8 : 20) / zoom;
    }
  }
  return { x: middle.p.x - w / 2, y: middle.p.y - h / 2, w, h, pill };
}

/** The capsule answers across all of its visible area, with the same three-pixel mouse allowance the
 * old 8 px circle had. `reach` may be wider for a finger. */
export function linkMiddleHandleHit(link: Link, shape: LinkShape, middle: { p: Point; at: number }, zoom: number, point: Point, reach: number): boolean {
  const b = linkMiddleHandleBox(link, shape, middle, zoom);
  if (!b.pill) return Math.hypot(point.x - middle.p.x, point.y - middle.p.y) <= reach;
  const pad = Math.max(0, reach - 4 / zoom);
  return pointInRect(point, { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 });
}

/** Closest point on a sampled route, measured along it rather than along its chord. */
export function projectPath(pts: Point[], target: Point): number {
  let total = 0, best = Infinity, along = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], dx = pts[i].x - a.x, dy = pts[i].y - a.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const x = target.x - a.x, y = target.y - a.y;
    const k = Math.max(0, Math.min(1, (x * dx + y * dy) / (length * length)));
    const distance = Math.hypot(x - dx * k, y - dy * k);
    if (distance < best) { best = distance; along = total + length * k; }
    total += length;
  }
  return total ? along / total : 0.5;
}

/** Keep the original handle if clear. Otherwise centre it on the longest unoccupied stretch. */
export function freeMiddle(shape: LinkShape, margin: number, preferred = pathMiddle(shape.pts).p): Point | undefined {
  const { pts, cuts } = shape;
  if (!cuts?.length) return preferred;
  const clear = (p: Point) => cuts.every(r => p.x < r.x - margin || p.x > r.x + r.w + margin ||
    p.y < r.y - margin || p.y > r.y + r.h + margin);
  if (clear(preferred)) return preferred;
  const blocked: [number, number][] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], length = Math.hypot(b.x - a.x, b.y - a.y);
    for (const r of cuts) {
      let start = 0, end = 1;
      for (const axis of ['x', 'y'] as const) {
        const d = b[axis] - a[axis], lo = r[axis] - margin - a[axis], hi = lo + (axis === 'x' ? r.w : r.h) + 2 * margin;
        if (!d) { if (lo > 0 || hi < 0) end = -1; continue; }
        start = Math.max(start, (d > 0 ? lo : hi) / d);
        end = Math.min(end, (d > 0 ? hi : lo) / d);
      }
      if (start <= end) blocked.push([total + length * start, total + length * end]);
    }
    total += length;
  }
  blocked.sort((a, b) => a[0] - b[0]);
  blocked.push([total, total]);
  let cursor = 0, longest = margin, middle = 0;
  for (const [start, end] of blocked) {
    if (start - cursor > longest) { longest = start - cursor; middle = (start + cursor) / 2; }
    cursor = Math.max(cursor, end);
  }
  return middle ? pathAt(pts, middle / total).p : undefined;
}

export function pathMiddle(pts: Point[]) { return pathAt(pts, 0.5); }

export function pathAt(pts: Point[], t: number): { p: Point; segment: number } {
  const lengths = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
  let left = lengths.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, t));
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) { const k = lengths[i] ? left / lengths[i] : 0; return { segment: i, p: { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k } }; }
    left -= lengths[i];
  }
  return { p: pts[pts.length - 1], segment: Math.max(0, pts.length - 2) };
}

/** How far clear of its two items a right-angled route keeps (see around). */
const CLEAR = 8;

/** Whether a straight, level or upright stretch runs through the rectangle (grown by `by`), not just along
 *  its edge. */
function crosses(p: Point, q: Point, r: Rect, by: number): boolean {
  const x0 = r.x - by, x1 = r.x + r.w + by, y0 = r.y - by, y1 = r.y + r.h + by;
  const lo = (u: number, v: number) => Math.min(u, v), hi = (u: number, v: number) => Math.max(u, v);
  if (Math.abs(p.y - q.y) < 0.01) return p.y > y0 && p.y < y1 && hi(p.x, q.x) > x0 && lo(p.x, q.x) < x1;
  return p.x > x0 && p.x < x1 && hi(p.y, q.y) > y0 && lo(p.y, q.y) < y1;
}

/**
 * A right-angled route between two items running through either of them (the next task on a timeline
 * below it and behind, say): instead, the shortest way round them, out of the same sides and into them,
 * with as few turns as it takes. Its first and last points stay (on the items), and the bits out of them.
 */
export function around(route: Point[], ps: Side, qs: Side, from: Rect, to: Rect): Point[] {
  const through = (pts: Point[]) => pts.slice(1, -2).some((pt, i) => crosses(pt, pts[i + 2], from, CLEAR) || crosses(pt, pts[i + 2], to, CLEAR));
  if (!through(route)) return route;
  const S = 24, p = route[0], q = route[route.length - 1];
  const a = { x: p.x + NORMAL[ps].x * S, y: p.y + NORMAL[ps].y * S }, b = { x: q.x + NORMAL[qs].x * S, y: q.y + NORMAL[qs].y * S };
  // Where it may run: halfway between them (first, as the likelier of two as short), at either end's, or
  // beside either item.
  const xs = [(from.x + from.w + to.x) / 2, (to.x + to.w + from.x) / 2, a.x, b.x, from.x - S, from.x + from.w + S, to.x - S, to.x + to.w + S];
  const ys = [(from.y + from.h + to.y) / 2, (to.y + to.h + from.y) / 2, a.y, b.y, from.y - S, from.y + from.h + S, to.y - S, to.y + to.h + S];
  const ways: Point[][] = [];
  for (const x of xs) ways.push([{ x, y: a.y }, { x, y: b.y }]);
  for (const y of ys) ways.push([{ x: a.x, y }, { x: b.x, y }]);
  for (const x of xs) for (const y of ys) ways.push([{ x: a.x, y }, { x, y }, { x, y: b.y }], [{ x, y: a.y }, { x, y }, { x: b.x, y }]);
  let best: Point[] | null = null, least = Infinity;
  for (const w of ways) {
    // (Each stretch looked at as it is, before those in line are joined: none going back over the bit out.)
    const raw = [p, a, ...w, b, q];
    if (through(raw)) continue;
    const pts = straightened(raw);
    // Shortest, a turn counting as 40 more.
    const cost = pts.slice(1).reduce((n, pt, i) => n + Math.abs(pt.x - pts[i].x) + Math.abs(pt.y - pts[i].y), 0) + pts.length * 40;
    if (cost < least) { least = cost; best = pts; }
  }
  return best ?? route;
}

/** Right angles from p out of side `ps` to q into side `qs`, without points in line between others. */
export function elbowRoute(p: Point, ps: Side, q: Point, qs: Side): Point[] {
  const S = 24, n1 = NORMAL[ps], n2 = NORMAL[qs];
  const a = { x: p.x + n1.x * S, y: p.y + n1.y * S }, b = { x: q.x + n2.x * S, y: q.y + n2.y * S };
  const across1 = n1.y === 0, across2 = n2.y === 0;
  // Out of opposite sides, the other end back past where it set out (the next task on a timeline, starting
  // before this one ends): round between them, halfway down (or across), not back through either.
  const back = n1.x === -n2.x && n1.y === -n2.y && (across1 ? (b.x - a.x) * n1.x : (b.y - a.y) * n1.y) < 0;
  // Out of and into sides facing the same way: out as far as the further of them, round and back in.
  const same = n1.x === n2.x && n1.y === n2.y, far = (u: number, v: number, d: number) => (d > 0 ? Math.max(u, v) : Math.min(u, v));
  const mid = back ? (across1 ? [{ x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }] : [{ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }])
    : same ? (across1 ? [{ x: far(a.x, b.x, n1.x), y: a.y }, { x: far(a.x, b.x, n1.x), y: b.y }] : [{ x: a.x, y: far(a.y, b.y, n1.y) }, { x: b.x, y: far(a.y, b.y, n1.y) }])
    : across1 && across2 ? [{ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }]
    : !across1 && !across2 ? [{ x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }]
    // Out across, into a side up or down (or the other way round): one turn, where they meet; that
    // corner back behind where it set out, or coming at the other side from behind (it'd run back
    // through what it leaves, say), the other corner.
    : across1 ? [(b.x - a.x) * n1.x >= 0 && (a.y - b.y) * n2.y >= 0 ? { x: b.x, y: a.y } : { x: a.x, y: b.y }]
    : [(b.y - a.y) * n1.y >= 0 && (a.x - b.x) * n2.x >= 0 ? { x: a.x, y: b.y } : { x: b.x, y: a.y }];
  const all = [p, a, ...mid, b, q], out: Point[] = [];
  for (const pt of all) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - pt.x) < 0.01 && Math.abs(last.y - pt.y) < 0.01) continue;
    const prev = out[out.length - 2];
    // In line with the two before it: the one between goes.
    if (prev && ((Math.abs(prev.x - last.x) < 0.01 && Math.abs(last.x - pt.x) < 0.01) || (Math.abs(prev.y - last.y) < 0.01 && Math.abs(last.y - pt.y) < 0.01))) out.pop();
    out.push(pt);
  }
  return out;
}

/**
 * Right-angled links kept from lying on one another: a stretch of one along a stretch already there
 * (the same way, as good as on the same line, overlapping) moves across by `step` till it's clear,
 * the stretches either side of it following, so it stays in right angles. Changes the points in place.
 */
export function spreadElbows(shapes: (LinkShape & { spacing?: number })[], step: number): void {
  const taken: Array<{ upright: boolean; at: number; from: number; to: number; spacing: number }> = [];
  for (const sh of shapes) {
    if (sh.curve || sh.pts.length < 2) continue;
    const spacing = sh.spacing ?? step;
    const pts = sh.pts.map((p) => ({ ...p }));
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], upright = Math.abs(p.x - q.x) < 0.01;
      if (!upright && Math.abs(p.y - q.y) >= 0.01) continue;
      const from = Math.min(upright ? p.y : p.x, upright ? q.y : q.x), to = Math.max(upright ? p.y : p.x, upright ? q.y : q.x);
      const was = upright ? p.x : p.y;
      let at = was;
      for (let n = 0; n < 8; n++) {
        const overlap = taken.find(t => t.upright === upright && Math.abs(t.at - at) < (spacing + t.spacing) * .45 && t.from < to - .5 && t.to > from + .5);
        if (!overlap) break;
        at += (spacing + overlap.spacing) / 2;
      }
      if (at !== was) { if (upright) { p.x = at; q.x = at; } else { p.y = at; q.y = at; } }
      taken.push({ upright, at, from, to, spacing });
    }
    sh.pts = pts;
  }
}

/** Intersect each drawn segment with the box, including contact with its boundary. */
export function pathCrosses(pts: Point[], r: Rect): boolean {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (Math.max(a.x, b.x) < r.x || Math.min(a.x, b.x) > r.x + r.w ||
        Math.max(a.y, b.y) < r.y || Math.min(a.y, b.y) > r.y + r.h) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (!dx || !dy) return true;
    const x1 = (r.x - a.x) / dx, x2 = (r.x + r.w - a.x) / dx;
    const y1 = (r.y - a.y) / dy, y2 = (r.y + r.h - a.y) / dy;
    if (Math.max(0, Math.min(x1, x2), Math.min(y1, y2)) <= Math.min(1, Math.max(x1, x2), Math.max(y1, y2))) return true;
  }
  return false;
}

/** How far a point is from a line through points. */
export function distToPath(p: Point, pts: Point[]): number {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, distToSegment(p, pts[i - 1], pts[i]));
  return d;
}

export function bezierPoint([a, b, c, d]: Bezier, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
    y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
  };
}

export function distToBezier(p: Point, curve: Bezier): number {
  let d = Infinity, prev = curve[0];
  for (let i = 1; i <= 24; i++) {
    const q = bezierPoint(curve, i / 24);
    d = Math.min(d, distToSegment(p, prev, q));
    prev = q;
  }
  return d;
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// One continuous native pen path. Retrace one wing so both wings meet the tip.
export function arrowPoints(a: Point, b: Point, scale = 1): Point[] {
  const halfAngle = 37.5 * Math.PI / 180;
  // Wing length is in board units, independent of shaft length and viewport zoom.
  const length = Math.hypot(a.x - b.x, a.y - b.y);
  const depth = length ? 24 * scale * Math.cos(halfAngle) / length : 0;
  const dx = (a.x - b.x) * depth, dy = (a.y - b.y) * depth;
  const spread = Math.tan(halfAngle);
  const wing = (sign: number) => ({ x: b.x + dx - sign * dy * spread, y: b.y + dy + sign * dx * spread });
  return [a, b, wing(1), b, wing(-1)];
}

/** Audio notes: the play button's centre and radius, scaled with the card's height (drawn 64 high). */
export const audioButton = (it: Rect): Point & { r: number } => {
  const k = it.h / 64;
  return { x: it.x + 32 * k, y: it.y + it.h / 2, r: 20 * k };
};
export function onAudioButton(it: Item, p: Point): boolean {
  const b = audioButton(it);
  return Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 4;
}

export function inkNodes(it: Item): PathNode[] {
  const k = it.w / (it.iw || it.w || 1);
  const nodes = pathNodes(it.pts ?? [], it.ph, (x, y) => ({ x: it.x + x * k, y: it.y + y * k }));
  if (it.smartArrow && nodes.length >= 2)
    return arrowPoints(nodes[0].p, nodes[1].p).map(p => ({ p, i: p, o: p }));
  it.bends?.forEach((bend, i) => { if (bend && nodes[i]) nodes[i].bend = bend; });
  return nodes;
}

export function shapeLineTurns(a: Point, b: Point): [Point, Point, Point, Point] {
  const dx = b.x - a.x, dy = b.y - a.y;
  const across = Math.abs(dx) >= Math.abs(dy);
  const c = across ? { x: a.x + dx / 2, y: a.y } : { x: a.x, y: a.y + dy / 2 };
  const d = across ? { x: c.x, y: b.y } : { x: b.x, y: c.y };
  return [a, c, d, b];
}

/** Automatic routes are derived from the two stored ends, never extra editable vertices. */
export function shapeLinePath(nodes: PathNode[], style: Item['inkStyle'], line: LineCorners = {}): PathNode[] {
  if (!style || nodes.length !== 2) return nodes;
  const [start, end] = nodes, a = start.p, b = end.p;
  if (style === 'arc') return [{ ...start, bend: -.4 }, end];
  const pts = shapeLineTurns(a, b), [, c, d] = pts;
  if (style === 'curve') return [{ p: a, i: a, o: c }, { p: b, i: d, o: b }];
  const corner = (p: Point): PathNode => ({ p, i: p, o: p });
  if (a.x === b.x || a.y === b.y) return [corner(a), corner(b)];
  const { radii } = cornerSizes(pts, line);
  const turn = (a.y === c.y ? -1 : 1) * Math.sign((b.x - a.x) * (b.y - a.y)) * (Math.SQRT2 - 1);
  function bend(p: Point, before: Point, after: Point, r: number, angle: number) {
    if (!r) return [corner(p)];
    const toward = (q: Point) => corner({
      x: p.x + Math.sign(q.x - p.x) * r, y: p.y + Math.sign(q.y - p.y) * r,
    });
    return [{ ...toward(before), bend: angle }, toward(after)];
  }
  return [corner(a), ...bend(c, a, d, radii[0], turn), ...bend(d, c, b, radii[1], -turn), corner(b)];
}

/** An ink stroke's points on the board. */
export function inkPoints(it: Item): Point[] {
  const pts = it.pts ?? [], k = it.w / (it.iw || it.w || 1), out: Point[] = [];
  // A line drawn with "Перо" with curves: along them.
  if (it.smartArrow) return inkNodes(it).map(n => n.p);
  if (it.shapeLine === 'arrow' && pts.length === 4) {
    const [a, b] = inkNodes(it);
    return taperedArrow(a.p, b.p, it.arrowScale);
  }
  if (it.ph || it.bends || it.inkStyle) return flattenPath(shapeLinePath(inkNodes(it), it.inkStyle, it), false);
  for (let i = 0; i + 1 < pts.length; i += 2) out.push({ x: it.x + pts[i] * k, y: it.y + pts[i + 1] * k });
  return out;
}

/** Whether the point is within `tol` of the stroke's line. */
export function nearInk(it: Item, p: Point, tol: number): boolean {
  p = toLocal(it, p);
  const pts = inkPoints(it), r = (it.sw ?? 2) * (it.w / (it.iw || it.w || 1)) / 2 + tol;
  if (it.shapeLine === 'arrow' && pointInPolygon(p, pts)) return true;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= r;
  for (let i = 1; i < pts.length; i++) if (distToSegment(p, pts[i - 1], pts[i]) <= r) return true;
  return false;
}

/** A child component already contributes its artwork. Its backing frame and
 *  label aren't extra content. Keep explicitly sized boxes and empty children. */
export function componentBounds(parts: Item[]): Rect | null {
  const nested = (i: Item) => i.type === 'frame' && (i.comp || i.inst || i.nestedFrame) && !i.fold;
  if (!parts.some(nested)) return boundsOf(parts);
  const visible: Item[] = [];
  for (const part of parts) {
    if (!nested(part)) visible.push(part);
    else if (part.air || part.constraintBox || !part.members?.length) {
      const box = part.inst && part.constraintBox ? instanceBounds(part, parts) : part;
      visible.push({ ...part, ...box, type: 'rect' });
    }
  }
  return boundsOf(visible);
}

/** An instance hugs its visible contents, without the source frame's padding; empty ones keep a box. A
 *  component (unfolded) too: what it holds, however deep. One with room of its own (`air`): its frame. */
export const instanceBounds = (it: Item, items: Item[]): Rect => {
  if (it.air) return boxOf(it);
  if (it.inst && it.constraintBox) {
    const r = it.constraintBox;
    return { x: it.x + r.x, y: it.y + r.y, w: r.w, h: r.h };
  }
  if (!it.comp || it.fold) return componentBounds(items.filter((i) => i.host === it.id)) ?? boxOf(it);
  const by = new Map(items.map((i) => [i.id, i])), held: Item[] = [], seen = new Set<string>();
  const walk = (f: Item) => (f.members ?? []).forEach((m) => { const o = by.get(m); if (o && !seen.has(m)) { seen.add(m); held.push(o); walk(o); } });
  walk(it);
  return componentBounds(held) ?? boxOf(it);
};
/** Whether it's drawn and framed by what it holds (see instanceBounds): an instance, an unfolded component. */
export const hugsContents = (it: Item): boolean => !!it.inst || (!!it.comp && !it.fold);

/**
 * Topmost item under the point. Ink counts only near its line. A frame counts on its label and
 * anywhere inside, so it can be grabbed by any empty spot (frames lie under everything else).
 */

export function hitItem(items: Item[], p: Point, zoom: number): Item | null {
  const at = p;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    // A turned item is tested in its own frame, where it lies square.
    p = it.rot ? toLocal(it, at) : at;
    if (it.type === 'frame') {
      if (it.host && it.nestedFrame) continue;
      const b = hugsContents(it) ? instanceBounds(it, items) : it, q = hugsContents(it) ? at : p;
      const onLabel = !it.fold && !it.tl && q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y - frameLabelHeight(it) && q.y < b.y;
      if (onLabel || pointInRect(q, b)) return it;
      continue;
    }
    if (it.type === 'ink') {
      if (it.inDoc && it.docInk) continue; // Its page handles selection and double clicks.
      // A horizontal or vertical line's box is only as thick as the stroke.
      // Pad the quick bounds check too, then follow the actual path.
      const pad = it.shapeLine ? 10 / zoom : 0;
      if (p.x >= it.x - pad && p.x <= it.x + it.w + pad && p.y >= it.y - pad && p.y <= it.y + it.h + pad
        && nearInk(it, at, pad || 5 / zoom)) return it;
      continue;
    }
    if (it.type === 'polygon') {
      if (pointInRect(p, it) && pointInPolygon(p, polyPoints(it))) return it;
      continue;
    }
    if (it.type === 'ellipse') {
      const c = center(it);
      if (((p.x - c.x) / (it.w / 2)) ** 2 + ((p.y - c.y) / (it.h / 2)) ** 2 <= 1) return it;
      continue;
    }
    if (it.opinion) {
      if (onOpinion(it, p)) return it;
      continue;
    }
    if (pointInRect(p, it)) return it;
  }
  return null;
}

/** Only attached objects set the connector's level. A loose point has no paint layer. */
export function linkDepth(link: Link, order: ReadonlyMap<string, number>, get: (id: string) => Item | undefined): number {
  if (link.mind) return 0;
  const from = order.get(link.from) ?? 0, to = order.get(link.to) ?? 0;
  if (from < to && get(link.from)?.pt) return to;
  if (to < from && get(link.to)?.pt) return from;
  return Math.min(from, to);
}

export function hitLink(links: Link[], get: (id: string) => Item | undefined, p: Point, zoom: number,
  order?: ReadonlyMap<string, number>, above = -1): Link | null {
  const tol = 7 / zoom;
  for (let i = links.length - 1; i >= 0; i--) {
    if (above >= 0 && order && linkDepth(links[i], order, get) <= above) continue;
    const shape = linkShape(links[i], get);
    if (shape && !shape.cuts?.some(r => pointInRect(p, r)) && distToPath(p, linkTrack(links[i], shape.pts, zoom)) <= tol) return links[i];
  }
  return null;
}

export function boundsOf(items: Item[], measure: (it: Item) => Rect = boxOf): Rect | null {
  if (!items.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const it of items) {
    const b = measure(it);
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y - frameLabelHeight(it));
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
