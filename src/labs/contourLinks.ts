import { angleOf, anchorAt, bezierPoint, center, fromLocal, linkShape, outlineCurved, RECT_CORNER, pointInPolygon, polyExit, polyPoints, sidePoint, starRound, toLocal, type Bezier, type Point } from '../canvas/geometry';
import { isShape, type ContourAnchor, type Item, type Link, type Side } from '../model/types';
import type { Board } from '../model/board';
import { labOn } from './labs';

// All pick tolerances are screen pixels. Stored pins and existing drawings are independent of the switch.
const REACH = 10, MAGNET = 6;
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
const lerp = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const eligible = (it: Item) => isShape(it) && !it.pt && !it.tie && !it.shapeLine && it.w > 0 && it.h > 0;
export const usesContour = (it: Item) => labOn('contourLinks') && eligible(it);

interface Outline { points: Point[]; magnets: Point[] }
const outlines = new WeakMap<Item, Outline>();

/** Local coordinates, before rotation. Round the same corners and clamp the tangent distances
 * the same way as Canvas arcTo. Only actual corners and long sides act as magnets. */
function buildOutline(it: Item): Outline {
  const { x, y, w, h } = it;
  const points: Point[] = [], magnets: Point[] = [];
  if (it.type === 'ellipse') {
    const c = center(it);
    for (let i = 0; i < 128; i++) {
      const t = i * Math.PI / 64;
      const p = { x: c.x + w / 2 * Math.cos(t), y: c.y + h / 2 * Math.sin(t) };
      points.push(p);
      if (i % 32 === 0) magnets.push(p);
    }
    return { points, magnets };
  }
  if (it.type === 'polygon' && !it.shape && it.vx && it.vh && it.rad) {
    // Pen paths may have both handles and rounded nodes. Sample the very same
    // clipped segments used for painting instead of rounding the samples again.
    const add = (x: number, y: number) => { points.push({ x, y }); };
    outlineCurved({
      moveTo: add, lineTo: add, closePath() {},
      bezierCurveTo(ax, ay, bx, by, x, y) {
        const curve: Bezier = [points[points.length - 1], { x: ax, y: ay }, { x: bx, y: by }, { x, y }];
        for (let i = 1; i <= 16; i++) {
          points.push(bezierPoint(curve, i / 16));
          if (i === 8) magnets.push(points[points.length - 1]);
        }
      },
    }, it, it.rad);
    return { points, magnets };
  }
  const rect = it.type === 'rect';
  const raw = rect ? [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] : polyPoints(it);
  const smooth = it.shape === 'cloud' || it.shape === 'cylinder' || (it.shape === 'star' && it.rad === undefined && it.corners === undefined && it.rayDepth == null);
  const radius = smooth ? 0 : it.rad ?? (rect ? RECT_CORNER : it.shape === 'star' ? starRound(it) : 0);
  for (let i = 0; i < raw.length; i++) {
    const a = raw[(i + raw.length - 1) % raw.length], p = raw[i], b = raw[(i + 1) % raw.length];
    const u = distance(a, p), v = distance(b, p);
    if (!u || !v) { points.push(p); continue; }
    const ax = (a.x - p.x) / u, ay = (a.y - p.y) / u, bx = (b.x - p.x) / v, by = (b.y - p.y) / v;
    const half = Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by))) / 2;
    const inset = Math.min(radius / Math.tan(half), u / 2, v / 2);
    if (inset > 0.001 && half > 0.001) {
      const r = inset * Math.tan(half), sign = Math.sign(ay * bx - ax * by);
      const o = { x: p.x + ax * inset + sign * ay * r, y: p.y + ay * inset - sign * ax * r };
      const start = Math.atan2(sign * ax, -sign * ay);
      for (let k = 0; k <= 12; k++) {
        const t = start + sign * (Math.PI - 2 * half) * k / 12;
        const q = { x: o.x + r * Math.cos(t), y: o.y + r * Math.sin(t) };
        points.push(q);
        if (k === 6) magnets.push(q);
      }
    } else {
      points.push(p);
      if (half < 1.25 || (smooth && distance(p, center(it)) > Math.max(distance(a, center(it)), distance(b, center(it))))) magnets.push(p);
    }
  }
  return { points, magnets };
}

// Board items are replaced on change. A drag and all links sharing an item reuse its outline.
function outline(it: Item) {
  let path = outlines.get(it);
  if (!path) { path = buildOutline(it); outlines.set(it, path); }
  return path;
}

function closest(it: Item, p: Point, snap = 0): Point {
  const { points, magnets } = outline(it);
  let best = Infinity, result = center(it);
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length], dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (!len2) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    const q = lerp(a, b, t), d = distance(p, q);
    if (d < best) {
      best = d;
      result = snap && len2 > 16 * snap * snap && Math.abs(t - 0.5) * Math.sqrt(len2) <= snap ? lerp(a, b, 0.5) : q;
    }
  }
  if (snap) {
    let reach = snap;
    const near = result;
    for (const q of magnets) {
      const d = distance(q, near);
      if (d < reach) { result = q; reach = d; }
    }
  }
  return result;
}

/** Cast from outside inwards, so a second intersection in a star's notch cannot hide the endpoint. */
function facingPoint(it: Item, toward: Point) {
  const c = center(it), a = Math.atan2(toward.y - c.y, toward.x - c.x);
  const dx = Math.cos(a) * (it.w + it.h), dy = Math.sin(a) * (it.w + it.h);
  const from = { x: c.x + dx, y: c.y + dy };
  const t = polyExit(outline(it).points, from, -dx, -dy);
  return Number.isFinite(t) ? lerp(from, c, t) : closest(it, from);
}

