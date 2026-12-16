import type { TextLayout } from '../canvas/text';
import type { TextAlign } from '../model/types';

// The renderer drops cached layouts when a font loads. Reuse the same line widths while zooming.
const widths = new WeakMap<TextLayout, number[]>();

export function drawTextOverview(ctx: CanvasRenderingContext2D, layout: TextLayout, x: number, y: number,
  width: number, align: TextAlign, ink: string, opacity: number, zoom: number) {
  if (width <= 0 || !opacity) return;
  let lengths = widths.get(layout);
  if (!lengths) {
    lengths = layout.lines.map(line => line.trim() ? ctx.measureText(line).width : 0);
    widths.set(layout, lengths);
  }
  const height = Math.min(layout.lineHeight * .75, Math.max(layout.size * .55, .85 / zoom));
  ctx.save();
  ctx.fillStyle = ink;
  ctx.globalAlpha = opacity * .35;
  ctx.beginPath();
  for (const length of lengths) {
    const w = Math.min(length, width);
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    if (w > 0) ctx.roundRect(left, y + (layout.lineHeight - height) / 2, w, height, height / 2);
    y += layout.lineHeight;
  }
  ctx.fill();
  ctx.restore();
}
