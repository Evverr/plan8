import { cornerCount, fillable, HAS_FONT, isOrdinaryFrame, isShape, strokable, type Item } from '../model/types';
import { mindRoot } from '../model/mind';
import { labOn } from './labs';
import { supportsShadow } from './shapeShadow';
import { standaloneArrow } from './taperedArrow';
import { geometryKey, type GeometryKey } from './shapeGeometry';

export type Param = GeometryKey | 'fill' | 'iconFill' | 'stroke' | 'strokeWidth' | 'color' | 'ink' | 'opacity'
  | 'text' | 'padding' | 'author' | 'corners' | 'rays' | 'rounding' | 'shadow' | 'frame' | 'format'
  | 'mind' | 'timeline' | 'tableSize' | 'chartKind' | 'opinion' | 'calendar' | 'cardEmoji';

export function parameters(it: Item, get: (id: string) => Item | undefined, cardEmoji = false): Set<Param> {
  if (it.opinion) return new Set(['opinion']);
  if (it.calendar) return new Set(['calendar']);
  if (it.type === 'chart') return new Set<Param>(it.chart && labOn('tableChart') ? ['chartKind'] : []);
  if (it.type === 'table' && labOn('tableSize')) return new Set(['tableSize']);
  if (it.webObject) return new Set<Param>(labOn('shapeShadow') ? ['rounding', 'shadow'] : ['rounding']);
  if (it.tl) return new Set(['timeline']);
  if (it.type === 'page') return new Set(['format']);
  const keys = new Set<Param>();
  const frame = isOrdinaryFrame(it);
  const image = it.type === 'image' && !it.doodle;
  const shape = isShape(it) && !it.pt;
  const fill = fillable(it) && (it.type !== 'mind' || !mindRoot(it, get).mnb);
  const text = HAS_FONT.includes(it.type) && it.type !== 'table' && !!it.text?.trim();
  const color = it.type === 'icon' || it.type === 'formula' || it.type === 'ink';
  if (fill) keys.add(it.hd ? 'iconFill' : 'fill');
  if (image || standaloneArrow(it) || (strokable(it) && !it.hd)) keys.add('stroke');
  if (image || (shape && labOn('shapeStrokeWidth'))) keys.add('strokeWidth');
  if (color) keys.add('color');
  if (it.type === 'ink' && it.sharp) keys.add('ink');
  if (!fill && !color && !text) keys.add('opacity');
  if (text) keys.add('text');
  if (shape && labOn('shapePadding')) keys.add('padding');
  if (it.type === 'sticky' && !it.pad) keys.add('author');
  if (it.type === 'polygon' && cornerCount(it) !== undefined) keys.add(it.shape === 'star' ? 'rays' : 'corners');
  const geometry = geometryKey(it);
  if (geometry && labOn('shapeGeometry')) keys.add(geometry);
  if (frame || it.type === 'rect' || (it.type === 'polygon' && it.shape !== 'cloud' && it.shape !== 'cylinder' && it.shape !== 'flowActor')) keys.add('rounding');
  if (labOn('shapeShadow') && supportsShadow(it)) keys.add('shadow');
  if (frame) { keys.add('frame'); keys.add('format'); }
  if (it.type === 'mind' && !it.parent) keys.add('mind');
  if (cardEmoji) keys.add('cardEmoji');
  return keys;
}

export interface ParamGroup { targets: Item[]; keys: Set<Param> }

/** Compare selected objects, not their children. A card contributes its face to fill
 * and its text to font controls. Match repeated parts in their original order. */
export function sharedGroups(objects: ParamGroup[][]): ParamGroup[] {
  if (!objects.length) return [];
  const parts = objects.map(groups => {
    const byKey = new Map<Param, Item[]>();
    for (const { targets, keys } of groups) for (const key of keys) {
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(...targets);
    }
    return byKey;
  });
  const result = new Map<string, ParamGroup>();
  for (const [key, candidates] of parts[0]) {
    candidates.forEach((_, index) => {
      const targets = parts.map(map => map.get(key)?.[index]);
      if (!targets.every((it): it is Item => !!it)) return;
      const id = JSON.stringify(targets.map(it => it.id));
      if (!result.has(id)) result.set(id, { targets, keys: new Set() });
      result.get(id)!.keys.add(key);
    });
  }
  return [...result.values()];
}

export function sharedValue<I, T>(items: I[], read: (it: I) => T): T | undefined {
  const first = read(items[0]);
  return items.every(it => read(it) === first) ? first : undefined;
}
