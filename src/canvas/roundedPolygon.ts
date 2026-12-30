import type { Point } from './geometry';

export function traceRoundedPolygon(ctx: CanvasPath, pts: Point[], rad: number) {
  const n = pts.length;
  // Each corner rounded, its curve reaching no further than halfway along either side of it (how far it
  // reaches for a radius depends on the corner's angle); from the middle of the last side.
  const mid = { x: (pts[n - 1].x + pts[0].x) / 2, y: (pts[n - 1].y + pts[0].y) / 2 };
  ctx.moveTo(mid.x, mid.y);
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const la = Math.hypot(a.x - p.x, a.y - p.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    if (!la || !lb) { ctx.lineTo(p.x, p.y); continue; }
    const cos = ((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y)) / (la * lb), half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2;
    ctx.arcTo(p.x, p.y, b.x, b.y, Math.max(0, Math.min(rad, (Math.min(la, lb) / 2) * Math.tan(half))));
  }
  ctx.closePath();
}
