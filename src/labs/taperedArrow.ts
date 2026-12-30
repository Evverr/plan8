import type { Point } from '../canvas/geometry';
import type { Item } from '../model/types';

export const standaloneArrow = (it: Item) => it.type === 'ink' && it.shapeLine === 'arrow' && !it.feedbackCard;
export const arrowStroke = (it: Item) => it.sc ?? '#FFFFFF';
export const arrowOpacity = (it: Item) => it.sc === 'none' ? 0 : it.so ?? .9;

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

export function fillArrow(ctx: CanvasRenderingContext2D, points: Point[], color: string,
  { unit = 1, stroke = '#FFFFFF', opacity = ctx.globalAlpha ? .9 : 0 } = {}): void {
  if (!points.length) return;
  const trace = () => {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
  };
  ctx.fillStyle = color;
  trace();
  ctx.fill();
  if (!opacity || stroke === 'none') return;
  ctx.save();
  const width = 1.5 * unit;
  // Keep only the outer half of a double-width stroke, even with a translucent fill.
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const {x, y} of points) {
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  ctx.rect(left - width, top - width, right - left + 2 * width, bottom - top + 2 * width);
  ctx.clip('evenodd');
  trace();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2 * width;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

// Fixed head and shaft thickness. Leave room for the part tucked under the card.
export function feedbackSpan(start: Point, tip: Point, unit = 1) {
  const size = 144 * unit, dx = start.x - tip.x, dy = start.y - tip.y;
  const length = Math.hypot(dx, dy), min = minSpan * size + 12 * unit;
  const tail = length >= min ? start : length
    ? { x: tip.x + dx * min / length, y: tip.y + dy * min / length }
    : { x: tip.x - min, y: tip.y };
  return { tail, scale: size / Math.max(length, min) };
}
