import type { Item, Link } from './types';

/** The converter creates the paper first, then the layout, column groups and captions. */
export function markSequence(parts: Item[], lanes: Set<string>) {
  const paper = parts[0].id;
  const columns = new Set(parts.filter(it => lanes.has(it.id)).map(it => it.gp?.at(-1)));
  columns.delete(undefined);
  function role(it: Item): NonNullable<Item['sequence']>['role'] {
    if (it.id === paper) return 'paper';
    if (lanes.has(it.id)) return 'lane';
    if (columns.has(it.gp?.at(-1))) {
      if (it.type === 'ellipse') return 'number';
      if (it.type === 'rect' && !it.text && it.w < it.h) return 'activation';
      return 'header';
    }
    if (it.type === 'polygon') return 'tab';
    if (it.shapeLine) return 'rule';
    if (it.type === 'text') return 'label';
    return it.text ? 'note' : 'area';
  }
  for (const it of parts) it.sequence = { paper, role: role(it) };
}

/** First-generation sequences only. Recover metadata in the read snapshot, never write on open.
 * Require the original backing, grouped lifelines and a message caption on their link. */
export function identifyOldSequences(items: Item[], links: Link[]) {
  if (!items.some(it => it.aboveLine && !it.sequence)) return;
  const messages = new Map<string, Link>();
  for (const l of links) if (l.noGaps) for (const a of l.inserts ?? []) messages.set(a.id, l);
  for (let i = 0; i < items.length; i++) {
    const paper = items[i];
    if (paper.sequence || paper.contourLinks || paper.type !== 'rect' || paper.color !== '#ffffff' || paper.sc !== 'none') continue;
    const lanes = new Set<string>();
    let end = i;
    for (let j = i + 1; j < items.length; j++) {
      const it = items[j];
      if (it.sequence || (!it.contourLinks && !it.aboveLine)) break;
      if (it.contourLinks && it.gp?.length && it.type === 'rect' && it.sc === 'none' && it.h > it.w) lanes.add(it.id);
      const link = it.aboveLine && messages.get(it.id);
      if (link && lanes.has(link.from) && lanes.has(link.to)) end = j;
    }
    if (end > i) markSequence(items.slice(i, end + 1), lanes);
    i = end;
  }
}

/** Sequence captions clear the line and, on a self-call, its number badge. */
export function positionLineInsert(it: Item, p: { x: number; y: number }, self: boolean) {
  const offset = it.aboveLine ? it.h / 2 + (it.fs ?? 14) * (self ? 1.1 : .25) : 0;
  const radians = (it.rot ?? 0) * Math.PI / 180;
  it.x = p.x - it.w / 2 + offset * Math.sin(radians);
  it.y = p.y - it.h / 2 - offset * Math.cos(radians);
}

/** A caption follows its line for positioning, and the endpoints' nearest
 * shared subgraph for stacking, dragging, copying and folding. */
export function includeFlowchartLabels(items: ReadonlyMap<string, Item>, links: Iterable<Link>): void {
  const parent = new Map<string, Item>();
  for (const frame of items.values()) {
    if (frame.type !== 'frame' || !frame.contourLinks) continue;
    for (const id of frame.members ?? []) parent.set(id, frame);
  }
  if (!parent.size) return;
  const ancestors = (id: string) => {
    const frames = new Set<Item>();
    for (let f = parent.get(id); f && !frames.has(f); f = parent.get(f.id)) frames.add(f);
    return frames;
  };
  const additions = new Map<Item, string[]>();
  for (const link of links) {
    for (const { id } of link.inserts ?? []) {
      const caption = items.get(id);
      if (parent.has(id) || !caption?.joint || !(caption.lineLabel || caption.labelCenter)) continue;
      const from = ancestors(link.from);
      const frame = [...ancestors(link.to)].find(f => from.has(f));
      if (!frame) continue;
      if (!additions.has(frame)) additions.set(frame, []);
      additions.get(frame)!.push(id);
      parent.set(id, frame);
    }
  }
  // In a board snapshot the original array can still belong to the shared document.
  for (const [frame, ids] of additions) frame.members = [...(frame.members ?? []), ...ids];
}
