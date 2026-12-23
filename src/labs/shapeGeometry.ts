import type { Item } from '../model/types';

export type GeometryKey = 'shapeAngle' | 'rayDepth' | 'waveHeight';
const deg = Math.PI / 180;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// The angle is measured from the straight edge being cut. The available
// width or height limits the cut so opposite edges never cross after a resize.
function bevel({ shape, w, h, parallelogramSlope }: Item) {
  switch (shape) {
    case 'parallelogram': return { run:h, initial:Number.isFinite(parallelogramSlope) ? h * parallelogramSlope! : w / 4, limit:w * .45, signed:true };
    case 'trapezoid': return { run:h, initial:w * .22, limit:w * .45, signed:true };
    case 'flowManual':
    case 'flowLeanLeft': return { run:h, initial:-w * .2, limit:w * .45, signed:true };
    case 'longHexagon': return { run:h / 2, initial:Math.min(w / 4, h * 2 / 7), limit:w * .45 };
    case 'flowFlag': return { run:h / 2, initial:w * .15, limit:w * .45 };
    case 'flowDisplay': return { run:h / 2, initial:w * .14, limit:w * .45 };
    case 'flowInput': return { run:w, initial:h * .24, limit:h * .75, signed:true };
    case 'flowLoop': return { run:w / 2, initial:h * .3, limit:h * .75 };
    case 'flowCard': return { run:w * .13, initial:h * .28, limit:h * .75 };
  }
}

export function bevelSize(it: Item, b = bevel(it)): number {
  if (!b) return 0;
  const size = Number.isFinite(it.shapeAngle)
    ? b.run * Math.tan(clamp(it.shapeAngle!, -89, 89) * deg) : b.initial;
  return clamp(size, b.signed ? -b.limit : 0, b.limit);
}

// Start at each symbol's original text inset. Otherwise changing the angle by
// even a single degree can suddenly double the padding and rewrap the label.
export function slopedTextInset(it: Item, inset: number) {
  const b = bevel(it)!;
  const shift = Math.abs(bevelSize(it, b));
  if (it.shape === 'parallelogram' && it.parallelogramSlope != null) return shift + it.w * .03;
  return Math.max(it.w * .03, inset + shift - Math.abs(b.initial));
}

export function geometryKey(it: Item): GeometryKey | undefined {
  if (it.type !== 'polygon') return;
  if (it.shape === 'star') return 'rayDepth';
  if (it.shape === 'flowDocument') return 'waveHeight';
  if (bevel(it)) return 'shapeAngle';
}

// Measure the notch from the edge between adjacent tips toward the centre.
// This keeps even a three-ray star concave throughout the adjustment range.
export const rayRadius = (count: number, depth?: number) => Number.isFinite(depth)
  ? Math.cos(Math.PI / count) * (1 - clamp(depth!, 1, 95) / 100)
  : count === 3 ? .38 : .5;

export const waveHeight = (it: Item) => Number.isFinite(it.waveHeight) ? clamp(it.waveHeight!, 0, 50) : 26;

export function geometryControl(it: Item) {
  const key = geometryKey(it);
  if (!key) return;
  if (key === 'waveHeight') return { key, label:'Высота волны', unit:'%', min:0, max:50, value:waveHeight(it) };
  if (key === 'rayDepth') {
    const n = it.corners ?? 5;
    const value = Math.round(100 * (1 - rayRadius(n, it.rayDepth) / Math.cos(Math.PI / n)));
    return { key, label:'Глубина лучей', unit:'%', min:1, max:95, value };
  }
  const b = bevel(it)!;
  const max = Math.min(89, Math.round(Math.atan2(b.limit, b.run) / deg));
  const value = clamp(Math.round(Math.atan2(bevelSize(it, b), b.run) / deg), -max, max);
  return { key, label:'Угол наклона', unit:'°', min:b.signed ? -max : 0, max, value };
}
