import type { Point } from '../canvas/geometry';

// In units of the arrow's length. The rounded tail touches (0, 0), the tip (1, 0).
// Sample just the corners once so rendering, bounds and picking share the same outline.
const outline = (() => {
  const points: Point[] = [];
  const line = (x: number, y: number) => points.push({ x, y });
  const round = (cx: number, cy: number, x: number, y: number) => {
    const p = points[points.length - 1];
    for (let i = 1; i <= 12; i++) {
      const t = i / 12, u = 1 - t;
      line(u * u * p.x + 2 * u * t * cx + t * t * x, u * u * p.y + 2 * u * t * cy + t * t * y);
    }
  };
  line(.012, -.012);
  line(.756, -.054);
  line(.744, -.113);
  round(.739, -.14, .765, -.126);
  line(.987, -.014);
  round(1.013, 0, .987, .014);
  line(.765, .126);
  round(.739, .14, .744, .113);
  line(.756, .054);
  line(.012, .012);
  round(-.012, 0, .012, -.012);
  return points;
})();

// The head and rounded tail occupy just under 28% of the original length.
// Stop when they meet so that shortening never turns the shaft inside out.
const minSpan = .28;

export function stretchArrowTail(anchor: Point, original: Point, end: Point, scale = 1) {
  const size = Math.hypot(original.x - anchor.x, original.y - anchor.y) * scale;
  const length = Math.hypot(end.x - anchor.x, end.y - anchor.y);
  if (!size) return { end, scale: 1 };
  if (length >= minSpan * size) return { end, scale: size / length };
  const direction = length ? end : original;
  const k = minSpan * size / (length || size / scale);
  return {
    end: { x: anchor.x + (direction.x - anchor.x) * k, y: anchor.y + (direction.y - anchor.y) * k },
    scale: 1 / minSpan,
  };
}

export function taperedArrow(a: Point, b: Point, scale = 1): Point[] {
  const dx = b.x - a.x, dy = b.y - a.y;
  return outline.map(({ x, y }) => {
    // The cap stays at the start and every point of the head stays relative to the tip.
    const u = x < .5 ? x * scale : 1 + (x - 1) * scale, v = y * scale;
    return { x: a.x + u * dx - v * dy, y: a.y + u * dy + v * dx };
  });
}

export function fillArrow(ctx: CanvasRenderingContext2D, points: Point[], color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fill();
}
