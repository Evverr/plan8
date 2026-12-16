import type { TextLayout } from '../canvas/text';
import type { TextAlign } from '../model/types';

// The renderer drops cached layouts when a font loads. Reuse the same line widths while zooming.
const widths = new WeakMap<TextLayout, number[]>();

export function drawTextOverview(ctx: CanvasRenderingContext2D, layout: TextLayout, x: number, y: number,
  width: number, align: TextAlign, ink: string, opacity: number, zoom: number) {
  if (width <= 0 || !opacity) return;
  let lengths = widths.get(layout);
  if (!lengths) {
    lengths = layout.lines.map((line, i) => layout.rows?.[i].width ?? (line.trim() ? ctx.measureText(line).width : 0));
    widths.set(layout, lengths);
  }
  ctx.save();
  ctx.fillStyle = ink;
  ctx.globalAlpha = opacity * .35;
  ctx.beginPath();
  for (const [i, length] of lengths.entries()) {
    const row = layout.rows?.[i], lineHeight = row?.height ?? layout.lineHeight;
    const height = Math.min(lineHeight * .75, Math.max((row?.size ?? layout.size) * .55, .85 / zoom));
    const w = Math.min(length, width);
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    if (w > 0) ctx.roundRect(left, y + (lineHeight - height) / 2, w, height, height / 2);
    y += lineHeight;
  }
  ctx.fill();
  ctx.restore();
}
