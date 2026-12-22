import type { PolyShape } from '../model/types';
import { readJSON } from '../storage';
import { offlineApp } from '../offline';

export type Tool = 'select' | 'lasso' | 'hand' | 'sticky' | 'pad' | 'text' | 'rect' | 'ellipse' | 'link' | 'frame' | 'pen' | 'marker' | 'eraser' | 'smart' | 'nib' | 'task' | 'table' | 'mind' | 'timeline' | 'form' | 'poll' | 'embed' | 'mermaid' | 'opinion' | 'todo' | 'kanban' | 'calendar' | 'header' | 'page' | 'comment' | 'code' | PolyShape;
export type PenTool = 'pen' | 'marker';
export const DRAW_TOOLS: Tool[] = ['pen', 'marker', 'eraser', 'nib', 'smart'];
/** Tools that draw a figure by dragging out its box; the polygons are one item type with a `shape`. */
const POLYGONS: PolyShape[] = ['triangle', 'rhombus', 'pentagon', 'star', 'hexagon', 'parallelogram', 'trapezoid', 'arrow', 'cross', 'cloud', 'cylinder'];
export const SHAPE_TOOLS: Tool[] = ['rect', 'ellipse', ...POLYGONS];
export const isPoly = (t: Tool): t is PolyShape => POLYGONS.includes(t as PolyShape);

/** What a new mind map's central topic says until it's typed over. */
export const MIND_TOPIC = 'Центральная тема';

/** A pen's colour (a key of INK_COLORS or '#rrggbb') and line width in screen pixels at the zoom it's drawn at. */
export interface InkStyle { color: string; explicitColor?: boolean; size: number; op?: number; smoothing?: number }
/** Each pen has three presets, as in Miro; `active` is the one it draws with. */
export interface PenSet { presets: InkStyle[]; active: number }
export type Pens = Record<PenTool, PenSet> & { scaleWithZoom?: boolean };

export const INK_SIZES: Record<PenTool, number[]> = { pen: [2, 4, 8, 14], marker: [12, 20, 32, 48] };
/** How thin and how thick each pen's line can be set. */
export const INK_RANGE: Record<PenTool, [number, number]> = { pen: [1, 24], marker: [6, 64] };
export const DEFAULT_PENS: Pens = {
  pen: { presets: [{ color: 'ink', size: 2 }, { color: 'red', size: 4 }, { color: 'blue', size: 8 }], active: 0 },
  marker: { presets: [{ color: 'yellow', size: 20 }, { color: 'green', size: 20 }, { color: 'pink', size: 20 }], active: 0 },
};
export const penColor = (style: InkStyle, index: number) =>
  index === 0 && style.color === 'ink' && !style.explicitColor ? 'pen-auto' : style.color;
export const PENS_KEY = 'planx-pens';

/** The pens as this browser keeps them, or as by default. */
export function readPens(): Pens {
  const saved = readJSON<Pens>(PENS_KEY);
  const pens = saved?.pen?.presets?.length && saved.marker?.presets?.length ? saved : DEFAULT_PENS;
  if (!offlineApp) return pens;
  // Older installations may have saved pen colours and widths without touching smoothing.
  const presets = pens.pen.presets.map(p => ({ ...p, smoothing: p.smoothing ?? 0 }));
  return { ...pens, pen: { ...pens.pen, presets } };
}