function normalized(it: Item, q: Point) {
  return { x: (q.x - it.x) / it.w, y: (q.y - it.y) / it.h };
}

/** Keep the preview automatic until release. Save the actual attachment in the
 * shape's coordinates, so it follows the shape but never chases the other end. */
export function fixedContourPins(link: Link, get: (id: string) => Item | undefined) {
  if (link.mind) return;
  const pending = (id: string, pin?: ContourAnchor, side?: Side) => {
    if (pin !== 'auto' && (pin || side || !labOn('contourLinks'))) return;
    const it = get(id);
    return it && eligible(it) ? it : undefined;
  };
  const a = pending(link.from, link.fromContour, link.fromSide);
  const b = pending(link.to, link.toContour, link.toSide);
  if (!a && !b) return;
  const pts = linkShape(link, get)?.pts;
  if (!pts?.length) return;
  const pin = (it: Item, p: Point): ContourAnchor => {
    const q = toLocal(it, p);
    // Older unsided curves can meet the bounding box outside the silhouette.
    if (distance(closest(it, q), q) > 0.01) {
      const { side, at } = anchorAt(it, p, 0);
      if (distance(sidePoint(it, side, 0, at), p) < 0.01) return { box: side, at };
    }
    return normalized(it, q);
  };
  return { ...(a && { fromContour: pin(a, pts[0]) }), ...(b && { toContour: pin(b, pts[pts.length - 1]) }) };
}

/** Older boards can still have automatic pins. Resolve them just before the
 * first displacement, in the same undo step. Moving a pair leaves its link alone. */
export function pinBeforeMove(board: Board, moving: Pick<Set<string>, 'has'>) {
  for (const link of board.linkList()) {
    if (moving.has(link.from) === moving.has(link.to)) continue;
    const pins = fixedContourPins(link, id => board.get(id));
    if (pins) board.updateLink(link.id, pins);
  }
}

export function contourAt(it: Item, cursor: Point, z: number, box = false): ContourAnchor | undefined {
  if (!eligible(it)) return;
  // Imported diagrams have legacy outline ports even without the switch.
  // An explicit box pin takes precedence on just this end.
  if (!labOn('contourLinks') && !it.contourLinks) return;
  if (box || !labOn('contourLinks')) {
    const { side, at } = anchorAt(it, cursor, REACH / z);
    return { box: side, at };
  }
  const p = toLocal(it, cursor);
  if (distance(closest(it, p), p) > REACH / z && pointInPolygon(p, outline(it).points)) return 'auto';
  return normalized(it, closest(it, p, MAGNET / z));
}

export function contourFromSide(it: Item, side: Side | null, box = false): ContourAnchor | undefined {
  if (!usesContour(it)) return;
  if (box && side) return { box: side, at: 0.5 };
  return side ? normalized(it, facingPoint(it, toLocal(it, sidePoint(it, side)))) : 'auto';
}

export function contourPort(it: Item, pin: ContourAnchor | undefined, toward: Point) {
  if (!pin || !eligible(it)) return;
  if (typeof pin === 'object' && 'box' in pin) {
    return { point: sidePoint(it, pin.box, 0, pin.at), side: pin.box, at: pin.at, box: true };
  }
  const q = pin === 'auto' ? facingPoint(it, toLocal(it, toward))
    : closest(it, { x: it.x + pin.x * it.w, y: it.y + pin.y * it.h });
  const point = fromLocal(it, q);
  return { point, ...anchorAt(it, point, 0), box: false };
}

/** Include a narrow strip just outside the silhouette, without reaching through an object above it. */
export function nearContour(items: Item[], hit: Item | null, w: Point, z: number, box = false, skip?: string) {
  if (!labOn('contourLinks')) return hit;
  const reach = REACH / z;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.id === hit?.id) break;
    if (it.id === skip || it.host || !eligible(it)) continue;
    const p = it.rot ? toLocal(it, w) : w;
    if (p.x < it.x - reach || p.y < it.y - reach || p.x > it.x + it.w + reach || p.y > it.y + it.h + reach) continue;
    if (box || distance(closest(it, p), p) <= reach) return it;
  }
  return hit;
}

export function drawContour(ctx: CanvasRenderingContext2D, it: Item, z: number, color: string, port?: ReturnType<typeof contourPort>) {
  const c = center(it);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(angleOf(it));
  ctx.translate(-c.x, -c.y);
  ctx.beginPath();
  if (port?.box) ctx.rect(it.x, it.y, it.w, it.h);
  else for (const q of outline(it).points) ctx.lineTo(q.x, q.y);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2 / z;
  ctx.globalAlpha *= 0.4;
  ctx.stroke();
  ctx.restore();
  if (port) {
    const point = port.point;
    ctx.save();
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4 / z, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
}

/** An automatic end faces the first bend or the other end's pin. Two automatic ends face each other. */
export function contourPorts(a: Item, b: Item, from?: ContourAnchor, to?: ContourAnchor, via?: Point[]) {
  if (!from && !to) return { left: undefined, right: undefined };
  const first = via?.[0], last = via?.at(-1);
  const left = from && from !== 'auto' ? contourPort(a, from, first ?? center(b)) : undefined;
  const right = contourPort(b, to, last ?? left?.point ?? center(a));
  return { left: left ?? contourPort(a, from, first ?? right?.point ?? center(b)), right };
}
