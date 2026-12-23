import { shownRects } from '../layout';

// The narrow strip between two visible panels is still canvas. Suppress
// only the preview, without covering the canvas or changing its hit targets.
export function inRailGap(x: number, y: number): boolean {
  const panels = shownRects('.draw-panel, .tools-more, .objects-menu, .icon-pick, .extra-shapes, .shape-menu, .drawing-settings');
  if (!panels.length) return false;
  let left = -Infinity, right = Infinity;
  for (const r of [...panels, ...shownRects('.tools')]) {
    if (y < r.top || y >= r.bottom) continue;
    if (r.right <= x) left = Math.max(left, r.right);
    if (r.left > x) right = Math.min(right, r.left);
  }
  // Rail spacing is 9–12px, with a small allowance for the opening animation.
  return right - left <= 24;
}
