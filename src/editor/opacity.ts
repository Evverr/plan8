import { mindOutlinesEnabled, mindRoot, mindStrokeOpacityPatch } from '../model/mind';
import type { Item } from '../model/types';
import { fillable, HAS_FONT, strokable } from '../model/types';

export type Paint = 'fill' | 'stroke' | 'down' | 'text';
type Key = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'preventDefault'>;

export function opacityKey(e: Key, apply: (value: number) => void) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !/^[04-9]$/.test(e.key)) return false;
  e.preventDefault();
  apply(e.key === '4' ? .1 : e.key === '0' ? 1 : Number(e.key) / 10);
  return true;
}

// Keep explicit 100% where deleting the field would restore a translucent default.
export function opacityPatch(it: Item, target: Exclude<Paint, 'down'> | 'mark' | 'icon', value: number, get?: (id: string) => Item | undefined): Partial<Item> | undefined {
  const alpha = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
  const v = alpha === 1 ? undefined : alpha;
  const text = HAS_FONT.includes(it.type) || it.type === 'task';
  if (target === 'text' && text) return { to: v };
  if (target === 'mark' && text) return { mo: alpha };
  if (target === 'icon' && ['icon', 'ink', 'image', 'emoji'].includes(it.type)) return { fo: it.hl ? alpha : v };
  if (target === 'fill' && fillable(it)) return { fo: it.type === 'mind' || it.type === 'frame' ? alpha : v };
  if (target === 'stroke' && it.type === 'mind' && get)
    return mindOutlinesEnabled(mindRoot(it, get)) ? mindStrokeOpacityPatch(it, get, alpha) : undefined;
  if (target === 'stroke' && (strokable(it) || it.type === 'mind'))
    return { so: it.type === 'frame' ? alpha : v, ...(it.sc === 'none' && alpha > 0 && { sc: undefined }) };
}
