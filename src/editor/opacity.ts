import { mindStrokeOpacityPatch } from '../model/mind';
import { standaloneArrow } from '../labs/taperedArrow';
import type { Item } from '../model/types';
import { fillable, HAS_FONT, strokable } from '../model/types';

export type Paint = 'fill' | 'stroke' | 'down' | 'text';
type Key = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'preventDefault'>;

const opacitySteps = new Map([['4', .2], ['5', .35], ['6', .5], ['7', .65], ['8', .8], ['9', .9], ['0', 1]]);

export function opacityKey(e: Key, apply: (value: number) => void) {
  const value = opacitySteps.get(e.key);
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || value === undefined) return false;
  e.preventDefault();
  apply(value);
  return true;
}

// Keep explicit 100% where deleting the field would restore a translucent default.
export function opacityPatch(it: Item, target: Exclude<Paint, 'down'> | 'mark' | 'icon', value: number, get?: (id: string) => Item | undefined): Partial<Item> | undefined {
  const alpha = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
  const v = alpha === 1 ? undefined : alpha;
  const text = HAS_FONT.includes(it.type) || it.type === 'task';
  if (target === 'text' && text) return { to: v };
  if (target === 'mark' && text) return { mo: alpha };
  if (target === 'icon' && ['icon', 'formula', 'ink', 'image', 'emoji'].includes(it.type)) return { fo: it.hl ? alpha : v };
  if (target === 'fill' && (fillable(it) || standaloneArrow(it))) return { fo: it.type === 'mind' || it.type === 'frame' ? alpha : v };
  if (target === 'stroke' && standaloneArrow(it))
    return { so: alpha, ...(it.sc === 'none' && alpha > 0 && { sc: undefined }) };
  if (target === 'stroke' && it.type === 'mind' && get)
    return mindStrokeOpacityPatch(it, get, alpha);
  if (target === 'stroke' && it.type === 'frame' && strokable(it))
    return { so: alpha, ...((it.sc ?? it.color) === 'none' && alpha > 0 && { sc: 'gray' }) };
  if (target === 'stroke' && (strokable(it) || it.type === 'mind'))
    return { so: v, ...(it.sc === 'none' && alpha > 0 && { sc: undefined }) };
}
