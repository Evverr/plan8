import type { Item, Link } from './types';
import { alignOf } from './types';
import { descendants } from './mind';
import { componentBounds, instanceBounds, type Rect } from '../canvas/geometry';

/**
 * Components, as in Figma: a frame made a component (`comp`), and instances of it (frames with `inst`
 * its id) holding a copy of everything in it, kept the same as it whatever is done to it — moved,
 * resized, recoloured, typed in, added to, taken from. A copy's text and colours can be changed in its
 * instance (`ovr` lists what was), and those stay as they are; the rest follows the component.
 *
 * The copies are worked out afresh from the component after any change (see syncOps) and written
 * outside the undo history, so undoing a change to the component puts its instances back too. A copy's
 * id is its instance's and its original's together, the same for everyone working on the board.
 */

/** Keep the emoji and matching insets inside the card, even when the emoji is hidden. */
export function clampCardGrowth(grow: { w: number; h: number }, parts: Item[]) {
  const face = parts.find(i => i.type === 'rect'), emoji = parts.find(i => i.type === 'emoji');
  if (!face || !emoji) return;
  const right = face.x + face.w - emoji.x - emoji.w, top = emoji.y - face.y;
  grow.w = Math.max(grow.w, emoji.w + 2 * right - face.w);
  grow.h = Math.max(grow.h, emoji.h + 2 * top - face.h);
}

/** Fields a copy can have changed in its instance: its text and how it looks, not where it is. */
export const OVERRIDES = new Set(['text', 'cells', 'cellFmt', 'color', 'fc', 'plainMindFill', 'mindBranchInk', 'mindLineHex', 'mindLineOpacity', 'sc', 'fo', 'so', 'vc', 'vo', 'tableSides', 'tc', 'mk', 'fs', 'lh', 'fw', 'ff', 'fi', 'fu', 'fx', 'ta', 'va', 'ls', 'done', 'icon', 'formula', 'emoji', 'doodle', 'rad', 'sw', 'inkDash', 'dashLength', 'dashGap', 'elbowRadius', 'elbowCorners', 'noGaps', 'inkHeads', 'startTip', 'endTip', 'tipScale', 'rs', 'desc', 'st', 'subs', 'due', 'boss', 'doer', 'frameContrast', 'frameExactFill', 'rot', 'localGeometry', 'code', 'cols', 'rows', 'pm', 'ls', 'sharp',
  'chart', 'shadow', 'shadowBlur', 'shadowX', 'shadowY', 'shadowColor', 'shadowOpacity', 'adaptToDark', 'hideStickyAuthor', 'hideFrameTitle',
  'textPaddingX', 'textPaddingY', 'shapeAngle', 'rayDepth', 'waveHeight',
  'ntag', 'nck', 't1', 'tsb', 'tpp', 'tdu', 'tbtn', 'nd', 'people', 'dfs', 'nt', 'tb', 'type', 'shape', 'corners', 'url', 'urlFrozen', 'links', 'to', 'mo', 'hid']);
/** Items sized by their text: a copy with its own text keeps its own size. */
const SIZED_BY_TEXT = new Set(['text', 'mind', 'task']);

export const copyId = (host: string, of: string) => `${host}~${of}`;

/** The red of components and their instances. */
export const COMPONENT_COLOR = '#E5484D';

/** The hollow diamond before a picked instance's title, at the top left of its contents `b`, that
 *  leads to its component: where it takes the pointer, a little round it. */
export const instanceGlyph = (b: { x: number; y: number }) => ({ x: b.x - 6, y: b.y - 29, w: 26, h: 28 });

/** The "+" right of a picked component that makes an instance of it, level with its top (above its blue dot
 *  for links), 10 off its side: its middle and radius, the same size on screen whatever the zoom. */
