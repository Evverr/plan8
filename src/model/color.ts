import type { Item } from './types';
import { FILLS } from './types';
import { darkSwatch, textContrast, type BoardTones } from './boardColors';
import { displayedMindFill, mindColorsVisible, mindRoot } from './mind';

const shadeCache = new Map<string, string>();

/** Painting and contrast sampling must agree, including for theme-aware toolbar examples. */
export function objectFill(it: Item, theme: { surface: string; ink: string; pick: string; tones: BoardTones }) {
  if (it.color === 'panel-surface') return theme.surface;
  if (it.color === 'panel-divider') return theme.ink;
  if (it.color === 'panel-selection') return theme.pick;
  if (it.color === 'panel-selected') return '#fff';
  const fallback = it.type === 'sticky' ? FILLS.yellow : FILLS.blue;
  return shade(it.color?.startsWith('#') ? it.color : FILLS[it.color ?? ''] ?? fallback, theme.tones.objects);
}

/** A '#rrggbb' or 'rgb(r,g,b)' colour with each channel multiplied by k: a darker colour, not a transparent one. */
export function shade(color: string, k: number): string {
  if (k === 1) return color;
  const key = `${color}|${k}`;
  let out = shadeCache.get(key);
  if (!out) {
    const ch = color.startsWith('#')
      ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
      : (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
    out = `rgb(${ch.map((c) => Math.round(c * k)).join(',')})`;
    shadeCache.set(key, out);
  }
  return out;
}

/** How light a '#rrggbb', 'rgb()' or 'rgba()' colour looks, 0 (black) to 1 (white). */
export function luminance(color: string): number {
  const channels = color.startsWith('#')
    ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
    : (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const [r, g, b] = channels.map((channel) => {
    const v = channel / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** Whether text on this colour is white: on all but light ones (mid tones too, where white reads
 *  as well as dark does). */
export const isDark = (color: string, dark = false): boolean => luminance(color) < (dark ? textContrast.object : textContrast.lightObject);

/** The colour an item's text sits on: its fill, when it has one solid enough to matter. */
export function fillUnder(it: Item, get?: (id: string) => Item | undefined): string | null {
  if ((it.fo ?? 1) < 0.5) return null;
  const c = it.type === 'mind' ? displayedMindFill(it, get ?? (() => undefined)) : ['sticky', 'rect', 'ellipse', 'polygon', 'task'].includes(it.type) ? it.color : null;
  if (!c || c === 'none') return null;
  return c.startsWith('#') ? c : FILLS[c] ?? null;
}

/** The text colour an item takes by itself, with none given it: white on a dark fill, else its usual (null). */
export function autoInk(it: Item, get?: (id: string) => Item | undefined, darkInk = '#333333', dark = false): string | null {
  if (it.tc) return null;
  // Card text and its background are separate items. Match ordinary shape contrast,
  // falling back to the canvas theme when the background is transparent.
  if (it.type === 'text' && it.host && get) {
    const card = get(it.host);
    if (card?.objectLayout?.frame.cardTemplate) {
      const shape = card.members?.map(get).find(part => part?.type === 'rect');
      const fill = shape && fillUnder(shape, get);
      return fill ? (isDark(fill, dark) ? '#FFFFFF' : darkInk) : null;
    }
  }
  const bg = fillUnder(it, get);
  if (!bg) return null;
  const painted = dark && it.type === 'mind' ? darkSwatch('mindFill', bg) : undefined;
  if (isDark(painted ?? bg, dark)) return '#FFFFFF';
  if (it.type === 'mind' && bg.toLowerCase() !== '#ffffff' && !mindColorsVisible(get ? mindRoot(it, get) : it)) return darkInk;
  return null;
}
