import type { Scene } from '../canvas/renderer';
import { withList } from '../canvas/text';
import type { Item } from '../model/types';

/** Offsets refer to the decorated text, before the renderer wraps it to the available width. */
export function slideParagraphs(it: Item) {
  if (!it.text?.includes('\n') || !['text', 'sticky', 'rect', 'ellipse', 'polygon'].includes(it.type)
    || it.pad || it.todo || it.form || it.code != null || it.webObject || it.poll || it.opinion || it.objectLayout) return [];
  let offset = 0;
  const ranges = withList(it.text, it.ls).split('\n').flatMap(line => {
    const start = offset;
    offset += line.length + 1;
    return line.trim() ? [{ start, end: offset - 1 }] : [];
  });
  return ranges.length > 1 ? ranges.map((r, i) => ({ ...r, textOnly: i > 0 })) : [];
}

export function slideDuration(deck: Item) {
  return deck.slideSpeed === 'fast' ? 280 : deck.slideSpeed === 'slow' ? 900 : 520;
}

/** Read top to bottom, but retain the original stacking order when layers overlap. */
export function slideLayers(scene: Pick<Scene, 'items' | 'links'>, deck: Item) {
  if (deck.slidePlayback !== 'click' && deck.slidePlayback !== 'auto') return [{ layer: undefined, z: 0 }];
  return slideParts(scene, true);
}

export function slideParts(scene: Pick<Scene, 'items' | 'links'>, split: boolean) {
  const parts: { layer: Scene['slideLayer']; z: number }[] = [];
  const order = scene.items.map((it, z) => ({ it, z })).sort((a, b) => a.it.y - b.it.y || a.it.x - b.it.x);
  for (const { it, z } of order) {
    if (it.type === 'text' && !it.text?.trim()) continue;
    if (it.type === 'frame' && it.host && it.nestedFrame) continue;
    const paragraphs = split ? slideParagraphs(it) : [];
    if (paragraphs.length) for (const paragraph of paragraphs) parts.push({ layer: { id: it.id, paragraph }, z });
    else parts.push({ layer: { id: it.id }, z });
  }
  // Connectors appear with the last object, without an extra click.
  if (scene.links.length || scene.items.some(it => it.type === 'mind')) parts.push({ layer: {}, z: order.length });
  return parts;
}