export const instancePlus = (it: Item, zoom: number) => ({ x: it.x + it.w + 20 / zoom, y: it.y + 10 / zoom, r: 10 / zoom });
/** A component's first instance: the one it turned into, or with that one gone, the oldest left. */
export function firstInstance(comp: Item, items: Item[]): Item | undefined {
  const mine = items.filter((i) => i.inst === comp.id);
  return mine.find((i) => i.id === comp.first) ?? mine.reduce<Item | undefined>((a, b) => (!a || (b.born ?? Infinity) < (a.born ?? Infinity) ? b : a), undefined);
}

/** Rectangles: the board-aligned box around them all. */
export const around = (rs: Item[]) => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

/** What doesn't stretch with an instance («нерезиновое»): it keeps the size it has in the component, only
 *  keeping to its side. Icons, emoji, stickers and game stickers; anything else is rubber (shapes, text
 *  drawn as a box…). */
export const rubber = (it: Item): boolean => !(it.type === 'formula' || it.type === 'icon' || it.type === 'emoji' || it.type === 'sticky' || (it.type === 'image' && !!it.doodle));

/** How big, of what a component holds, something about half its size is (to half): it grows in step. */
const HALF_ISH = 0.4;

/**
 * Where an item of a component goes in an instance stretched by `grow` beyond `box`, what the
 * component holds. One more than half as wide as that stretches across with it, keeping its distance
 * to both sides (text too, wrapping anew); more than half as tall, up and down (but text, tasks, tables
 * and mind maps, sized by what's in them). One about half as wide (or tall) grows in step with it, as
 * far from the side in step too. Otherwise it keeps its size and keeps to a side: text to the one it's
 * aligned to, anything else to the side or middle it's nearest to (by the thirds of the box). Text drawn
 * as a box («Текст рамкой», src/labs) goes as a rectangle does. What isn't rubber (see rubber) keeps its size.
 */
export function stretched(it: Item, box: { x: number; y: number; w: number; h: number }, grow: { w: number; h: number }): Pick<Item, 'x' | 'y' | 'w' | 'h'> {
  if (it.constraints) {
    const { point, size } = it.constraints;
    const axis = (length: number, total: number, change: number, anchor: number) => {
      const next = size === 'fixed' || !change ? length : Math.max(1, Math.round(length * (1 + change / Math.max(1, total))));
      return { move: (change + length - next) * anchor, length: next };
    };
    const x = axis(it.w, box.w, grow.w, (point % 3) / 2);
    const y = axis(it.h, box.h, grow.h, Math.floor(point / 3) / 2);
    return { x: it.x + x.move, y: it.y + y.move, w: x.length, h: y.length };
  }
  // Text stretches across (wrapping anew), not down.
  const text = it.type === 'text' && !it.tb;
  const fixed = it.type === 'task' || it.type === 'table' || it.type === 'mind' || !rubber(it), fixedDown = fixed || text;
  const along = (at: number, size: number, from: number, all: number, more: number) => {
    const c = at + size / 2 - from;
    return at + (c < all / 3 ? 0 : c > (all * 2) / 3 ? more : more / 2);
  };
  // (About half: in step, where it is and how big.)
  const inStep = (at: number, size: number, from: number, all: number, more: number) => {
    const k = (all + more) / all;
    return { at: Math.round(from + (at - from) * k), size: Math.max(10, Math.round(size * k)) };
  };
  const across = (): { x: number; w: number } => {
    if (!fixed && it.w > box.w / 2) return { x: it.x, w: Math.max(10, it.w + grow.w) };
    if (text) {
      const a = alignOf(it);
      return { x: it.x + (a === 'left' ? 0 : a === 'right' ? grow.w : grow.w / 2), w: it.w };
    }
    if (!fixed && it.w >= box.w * HALF_ISH) { const s = inStep(it.x, it.w, box.x, box.w, grow.w); return { x: s.at, w: s.size }; }
    return { x: along(it.x, it.w, box.x, box.w, grow.w), w: it.w };
  };
  const down = (): { y: number; h: number } => {
    if (!fixedDown && it.h > box.h / 2) return { y: it.y, h: Math.max(10, it.h + grow.h) };
    if (!fixedDown && it.h >= box.h * HALF_ISH) { const s = inStep(it.y, it.h, box.y, box.h, grow.h); return { y: s.at, h: s.size }; }
    return { y: along(it.y, it.h, box.y, box.h, grow.h), h: it.h };
  };
  return { ...across(), ...down() };
}

