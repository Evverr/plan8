import { boxOf, type Rect } from '../canvas/geometry';
import { isOrdinaryFrame, isShape, STRONG_COLORS, type Item } from '../model/types';
import { labOn } from './labs';

export const SHADOW_LIMIT = 100;

export function shadowSettings(it: Item) {
  return {
    shadowBlur: it.shadowBlur ?? 12,
    shadowX: it.shadowX ?? 0,
    shadowY: it.shadowY ?? 4,
    shadowColor: it.shadowColor ?? 'graphite',
    shadowOpacity: it.shadowOpacity ?? 0.25,
  };
}

export const supportsShadow = (it: Item) => !!it.webObject || isShape(it) || isOrdinaryFrame(it) || (it.type === 'image' && !it.doodle);

function visibleShadow(it: Item) {
  return it.shadow && it.shadowOpacity !== 0 && supportsShadow(it) && labOn('shapeShadow');
}

/** Canvas shadow offsets and blur use device pixels, independent of the path transform. */
export function paintShadow(ctx: CanvasRenderingContext2D, it: Item, scale: number, paint: 'fill' | 'stroke' | (() => void),
  clipOutside?: (ctx: CanvasRenderingContext2D, it: Item) => void) {
  const draw = typeof paint === 'function' ? paint : () => ctx[paint]();
  if (!visibleShadow(it)) { draw(); return; }
  const { shadowColor, shadowBlur, shadowX, shadowY, shadowOpacity } = shadowSettings(it);
  const color = shadowColor.startsWith('#') ? shadowColor : STRONG_COLORS[shadowColor] ?? STRONG_COLORS.graphite;
  // Safari drops the source opacity if it was already set when saving the shadow layer.
  // Save at full alpha, then apply the item's opacity inside the layer.
  const opacity = ctx.globalAlpha;
  const outerOnly = opacity < 1 && clipOutside;
  ctx.globalAlpha = 1;
  ctx.save();
  // In the clipped pass only the shadow outside the silhouette can reach the board.
  if (outerOnly) outerOnly(ctx, it);
  ctx.shadowColor = color + Math.round(shadowOpacity * 255).toString(16).padStart(2, '0');
  ctx.shadowBlur = shadowBlur * scale;
  ctx.shadowOffsetX = shadowX * scale;
  ctx.shadowOffsetY = shadowY * scale;
  ctx.globalAlpha = opacity;
  draw();
  ctx.restore();
  ctx.globalAlpha = opacity;
  if (outerOnly) draw();
}

/** Include the soft edge in painting and export, keeping selection and hit testing on the shape. */
export function paintedBox(it: Item, box: Rect = boxOf(it)): Rect {
  if (!visibleShadow(it)) return box;
  const { shadowBlur, shadowX, shadowY } = shadowSettings(it);
  const pad = shadowBlur * 2 + (it.sc === 'none' ? 0 : (it.sw ?? 2) / 2);
  const left = Math.max(0, pad - shadowX), top = Math.max(0, pad - shadowY);
  return {
    x: box.x - left, y: box.y - top,
    w: box.w + left + Math.max(0, pad + shadowX),
    h: box.h + top + Math.max(0, pad + shadowY),
  };
}
