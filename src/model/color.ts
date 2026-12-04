import type { Item } from './types';
import { FILLS } from './types';
import { mindColorsVisible, mindRoot, savedMindFill } from './mind';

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

/** Below this relative luminance, automatic text switches to white. */
export const WHITE_TEXT_LUMINANCE_THRESHOLD = 0.55;

/** Whether text on this colour is white: on all but light ones (mid tones too, where white reads
 *  as well as dark does). */
export const isDark = (color: string): boolean => luminance(color) < WHITE_TEXT_LUMINANCE_THRESHOLD;

/** The colour an item's text sits on: its fill, when it has one solid enough to matter. */
export function fillUnder(it: Item, get?: (id: string) => Item | undefined): string | null {
  if ((it.fo ?? 1) < 0.5) return null;
  if (it.type === 'mind' && !mindColorsVisible(get ? mindRoot(it, get) : it)) return null;
  const c = it.type === 'mind' ? savedMindFill(it) : ['sticky', 'rect', 'ellipse', 'polygon', 'task'].includes(it.type) ? it.color : null;
  if (!c || c === 'none') return null;
  return c.startsWith('#') ? c : FILLS[c] ?? null;
}

/** The text colour an item takes by itself, with none given it: white on a dark fill, else its usual (null). */
export function autoInk(it: Item, get?: (id: string) => Item | undefined): string | null {
  if (it.tc) return null;
  const bg = fillUnder(it, get);
  return bg && isDark(bg) ? '#FFFFFF' : null;
}
