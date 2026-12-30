import type { Point } from '../canvas/geometry';

/** Keep the measured points, filling sparse turns without waiting for a future sample.
 * A circular arc through three samples gives the tangent at the current segment's start.
 * Approximate it by a quadratic and keep the extra samples in the saved stroke too. */
export function appendStylusPoint(pts: Point[], previous: Point | undefined, point: Point, zoom: number) {
  const last = pts[pts.length - 1];
  const dx = point.x - last.x, dy = point.y - last.y;
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || !distance) return previous;
  if (previous && distance * zoom > 3) {
    const ax = last.x - previous.x, ay = last.y - previous.y;
    const dot = ax * dx + ay * dy, length = Math.hypot(ax, ay);
    // Don't round a reversal, amplify a tiny jitter, or invent a loop at a corner.
    if (length * zoom > 1 && dot > 0 && distance < 4 * length) {
      const bend = (ax * dy - ay * dx) / (length * length + dot);
      const deviation = Math.abs(bend) * distance * zoom / 4;
      if (Math.abs(bend) <= 0.7 && deviation > 0.25) {
        const steps = Math.min(16, Math.ceil(Math.sqrt(deviation / 0.2)));
        for (let i = 1; i < steps; i++) {
          const t = i / steps, offset = bend * t * (1 - t);
          pts.push({ x: last.x + dx * t + dy * offset, y: last.y + dy * t - dx * offset });
        }
      }
    }
  }
  pts.push(point);
  return last;
}
