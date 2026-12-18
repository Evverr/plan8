import { boxOf, fromLocal, pointInPolygon, pointInRect, polyPoints, rectsIntersect, toLocal } from '../canvas/geometry';
import type { Theme } from '../canvas/renderer';
import { luminance, objectFill } from '../model/color';
import { frameAppearance } from '../model/frame';
import { fillOpacity } from '../model/mind';
import { isOrdinaryFrame, isShape, MARK_COLORS, STRONG_COLORS, type Item } from '../model/types';
import { labOn } from './labs';

type Get = (id: string) => Item | undefined;
type Colors = Pick<Theme, 'dark' | 'bg' | 'ink' | 'tones' | 'surface' | 'pick' | 'previewFill'>;

// Use the canvas being drawn, including exports, independently of panel colours.
export const textContrastOn = (dark: boolean) => dark && labOn('textContrast');

export const textPalette = {
  ink: 'linear-gradient(135deg, #212121 50%, #fff 50%)',
  graphite: STRONG_COLORS.graphite, '#FFFFFF': '#FFFFFF', ...STRONG_COLORS,
};

// Cards and labels belonging to other tools have their own contrast rules.
export function standaloneText(it: Item, get: Get) {
  return it.type === 'text' && !it.hd && !it.lineLabel && !it.inDoc && !it.code &&
    !(it.host && get(it.host)?.objectLayout?.frame.cardTemplate);
}

function surface(it: Item, theme: Colors, get: Get) {
  if (it.type === 'text' || it.color === 'none' || it.fo === 0 || it.fold) return null;
  const trial = theme.previewFill?.(it, get);
  if (trial) return trial;
  if (isOrdinaryFrame(it)) return frameAppearance(it, theme.dark).fill;
  if (!isShape(it) && it.type !== 'sticky') return null;
  return objectFill(it, theme);
}

function rgb(color: string) {
  return color.startsWith('#') ? [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
    : (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
}

// A board change creates a new ordered list. Pan and zoom reuse it.
function indexScene(items: Item[], theme: Colors, get: Get) {
  const order = new Map<string, number>();
  const layers = [];
  for (const [i, it] of items.entries()) {
    order.set(it.id, i);
    if (it.hid || (it.host && get(it.host)?.hid)) continue;
    const color = surface(it, theme, get);
    if (color) layers.push({ it, i, box: boxOf(it), color: rgb(color), alpha: fillOpacity(it) });
  }
  return { dark: theme.dark, bg: theme.bg, ink: theme.ink, previewFill: theme.previewFill, order, layers, cache: new WeakMap<Item, string>() };
}
const scenes = new WeakMap<Item[], ReturnType<typeof indexScene>>();

// Sample the text box, not the component bounds. Only layers already painted
// count, so differently styled copies of a component resolve independently.
export function contrastInk(text: Item, items: Item[], theme: Colors, get: Get): string {
  if (!theme.dark) return theme.ink;
  let scene = scenes.get(items);
  if (!scene || scene.dark !== theme.dark || scene.bg !== theme.bg || scene.ink !== theme.ink || scene.previewFill !== theme.previewFill) {
    scene = indexScene(items, theme, get);
    scenes.set(items, scene);
  }
  const cached = scene.cache.get(text);
  if (cached) return cached;
  const index = scene.order.get(text.id);
  if (index === undefined) return theme.ink;
  const box = boxOf(text);
  const mark = text.mk && (text.mk.startsWith('#') ? text.mk : MARK_COLORS[text.mk]);
  const below = scene.layers.filter(l => l.i < index && rectsIntersect(l.box, box));
  let ink = theme.ink;
  if (below.length || mark) {
    const base = rgb(theme.bg);
    const points = Array.from({ length: 15 }, (_, i) => ({
      p: fromLocal(text, { x: text.x + (i % 5 + 0.5) * text.w / 5, y: text.y + (Math.floor(i / 5) + 0.5) * text.h / 3 }),
      color: base.slice(),
    }));
    function blend(dest: number[], src: number[], alpha: number) {
      for (let i = 0; i < 3; i++) dest[i] += (src[i] - dest[i]) * alpha;
    }
    for (const { it, color, alpha } of below) {
      const polygon = it.type === 'polygon' ? polyPoints(it) : null;
      for (const sample of points) {
        const p = toLocal(it, sample.p);
        if (!pointInRect(p, it)) continue;
        if (polygon && !pointInPolygon(p, polygon)) continue;
        if (it.type === 'ellipse' && Math.hypot(2 * (p.x - it.x) / it.w - 1, 2 * (p.y - it.y) / it.h - 1) > 1) continue;
        blend(sample.color, color, alpha);
      }
    }
    const highlight = mark && rgb(mark);
    let light = 0;
    for (const { color } of points) {
      if (highlight) blend(color, highlight, text.mo ?? 0.45);
      // Crossover of the contrast ratios for #212121 and white.
      if (luminance('rgb(' + color.join(',') + ')') > 0.212) light++;
    }
    ink = light > points.length / 2 ? STRONG_COLORS.graphite : '#FFFFFF';
  }
  scene.cache.set(text, ink);
  return ink;
}
