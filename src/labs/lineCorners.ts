import type { Point } from '../canvas/geometry';
import type { LineCorners } from '../model/types';

const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

/** Preserve the old 10-unit cap for unedited lines. Each inner run is shared
 * by two corners. An individual corner can also use its neighbour's spare room. */
export function cornerSizes(pts: Point[], line: LineCorners) {
  const legs = pts.slice(1).map((p, i) => length(p, pts[i]));
  const common = line.elbowRadius;
  const requested = legs.slice(1).map((after, i) => {
    const before = legs[i], local = line.elbowCorners?.[i];
    if (local != null && Number.isFinite(local)) return Math.max(0, Math.min(local, before, after));
    if (common === undefined) return Math.min(10, before / 2, after / 2);
    const limit = Math.min(i === 0 ? before : before / 2, i === legs.length - 2 ? after : after / 2);
    return common === 'max' ? limit : Math.min(limit, Number.isFinite(common) ? Math.max(0, common) : 10);
  });
  const space = (leg: number, neighbour = 0) => leg - Math.min(leg / 2, neighbour);
  const radii = requested.map((r, i) => Math.min(r, space(legs[i], requested[i-1]), space(legs[i+1], requested[i+1])));
  return { legs, radii };
}

export function cornerLimit(legs: number[], radii: number[], i: number, together: boolean) {
  const remaining = (leg: number, other: number | undefined) =>
    other === undefined ? leg : together ? leg / 2 : leg - other;
  return Math.min(remaining(legs[i], radii[i-1]), remaining(legs[i+1], radii[i+1]));
}

/** Sample the same circular turns as canvas arcTo for clicks, crossings and inserts.
 * The orthogonal vertices themselves stay intact for moving straight stretches. */
export function roundedRoute(pts: Point[], radii: number[], zoom = 1): Point[] {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i-1], p = pts[i], b = pts[i+1], r = radii[i-1];
    const start = Math.atan2(p.y - a.y, p.x - a.x), end = Math.atan2(b.y - p.y, b.x - p.x);
    const turn = Math.atan2(Math.sin(end - start), Math.cos(end - start));
    if (!r || Math.abs(Math.sin(turn)) < 1e-6) { out.push(p); continue; }
    const distance = r * Math.tan(Math.abs(turn) / 2), side = r * Math.sign(turn);
    const x = p.x - distance * Math.cos(start) - side * Math.sin(start);
    const y = p.y - distance * Math.sin(start) + side * Math.cos(start);
    const steps = Math.max(1, Math.min(512, Math.ceil(Math.abs(turn) * Math.sqrt(r * zoom))));
    for (let j = 0; j <= steps; j++) {
      const angle = start + turn * j / steps;
      out.push({ x: x + side * Math.sin(angle), y: y - side * Math.cos(angle) });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
