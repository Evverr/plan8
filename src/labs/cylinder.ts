import type { Item } from '../model/types';

// The top ellipse occupies one fifth of the height. The bottom follows its front half.
const depth = 0.1;
type Box = Pick<Item, 'x' | 'y' | 'w' | 'h'>;

export function traceCylinder(ctx: CanvasPath, { x, y, w, h }: Box) {
  const rx = w / 2, ry = h * depth;
  ctx.moveTo(x, y + ry);
  ctx.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, 2 * Math.PI);
  ctx.lineTo(x + w, y + h - ry);
  ctx.ellipse(x + rx, y + h - ry, rx, ry, 0, 0, Math.PI);
  ctx.closePath();
}

// Append only after filling, so the lid never cuts a hole or doubles the fill opacity.
export function traceCylinderRim(ctx: CanvasPath, { x, y, w, h }: Box) {
  const ry = h * depth;
  ctx.moveTo(x + w, y + ry);
  ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, 0, Math.PI);
}

// Picking and connectors use the outside only, including the four cardinal points.
const top = Array.from({ length: 33 }, (_, i) => {
  const angle = Math.PI * i / 32;
  return { x: (1 - Math.cos(angle)) / 2, y: depth * (1 - Math.sin(angle)) };
});
export const cylinderOutline = [...top, ...top.map(({ x, y }) => ({ x: 1 - x, y: 1 - y }))];
