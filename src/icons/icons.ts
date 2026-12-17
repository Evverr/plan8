import data from './icons.json';

export interface IconPath { d: string; fill: string; opacity?: number; evenodd?: boolean }
/** `aliases` are the smaller sizes of the same icon, dropped from the set; boards that use them get this one.
 *  `solid` marks the filled version of an outline icon (shown under the outline ones). */
export interface IconDef { id: string; en: string; ru: string; paths: IconPath[]; aliases?: string[]; solid?: boolean }

/** The icon set, generated from assets/icons by `npm run icons`. */
export const ICONS = data as IconDef[];
export const isSolid = (id: string): boolean => !!ICON_BY_ID.get(id)?.solid;
export const ICON_BY_ID = new Map(ICONS.flatMap((i) => [i.id, ...(i.aliases ?? [])].map((id) => [id, i] as const)));

/** Display name for the icon picker and the replacement menu. */
export function iconLabel(id: string, locale: 'ru' | 'en'): string {
  return ICON_BY_ID.get(id)?.[locale] ?? id;
}

/** Icons are drawn on a 24×24 grid. */
const GRID = 24;
const pathCache = new Map<string, Path2D>();

/** Draws an icon scaled into the given square. "current" fills take `color`. */
export function drawIcon(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, size: number, color: string,
  art?: Pick<IconDef, 'id' | 'paths'>): void {
  // Replacing a custom icon in the picker must immediately use the new glyph.
  const icon = art?.id === id ? art : ICON_BY_ID.get(id);
  if (!icon || !Array.isArray(icon.paths)) return;
  ctx.save();
  // (As seen through as it's drawn: each part's own opacity on top of that.)
  const seen = ctx.globalAlpha;
  ctx.translate(x, y);
  ctx.scale(size / GRID, size / GRID);
  for (const p of icon.paths) {
    if (art === icon && typeof p?.d !== 'string') continue;
    let path = pathCache.get(p.d);
    if (!path) { path = new Path2D(p.d); pathCache.set(p.d, path); }
    ctx.globalAlpha = seen * (p.opacity ?? 1);
    ctx.fillStyle = p.fill === 'current' ? color : p.fill;
    ctx.fill(path, p.evenodd ? 'evenodd' : 'nonzero');
  }
  ctx.restore();
}

export function searchIcons(query: string): IconDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return ICONS;
  return ICONS.filter((i) => i.ru.toLowerCase().includes(q) || i.en.toLowerCase().includes(q) || i.id.includes(q));
}