export function nearestConstraintPoint(child: Rect, parent: Rect): number {
  const third = (p: number, len: number) => p < len / 3 ? 0 : p > len * 2 / 3 ? 2 : 1;
  return third(child.x + child.w / 2 - parent.x, parent.w) + 3 * third(child.y + child.h / 2 - parent.y, parent.h);
}

export function nestedRule(item: Item, child: Rect, parent: Rect): Item['constraints'] {
  return item.constraints ?? (item.nestedAuto ? undefined : { size: 'fixed', point: nearestConstraintPoint(child, parent) });
}

// A pinned group transforms as a single rectangle, including the space between its members.
function pinnedGroups(comp: Item, parts: Item[], parent: Rect | null, grow: { w: number; h: number }) {
  const placed = new Map<string, { rect: Rect; rule: NonNullable<Item['constraints']> }>();
  const pins = comp.groupPins;
  if (!pins || !parent) return placed;
  const groups = new Map<string, Item[]>();
  for (const item of parts) {
    const id = item.gp?.find(g => Object.hasOwn(pins, g));
    if (!id || item.host) continue;
    const members = groups.get(id) ?? [];
    members.push(item);
    groups.set(id, members);
  }
  for (const [id, members] of groups) {
    const rule = pins[id];
    const boxes = members.map(i => i.inst || i.comp ? { ...i, ...instanceBounds(i, parts), type: 'rect' as const } : i);
    const before = componentBounds(boxes);
    if (!before) continue;
    const after = stretched({ ...members[0], ...before, constraints: rule }, parent, grow);
    const sx = before.w ? after.w / before.w : 1, sy = before.h ? after.h / before.h : 1;
    for (const i of boxes) {
      const rect = { x: after.x + (i.x - before.x) * sx, y: after.y + (i.y - before.y) * sy, w: i.w * sx, h: i.h * sy };
      placed.set(i.id, { rect, rule });
    }
  }
  return placed;
}

/** Lay out an inner component as a unit. Its own contents respond only to
 *  changes in its size, never directly to growth of the outer instance. */
export function componentLayout(comp: Item, parts: Item[], grow: { w: number; h: number }) {
  const children = parts.filter(i => i.comp || (i.inst && !i.inst.startsWith('@')));
  const box = children.length ? componentBounds(parts) : parts.length ? around(parts) : null;
  const parent = comp.air ? { ...comp, ...comp.fold } : box;
  const nested = new Map<string, { before: Rect; after: Rect }>();
  const owners = new Map<string, string>();
  const pinned = pinnedGroups(comp, parts, parent, grow);
  let manual = pinned.size > 0 || parts.some(i => i.constraints && !i.host);
  if (parent) for (const child of children) {
    const before = instanceBounds(child, parts);
    const constraints = nestedRule(child, before, parent);
    if (constraints) manual = true;
    const after = pinned.get(child.id)?.rect ?? (grow.w || grow.h ? stretched({ ...child, ...before, constraints }, parent, grow) : before);
    nested.set(child.id, { before, after });
    if (child.comp) for (const id of child.members ?? []) owners.set(id, child.id);
  }
  const at = (item: Item): Rect => {
    const grouped = pinned.get(item.id);
    if (grouped) return grouped.rect;
    const own = nested.get(item.id);
    if (own) return own.after;
    if (!box || (!grow.w && !grow.h)) return item;
    const owner = item.host ?? owners.get(item.id), group = owner && nested.get(owner);
    if (!group) return stretched(item, item.constraints && parent ? parent : box, grow);
    const { before, after } = group;
    const delta = { w: after.w - before.w, h: after.h - before.h };
    const r = delta.w || delta.h ? stretched(item, before, delta) : item;
    return { x: r.x + after.x - before.x, y: r.y + after.y - before.y, w: r.w, h: r.h };
  };
  const ruleFor = (item: Item) => pinned.get(item.id)?.rule ?? item.constraints;
  return { box, manual, nested, at, ruleFor };
}

