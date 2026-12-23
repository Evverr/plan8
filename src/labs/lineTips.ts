import { anchorAt, angleOf, linkBox, linkEndScale, type Point } from '../canvas/geometry';
import type { Item, Link, Side } from '../model/types';

export type TipStyle = Pick<Link, 'startTip' | 'endTip' | 'tipScale'>;
export type LineEnds = TipStyle & Pick<Link, 'heads'>;
export type TipSide = 'start' | 'end';
export const tipTypes = [
  [undefined, 'tip-arrow', 'Открытая стрелка'],
  ['dot', 'tip-dot', 'Шарик'],
  ['ring', 'tip-ring', 'Полый шарик'],
  ['bar', 'tip-bar', 'Поперечная черта'],
  ['triangle', 'tip-triangle', 'Треугольная стрелка'],
] as const;

export const tipPercent = (value?: number) => Math.max(50, Math.min(200, value ?? 100));

export function linkHeads(l: Link | LineEnds) {
  return { start: l.heads === 'start' || l.heads === 'both', end: l.heads !== 'start' && l.heads !== 'none',
    startTip: l.startTip, endTip: l.endTip, tipScale: l.tipScale };
}

export function hasTip(l: Link | LineEnds, tip: Link['endTip'], side: TipSide): boolean {
  return linkHeads(l)[side] && (side === 'start' ? l.startTip : l.endTip) === tip;
}

/** Toggle one end. A group shares the same decision, but each line keeps its other end. */
export function chooseTip(l: Link | LineEnds, tip: Link['endTip'], side: TipSide, enabled = !hasTip(l, tip, side)) {
  const { start, end } = linkHeads(l);
  const showStart = side === 'start' ? enabled : start;
  const showEnd = side === 'end' ? enabled : end;
  const heads: Link['heads'] = showStart ? (showEnd ? 'both' : 'start') : showEnd ? undefined : 'none';
  return side === 'start' ? { startTip: tip, heads } : { endTip: tip, heads };
}

/** An unset connector head means an end arrow. For ink it means no heads. */
export function inkLineEnds(it: Item): LineEnds {
  return { heads: it.inkHeads === 'end' ? undefined : it.inkHeads ?? 'none',
    startTip: it.startTip, endTip: it.endTip, tipScale: it.tipScale };
}

export function inkEndPatch(patch: LineEnds): Partial<Item> {
  const { heads, ...tips } = patch;
  return 'heads' in patch ? { ...tips, inkHeads: heads === 'none' ? undefined : heads ?? 'end' } : tips;
}

/** On reconnection a single head follows the pointer. With two, keep each on its own end. */
export function relinkTips(l: Link, reverse: boolean): Partial<Pick<Link, 'heads' | 'startTip' | 'endTip'>> {
  if (l.heads === 'start') return { heads: undefined, startTip: l.endTip, endTip: l.startTip };
  if (reverse && l.heads && l.startTip !== l.endTip) return { startTip: l.endTip, endTip: l.startTip };
  return {};
}

/** Bars are drawn vertically at angle zero. Use the original attachment, before
 * the visual gap is applied, and keep the shaft direction for a loose end. */
export function barAngle(item: Item | undefined, at: Point, side?: Side): number | undefined {
  if (!item || item.pt) return undefined;
  const edge = side ?? anchorAt(linkBox(item), at, 0).side;
  return angleOf(item) + (edge === 'top' || edge === 'bottom' ? Math.PI / 2 : 0);
}

/** The local origin is the outside edge of the round cap. Changing the size
 * moves the back of the marker, keeping the distance to the object fixed. */
export function paintTip(ctx: CanvasRenderingContext2D, kind: NonNullable<Link['endTip']>, scale: number,
  tip: Point, angle: number, z: number, shaft: () => void) {
  const w = ctx.lineWidth;
  const size = (7 * linkEndScale(z) / z + 1.35 * w) * scale;
  const transform = ctx.getTransform();
  const local = transform.translate(tip.x, tip.y).rotate(angle * 180 / Math.PI).translate(w / 2, 0);
  const shape = new Path2D(), mask = new Path2D();
  mask.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (kind === 'dot' || kind === 'ring') {
    // Keep the centre open even at minimum scale on a heavy stroke.
    const r = kind === 'ring' ? Math.max(size / 2, w + size / 8) : size / 2;
    shape.arc(-r, 0, r, 0, 2 * Math.PI);
    mask.addPath(shape, local);
    if (kind === 'ring') {
      const inside = r - w;
      shape.moveTo(-r + inside, 0);
      shape.arc(-r, 0, inside, 0, 2 * Math.PI);
    }
  } else {
    const length = kind === 'bar' ? w : size * 0.82;
    if (kind === 'bar') {
      const r = length / 2, h = Math.max(size * 0.63 - r, size / 4);
      shape.arc(-r, -h, r, Math.PI, 2 * Math.PI);
      shape.arc(-r, h, r, 0, Math.PI);
    } else {
      // Join three equal circular corners along their common tangents.
      const r = size * 0.105, h = size * 0.53 - r;
      const a = Math.atan2(length - 2 * r, h);
      shape.arc(-r, 0, r, -a, a);
      shape.arc(-length + r, h, r, a, Math.PI);
      shape.arc(-length + r, -h, r, Math.PI, 2 * Math.PI - a);
    }
    shape.closePath();
    // A slanted shaft can run alongside the bar. Clip only their actual overlap.
    if (kind === 'bar') mask.addPath(shape, local);
    else {
      const cut = new Path2D();
      cut.rect(-length, -size, length + w, 2 * size);
      mask.addPath(cut, local);
    }
  }
  // Clip only this shaft. The hollow centre shows the actual board, and
  // translucent markers do not darken where they meet the stroke.
  ctx.save();
  ctx.resetTransform();
  ctx.clip(mask, 'evenodd');
  ctx.setTransform(transform);
  shaft();
  ctx.restore();
  ctx.save();
  ctx.setTransform(local);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fill(shape, 'evenodd');
  ctx.restore();
}