/** How far apart text items may lie, one under the other, and still go together. */
export const TEXT_NEAR = 16;

/** The text items lying just under `top` (no more than TEXT_NEAR apart, side by side with it). */
export const textsUnder = (top: Item, items: Item[]): Item[] => items.filter((t) => t.type === 'text' && !t.rot && t.id !== top.id
  && t.x < top.x + top.w && top.x < t.x + t.w && t.y - (top.y + top.h) >= 0 && t.y - (top.y + top.h) <= TEXT_NEAR);

/** How far each text item goes down for those over it that grew by so much (`grew`, by id): along
 *  with the one just over it, and so on down. */
export function textShifts(items: Item[], grew: Map<string, number>): Map<string, number> {
  const shifts = new Map<string, number>();
  for (const [id, dh] of grew) {
    const from = items.find((i) => i.id === id);
    if (!from || from.rot) continue;
    const seen = new Set([id]), queue = [from];
    while (queue.length) {
      for (const t of textsUnder(queue.shift()!, items)) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        shifts.set(t.id, (shifts.get(t.id) ?? 0) + dh);
        queue.push(t);
      }
    }
  }
  return shifts;
}

/** What an instance holds, in the order it lies in its component, just over the instance: moved a layer
 *  up or down (or to the front, the back), all it holds goes along. (Just over: within the layer, an
 *  instance in an instance within the little of its own.) */
function layered(inst: Item, inside: Item[]): Item[] {
  const span = inst.host ? 0.001 : 1, rank = new Map([...inside].sort((a, b) => a.z - b.z).map((i, k) => [i.id, k]));
  return inside.map((i) => ({ ...i, z: inst.z + ((rank.get(i.id)! + 1) / (inside.length + 1)) * span }));
}

/** Everything in a frame: what it holds, what frames in it hold, and mind map branches of all that. */
export function contents(f: Item, byId: Map<string, Item>, items: Item[], memberId = (id: string) => id): Item[] {
  const out = new Map<string, Item>(), todo = [f];
  while (todo.length) {
    for (const member of todo.pop()!.members ?? []) {
      const id = memberId(member), i = byId.get(id);
      if (!i || out.has(id) || id === f.id) continue;
      out.set(id, i);
      if (i.type === 'frame') todo.push(i);
    }
  }
  for (const id of descendants(out.keys(), items)) { const i = byId.get(id); if (i) out.set(id, i); }
  return [...out.values()];
}

export interface SyncOps {
  /** New items, whole. */
  add: Item[];
  /** Changes to items there are, by id (undefined: the field goes). */
  change: Map<string, Partial<Item>>;
  remove: string[];
  addLinks: Link[];
  removeLinks: string[];
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export const freeInstanceText = (it: Item) => it.type === 'text' && !!it.host && !!it.autoWidth && !it.tb && it.localGeometry?.w == null;

// Keep the same anchor in the typing overlay, the selection outline and the saved copy.
export function instanceTextBox(it: Item, size: Pick<Item, 'w' | 'h'>) {
  const align = alignOf(it);
  const point = it.constraints?.point;
  const shift = point != null ? (point % 3) / 2 : align === 'right' ? 1 : align === 'center' ? 0.5 : 0;
  const down = point != null ? Math.floor(point / 3) / 2 : 0;
  return { x: it.x + (it.w - size.w) * shift, y: it.y + (it.h - size.h) * down, w: size.w, h: size.h };
}

/** What it takes for every instance to be what its component is now; nothing when they are. */
export function syncOps(items: Item[], links: Link[], fit?: (it: Item) => number | null, push = false, measureText?: (it: Item) => Pick<Item, 'w' | 'h'>): SyncOps {
  const ops: SyncOps = { add: [], change: new Map(), remove: [], addLinks: [], removeLinks: [] };
  const byId = new Map(items.map((i) => [i.id, i]));
  // Keep the same replica IDs (and local edits) while a nested original
  // temporarily takes its first instance's place on the canvas.
  const memberId = (id: string) => {
    const instance = byId.get(id)?.standsIn;
    return instance && byId.get(instance)?.inst === id ? instance : id;
  };
  const patch = (id: string, p: Partial<Item>) => {
    const it = byId.get(id)!, diff: Partial<Item> = {};
    for (const [k, v] of Object.entries(p)) if (!same((it as unknown as Record<string, unknown>)[k], v)) (diff as Record<string, unknown>)[k] = v;
    if (Object.keys(diff).length) ops.change.set(id, { ...ops.change.get(id), ...diff });
  };
  const wanted = new Set<string>(), wantedLinks = new Set<string>();
  for (const inst of items.filter((i) => i.inst)) {
    // A task of before, one that came with PlanX ("@task-…"): kept as it is, till it's made a task (see
    // renewTasks in model/task.ts).
    if (!inst.objectLayout && inst.inst!.startsWith('@')) {
      for (const c of items.filter((i) => i.host === inst.id)) wanted.add(c.id);
      continue;
    }
    const comp = inst.objectLayout?.frame ?? byId.get(inst.inst!);
    // With its component gone, an instance is left an ordinary frame, its copies ordinary items.
    if (!comp?.comp) {
      patch(inst.id, { inst: undefined });
      for (const c of items.filter((i) => i.host === inst.id)) { patch(c.id, { from: undefined, host: undefined, ovr: undefined }); wanted.add(c.id); }
      continue;
    }
    // An instance put inside its own component (or copies of copies of copies) would never end.
    const parts = inst.objectLayout?.parts ?? contents(comp, byId, items, memberId).filter((i) => i.id.split('~').length < 4);
    const inside = layered(inst, parts), ids = new Set(inside.map((i) => i.id));
    if (ids.has(inst.id)) continue;
    // Freeze the layout once, including for objects on older boards. Keep child IDs
    // stable so edits, selections and external links survive the transition.
    const sourceLinks = inst.objectLayout?.links ?? links;
    if (comp.obj && !inst.objectLayout && !comp.standsIn) {
      const internal = links.filter(l => ids.has(l.from) && ids.has(l.to));
      patch(inst.id, { inst: '@object', objectLayout: { frame: comp, parts, links: internal } });
    }
    // A folded component keeps where it was and its size unfolded.
    const dx = inst.x - comp.x, dy = inst.y - comp.y, cw = comp.fold?.w ?? comp.w, ch = comp.fold?.h ?? comp.h;
    const map = (id: string) => copyId(inst.id, id);
    const grow = { w: 0, h: 0, ...inst.grow };
    if (comp.cardTemplate) {
      clampCardGrowth(grow, inside);
      if (inst.grow) patch(inst.id, { grow });
    }
    const layout = componentLayout(comp, inside, grow), { box, manual } = layout;
    const constraintBox = box && manual && !comp.air && (!layout.nested.size || grow.w || grow.h) ? {
      x: box.x - comp.x, y: box.y - comp.y,
      w: Math.max(1, box.w + grow.w), h: Math.max(1, box.h + grow.h),
    } : undefined;
    patch(inst.id, { constraintBox, w: cw + grow.w, h: ch + grow.h, text: inst.ovr?.includes('text') ? inst.text : comp.text, members: (comp.members ?? []).map(memberId).filter((m) => ids.has(m)).map(map), fold: undefined, air: comp.air });
    const made: Array<{ src: Item; old: Item | undefined; want: Item }> = [];
    for (const src of inside) {
      const id = map(src.id), old = byId.get(id), at = layout.at(src);
      const want: Item = { ...src, id, x: at.x + dx, y: at.y + dy, w: at.w, h: at.h, from: src.id, host: inst.id, comp: undefined, inst: undefined, rx: old?.rx };
      // A group in each replica has its own stable path, even after detaching.
      if (src.gp) want.gp = src.gp.map(map);
      if (src.groupResize) want.groupResize = Object.fromEntries(Object.entries(src.groupResize).map(([g, on]) => [map(g), on]));
      if (src.groupPins) want.groupPins = Object.fromEntries(Object.entries(src.groupPins).map(([g, rule]) => [map(g), rule]));
      // The inner instance already supplied its visible children. Its copied
      // frame groups them, without painting a second background or title.
      if (src.inst || src.comp) {
        want.nestedFrame = true;
        want.color = want.sc = 'none';
        want.text = want.standsIn = want.first = undefined;
        want.stowed = undefined;
      }
      if (src.parent) want.parent = ids.has(src.parent) ? map(src.parent) : undefined;
      if (src.chart?.source && ids.has(src.chart.source)) want.chart = { ...src.chart, source: map(src.chart.source) };
      if (src.members) want.members = src.members.map(memberId).filter((m) => ids.has(m)).map(map);
      // (What's no longer kept, as boards from before may have, goes.)
      const kept = (old?.ovr ?? []).filter((k) => OVERRIDES.has(k) || k === 'h');
      for (const k of kept) (want as unknown as Record<string, unknown>)[k] = (old as unknown as Record<string, unknown>)[k];
      // A width set on this copy is manual, even when the original is still free text.
      if (want.type === 'text' && want.localGeometry?.w != null) want.autoWidth = undefined;
      // Text made wider or narrower (stretched with the instance) is measured again, by `fit` (the
      // editor's, which knows the fonts), its own text if it has one.
      if (comp.cardTemplate && src.type === 'text') {
        // Clip the label to its slot. Keep the content when only the emoji fits.
        want.w = at.w;
        want.h = Math.max(at.h, Math.min(26, ch + grow.h - (src.y - comp.y)));
      } else if (freeInstanceText(want)) {
        // The component provides the anchor. Only measure labels with their own content or typography.
        const own = old && kept.some(k => ['text', 'fs', 'lh', 'fw', 'ff', 'fi', 'ls', 'rs'].includes(k));
        Object.assign(want, instanceTextBox(want, own ? measureText?.(want) ?? old : src));
      } else if (old && kept.includes('text') && SIZED_BY_TEXT.has(src.type)) {
        want.w = src.type === 'text' ? at.w : old.w;
        want.h = want.w !== old.w ? fit?.(want) ?? old.h : old.h;
      } else if (src.type === 'text' && at.w !== src.w) want.h = fit?.(want) ?? want.h;
      const rule = layout.ruleFor(src);
      if (rule) {
        // Keep local text edits; alignment follows the selected point even when the label grows.
        const { point, size } = rule;
        const label = freeInstanceText(want) && (size === 'fixed' || kept.includes('text'));
        if (!label) { want.w = at.w; want.h = at.h; }
        want.x = at.x + dx + (at.w - want.w) * (point % 3) / 2;
        want.y = at.y + dy + (at.h - want.h) * Math.floor(point / 3) / 2;
        if (size === 'scale' && src.type === 'table') {
          if (src.cols) want.cols = src.cols.map(n => n * want.w / Math.max(1, src.w));
          if (src.rows) want.rows = src.rows.map(n => n * want.h / Math.max(1, src.h));
        }
      }
      if (want.localGeometry) {
        const g = want.localGeometry;
        want.x += g.dx ?? 0;
        want.y += g.dy ?? 0;
        want.w = g.w ?? want.w;
        want.h = g.h ?? want.h;
      }
      want.ovr = kept.length ? kept : undefined;
      made.push({ src, old, want });
    }
    // Text grown or shrunk here (typed in, or wrapping anew as the instance is stretched) takes the
    // text just under it (as it lies in the component) along ("Текст не слипается", src/labs).
    if (push) {
      const grew = new Map(made.filter(({ src, want }) => src.type === 'text' && want.h !== src.h).map(({ src, want }) => [src.id, want.h - src.h]));
      const shifts = textShifts(inside, grew);
      for (const m of made) if (!layout.ruleFor(m.src)) m.want.y += shifts.get(m.src.id) ?? 0;
    }
    for (const { old, want } of made) {
      const id = want.id;
      wanted.add(id);
      if (!old) { ops.add.push(Object.fromEntries(Object.entries(want).filter(([, v]) => v !== undefined)) as unknown as Item); continue; }
      // Fields it has that its original no longer does go too.
      const gone = Object.fromEntries(Object.keys(old).filter((k) => !(k in want) || (want as unknown as Record<string, unknown>)[k] === undefined).map((k) => [k, undefined]));
      patch(id, { ...gone, ...want });
    }
    for (const l of sourceLinks) {
      if (!ids.has(l.from) || !ids.has(l.to) || (l.mind && !ids.has(l.mind))) continue;
      const id = map(l.id);
      wantedLinks.add(id);
      if (!links.some((k) => k.id === id)) ops.addLinks.push({ ...l, id,
        inserts: l.inserts?.filter(a => ids.has(a.id)).map(a => ({ ...a, id: map(a.id) })), from: map(l.from), to: map(l.to), ...(l.mind && { mind: map(l.mind) }) });
    }
  }
  // Copies of what's no longer in a component, or in an instance that's gone.
  for (const i of items) if (i.host && !wanted.has(i.id)) ops.remove.push(i.id);
  // Copies of links no longer wanted in an instance (those of one detached stay, as its own).
  for (const l of links) if (l.id.includes('~') && byId.get(l.id.split('~')[0])?.inst && !wantedLinks.has(l.id)) ops.removeLinks.push(l.id);
  return ops;
}

/** Resolve both component levels on a scratch snapshot before publishing anything.
 * A circular layout must not bounce between peers, even if each tab limits its own work.
 * Keep updates to unrelated items when one set of copies fails to settle. */
export function planInstanceSync(...args: Parameters<typeof syncOps>): SyncOps[] {
  const [items, links, ...options] = args;
  const passes: SyncOps[] = [];
  let current = items, edges = links;
  for (;;) {
    const ops = syncOps(current, edges, ...options);
    if (!ops.add.length && !ops.change.size && !ops.remove.length && !ops.addLinks.length && !ops.removeLinks.length) return passes;
    if (passes.length === 3) {
      // Two levels plus one pass for a removed or replaced child. Withhold the
      // unstable copies and their links until another edit resolves the conflict.
      const roots = new Set<string>();
      const root = (id: string) => id.split('~')[0];
      for (const op of [passes[2], ops]) {
        for (const id of [...op.change.keys(), ...op.remove, ...op.removeLinks]) roots.add(root(id));
        for (const it of [...op.add, ...op.addLinks]) roots.add(root(it.id));
      }
      const keep = (id: string) => !roots.has(root(id));
      for (const pass of passes) {
        pass.add = pass.add.filter(i => keep(i.id));
        pass.addLinks = pass.addLinks.filter(i => keep(i.id));
        pass.remove = pass.remove.filter(keep);
        pass.removeLinks = pass.removeLinks.filter(keep);
        for (const id of pass.change.keys()) if (!keep(id)) pass.change.delete(id);
      }
      return passes.filter(op => op.add.length || op.change.size || op.remove.length || op.addLinks.length || op.removeLinks.length);
    }
    passes.push(ops);
    const removed = new Set(ops.remove);
    current = current.filter(i => !removed.has(i.id)).map(i => {
      const patch = ops.change.get(i.id);
      if (!patch) return i;
      const next = { ...i, ...patch };
      for (const key of Object.keys(patch) as (keyof Item)[]) if (patch[key] === undefined) delete next[key];
      return next;
    }).concat(ops.add).sort((a,b) => a.z - b.z || (a.id < b.id ? -1 : 1));
    if (ops.addLinks.length || ops.removeLinks.length) {
      const gone = new Set(ops.removeLinks);
      edges = edges.filter(l => !gone.has(l.id)).concat(ops.addLinks);
    }
  }
}

/** Whether there's anything to keep in step (a quick look before working it out). */
export const hasComponents = (items: Item[]): boolean => items.some((i) => i.comp || i.inst || i.host);
