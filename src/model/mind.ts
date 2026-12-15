import type { Item } from './types';
import { LIGHT_SWATCHES, STRONG_COLORS, STRONG_SWATCHES } from './types';
import type { Point } from '../canvas/geometry';

export const MIND_FILLS = LIGHT_SWATCHES.filter(([key]) => key !== 'graphite');
export const MIND_STROKES = STRONG_SWATCHES.filter(([key]) => key !== 'graphite');
export const MIND_PALETTE = MIND_STROKES.map(([, color]) => color);

// Automatic cards and their incoming branches always use the same palette pair.
const levels = ['blue', 'purple', 'pink', 'orange', 'red', 'green'];
const levelKey = (depth: number) => levels[depth % levels.length];
export const levelColor = (depth: number): string => STRONG_COLORS[levelKey(depth)];
const excludedBranches = new Set(['yellow', 'gray', 'graphite', 'teal'].map(key => STRONG_COLORS[key].toLowerCase()));

// Older boards store the central fill in color, child fills in fc and custom branch HEX in color.
export const savedMindFill = (it: Item) => it.parent ? it.fc : it.color;
export const mindFillPatch = (it: Item, color: string): Partial<Item> => it.parent ? { fc: color } : { color };
export const mindFillKey = (it: Item, get: Get) => {
  const fill = savedMindFill(it);
  // A manually painted card keeps its own fill. Otherwise follow the branch, including custom strokes.
  if (fill && fill !== 'graphite') return fill;
  const edge = branchColor(it, get);
  const pair = STRONG_SWATCHES.find(([, hex]) => hex.toLowerCase() === edge.toLowerCase());
  if (pair) return pair[0];
  if (!/^#[0-9a-f]{6}$/i.test(edge)) return levelKey(mindDepth(it, get));
  return mixColor(edge, '#ffffff', 0.65);
};
export const mindColorsVisible = (root: Item) => !root.mnb && root.hideMindColors === false;
// Keep manual fills independent of the branch palette and its line colours.
export const displayedMindFill = (it: Item, get: Get, root = mindRoot(it, get)): string =>
  root.mnb ? 'none' : mindColorsVisible(root) ? mindFillKey(it, get) : it.plainMindFill ?? '#ffffff';
export function paintMindFill(it: Item, color: string, get: Get): Partial<Item> {
  if (mindRoot(it, get).hideMindColors !== false) return { plainMindFill: color };
  const patch = mindFillPatch(it, color);
  return it.parent ? { ...patch, mindBranchInk: branchColor(it, get) } : patch;
}

export const mindOutlineVisible = (root: Item, it: Item, get: Get) =>
  it.sc !== 'none' && (it.manualMindStroke === true ||
    (!root.mnb && root.hideMindOutline === false && (it.sc !== undefined || !it.parent || !get(it.parent)?.parent)));

function pairedEdge(it: Item, get: Get): string {
  if (it.parent && it.color?.startsWith('#')) return it.color;
  const fill = savedMindFill(it);
  if (fill && fill !== 'graphite' && STRONG_COLORS[fill]) return fill;
  return levelKey(mindDepth(it, get));
}
export const mindStrokeKey = (it: Item, get: Get) => it.sc && it.sc !== 'graphite' ? it.sc : pairedEdge(it, get);
export const displayedMindStroke = (it: Item, get: Get) =>
  mindOutlineVisible(mindRoot(it, get), it, get) ? mindStrokeKey(it, get) : 'none';

// Older maps derive the line colour from the node. Preserve that colour across manual node edits.
export function retainedBranchInk(it: Item, patch: Partial<Item>, get: Get): string | undefined {
  const before = branchColor(it, get);
  const after = branchColor({ ...it, ...patch, mindBranchInk: undefined }, get);
  return before === after ? undefined : before;
}

export function paintMindStroke(it: Item, color: string, get: Get): Partial<Item> {
  return { sc: color, manualMindStroke: true, mindBranchInk: retainedBranchInk(it, { sc: color }, get),
    ...(color !== 'none' && (it.so === 0 || displayedMindStroke(it, get) === 'none') && { so: undefined }) };
}

export function mindStrokeOpacityPatch(it: Item, get: Get, opacity: number): Partial<Item> {
  const color = opacity > 0 && displayedMindStroke(it, get) === 'none'
    ? paintMindStroke(it, mindStrokeKey({ ...it, sc: undefined }, get), get) : {};
  return { ...color, so: opacity === 1 ? undefined : opacity };
}

export function mindEdgeColor(it: Item, get: Get): string {
  // Removing an outline must leave the connecting branch visible.
  const key = it.sc === 'none' ? pairedEdge(it, get) : mindStrokeKey(it, get);
  return key.startsWith('#') ? key : STRONG_COLORS[key] ?? STRONG_COLORS.blue;
}

export function branchColor(it: Item, get: Get): string {
  if (it.mindBranchInk) return it.mindBranchInk;
  const color = mindEdgeColor(it, get);
  return excludedBranches.has(color.toLowerCase()) ? levelColor(mindDepth(it, get)) : color;
}

function mixColor(hex: string, background: string, amount: number): string {
  return '#' + [1, 3, 5].map(i => {
    const base = parseInt(hex.slice(i, i + 2), 16);
    const bg = parseInt(background.slice(i, i + 2), 16);
    return Math.round(bg * amount + base * (1 - amount)).toString(16).padStart(2, '0');
  }).join('');
}

// Opaque branches keep the same colour where several paths share a stem.
export const branchLineColor = (base: string, theme: { dim: number; bg: string }) =>
  mixColor(base, theme.dim < 1 ? theme.bg : '#ffffff', 0.5);

type Get = (id: string) => Item | undefined;

/** How far from the centre: 0 for the central topic, 1 for the nodes on it, and so on. */
export function mindDepth(it: Item, get: Get): number {
  let d = 0, cur: Item | undefined = it;
  while (cur?.parent && d < 50) { cur = get(cur.parent); d++; }
  return d;
}

/** The central topic a node grows from (itself, for one). */
export function mindRoot(it: Item, get: Get): Item {
  let cur = it, d = 0;
  for (let up = cur.parent ? get(cur.parent) : undefined; up && d < 50; up = cur.parent ? get(cur.parent) : undefined, d++) cur = up;
  return cur;
}

/** Every node branching from these, however far out (not the nodes themselves). */
export function descendants(ids: Iterable<string>, items: Item[]): string[] {
  const kids = new Map<string, string[]>();
  for (const it of items) if (it.type === 'mind' && it.parent) kids.set(it.parent, [...(kids.get(it.parent) ?? []), it.id]);
  const out: string[] = [], seen = new Set(ids), todo = [...seen];
  while (todo.length) {
    for (const k of kids.get(todo.pop()!) ?? []) if (!seen.has(k)) { seen.add(k); out.push(k); todo.push(k); }
  }
  return out;
}

/** Which side of its parent a node is on: 1 to the right, -1 to the left. */
export const mindSide = (it: Item, parent: Item): 1 | -1 => (it.x + it.w / 2 >= parent.x + parent.w / 2 ? 1 : -1);

/** Which way a node grows from its parent: to the right, to the left, down or up (a branch led down
 *  from the central topic, and all that grows from it, has `down`; one led up, `up`). */
export type Way = 'right' | 'left' | 'down' | 'up';
export const mindWay = (it: Item, parent: Item): Way => (it.up ? 'up' : it.down ? 'down' : mindSide(it, parent) > 0 ? 'right' : 'left');
/** Whether branches growing that way are under or over their parent, side by side. */
export const upright = (way: Way) => way === 'down' || way === 'up';
/** Which way a new branch of a central topic grows: right (1), left (-1), down or up. */
export type Toward = 1 | -1 | 'down' | 'up';

/** Gaps: from a parent to its branches beside it, and between those (one under another); from a
 *  parent to its branches under (or over) it, and between those (side by side). */
/** Explicit fill opacity takes precedence over the shared 95% default for mind nodes. */
export const fillOpacity = (it: Item): number =>
  it.fo ?? (it.type === 'mind' ? 0.95 : it.type === 'frame' && !it.color && !it.comp && !it.inst ? FRAME_OPACITY : 1);
/** Old frames without an explicit colour are made fully opaque too. */
export const FRAME_OPACITY = 1;

export const MIND_GAP_X = 60, MIND_GAP_Y = 16, MIND_GAP_DOWN = 48, MIND_GAP_ROW = 24;

/** The axis branches growing that way line up along (y beside their parent, x under or over it), their
 *  size along it and the gap between them. */
const axis = (way: Way) => (upright(way) ? { at: 'x', size: 'w', gap: MIND_GAP_ROW } as const : { at: 'y', size: 'h', gap: MIND_GAP_Y } as const);
type Axis = ReturnType<typeof axis>;
const lo = (b: Item[], a: Axis) => Math.min(...b.map((n) => n[a.at]));
const hi = (b: Item[], a: Axis) => Math.max(...b.map((n) => n[a.at] + n[a.size]));
const middle = (n: Item, a: Axis) => n[a.at] + n[a.size] / 2;
const shift = (b: Item[], a: Axis, d: number) => b.forEach((n) => { n[a.at] += d; });

/** Copies of the items to lay out, found by id, and a node with everything growing from it. */
function working(items: Item[]) {
  const all = items.map((i) => ({ ...i })), byId = new Map(all.map((i) => [i.id, i]));
  const block = (k: Item) => [k, ...descendants([k.id], all).map((d) => byId.get(d)!)];
  return { all, byId, block };
}
const branchesOf = (p: Item, way: Way, all: Item[]) => all.filter((i) => i.type === 'mind' && i.parent === p.id && mindWay(i, p) === way);
/** The way a new branch of `parent` grows: its parent's own way, or for a central topic, `toward`. */
const wayFrom = (parent: Item, get: Get, toward?: Toward): Way => {
  const up = parent.parent ? get(parent.parent) : undefined;
  return up ? mindWay(parent, up) : toward === 'down' || toward === 'up' ? toward : toward === -1 ? 'left' : 'right';
};
/** Where a branch growing that way from `n` stands across the way it grows: beside it 60 off its side,
 *  under or over it 48 off. */
function outFrom(n: Item, way: Way, k: { w: number; h: number }): Partial<Point> {
  if (way === 'down') return { y: n.y + n.h + MIND_GAP_DOWN };
  if (way === 'up') return { y: n.y - MIND_GAP_DOWN - k.h };
  return { x: way === 'right' ? n.x + n.w + MIND_GAP_X : n.x - MIND_GAP_X - k.w };
}
/** Node `n` reaching as far out as the furthest of the branches standing with it under its parent (the
 *  widest beside it, the tallest under or over it): where a floor of their branches goes out from, so
 *  one from a small node stands clear of a big one next to it, level with the big one's. */
function floorOf(n: Item, all: Item[]): Item {
  const p = n.parent ? all.find((i) => i.id === n.parent) : undefined;
  if (!p) return n;
  const way = mindWay(n, p), row = branchesOf(p, way, all);
  if (way === 'right') return { ...n, w: Math.max(...row.map((k) => k.x + k.w)) - n.x };
  if (way === 'down') return { ...n, h: Math.max(...row.map((k) => k.y + k.h)) - n.y };
  if (way === 'left') { const l = Math.min(...row.map((k) => k.x)); return { ...n, x: l, w: n.x + n.w - l }; }
  const t = Math.min(...row.map((k) => k.y));
  return { ...n, y: t, h: n.y + n.h - t };
}
/** Moves out the floor of branches beyond node `n` and those standing with it, with all that grows from
 *  them, where any of it is now closer than the gap to the furthest of them. */
function clearFloor(n: Item, all: Item[], block: (k: Item) => Item[]): void {
  const p = n.parent ? all.find((i) => i.id === n.parent) : undefined;
  if (!p) return;
  const way = mindWay(n, p), edge = floorOf(n, all);
  for (const k of branchesOf(p, way, all)) {
    // (On the left, a row by its widest, all of it as one, so it keeps its left edges level.)
    const row = branchesOf(k, way, all);
    if (way === 'left' && row.length) {
      const d = Math.min(0, outFrom(edge, way, { w: widest(row), h: 0 }).x! - Math.min(...row.map((c) => c.x)));
      if (d) row.flatMap(block).forEach((m) => { m.x += d; });
      continue;
    }
    for (const c of row) {
      const at = outFrom(edge, way, c);
      const d = way === 'right' ? Math.max(0, at.x! - c.x) : way === 'left' ? Math.min(0, at.x! - c.x) : 0;
      const e = way === 'down' ? Math.max(0, at.y! - c.y) : way === 'up' ? Math.min(0, at.y! - c.y) : 0;
      if (d || e) block(c).forEach((m) => { m.x += d; m.y += e; });
    }
  }
}

/** On the left of its parent, a node's branches stand by their left edges, the widest of them the gap
 *  off the floor (see floorOf), as on the right they stand by their left edges the gap past it. Puts
 *  them there, moving what grows from them along as far as their left edge moves; `was`, where it stood
 *  till now (the leftmost of them by default). */
function alignLeft(p: Item, all: Item[], block: (k: Item) => Item[], was?: number): void {
  const row = branchesOf(p, 'left', all);
  if (!row.length) return;
  const x = outFrom(floorOf(p, all), 'left', { w: widest(row), h: 0 }).x!, d = x - (was ?? Math.min(...row.map((k) => k.x)));
  for (const k of row) block(k).forEach((n) => { n.x = n === k ? x : n.x + d; });
}
const widest = (row: Item[]) => Math.max(...row.map((k) => k.w));

export const mindLeftEdge = (root: Item): NonNullable<Item['mindLeftAlign']> => root.mindLeftAlign ?? 'right';

/** Align the left half by depth, keeping each column's current band and the vertical arrangement. */
function alignLeftLevels(root: Item, all: Item[], edge: NonNullable<Item['mindLeftAlign']>): void {
  const get = new Map(all.map((it) => [it.id, it])), leftChildren = new Map<string, Item[]>();
  for (const it of all) {
    const parent = it.type === 'mind' && it.parent ? get.get(it.parent) : undefined;
    if (parent?.type !== 'mind' || mindWay(it, parent) !== 'left') continue;
    const children = leftChildren.get(parent.id) ?? [];
    children.push(it);
    leftChildren.set(parent.id, children);
  }

  let outside = root.x, level = leftChildren.get(root.id) ?? [];
  for (let depth = 0; level.length && depth < 50; depth++) {
    const right = Math.max(...level.map((it) => it.x + it.w));
    const high = right < outside ? right : outside - MIND_GAP_X;
    outside = high - widest(level);
    for (const it of level) it.x = edge === 'right' ? high - it.w : outside;
    level = level.flatMap((it) => leftChildren.get(it.id) ?? []);
  }
}

export function alignMindLeft(id: string, items: Item[], edge: NonNullable<Item['mindLeftAlign']>): Map<string, Point> {
  const { all, byId } = working(items), root = byId.get(id);
  if (root?.type !== 'mind' || root.parent) return new Map();
  alignLeftLevels(root, all, edge);
  return moved(items, byId);
}

function keepMindLeftAligned(node: Item, all: Item[], byId: Map<string, Item>): void {
  const get = (id: string) => byId.get(id), root = mindRoot(node, get);
  // An edit on another side of the map has no effect on the left columns.
  let top = node;
  for (let guard = 0; top.parent && top.parent !== root.id && guard < 50; guard++) {
    const parent = get(top.parent);
    if (!parent) return;
    top = parent;
  }
  if (top.id === root.id || (top.parent === root.id && mindWay(top, root) === 'left')) {
    alignLeftLevels(root, all, mindLeftEdge(root));
  }
}
/** The leftmost of a row but `node` (where the row stood before it came), if there's any other. */
const leftBut = (row: Item[], node: Item) => { const rest = row.filter((k) => k !== node); return rest.length ? Math.min(...rest.map((k) => k.x)) : undefined; };
/** Every row of branches beside `n`, and beside them in turn, set across afresh by the rule above (on
 *  the right, by left edges the gap past the floor; on the left, see alignLeft); along, as they stand. */
function alignAcross(n: Item, way: Way, all: Item[]): void {
  const kids = branchesOf(n, way, all);
  if (!kids.length || upright(way)) return;
  const f = floorOf(n, all), w = widest(kids);
  for (const k of kids) k.x = outFrom(f, way, { w: way === 'left' ? w : k.w, h: k.h }).x!;
  for (const k of kids) alignAcross(k, way, all);
}

/**
 * Where a new node of size w × h goes under `parent`: out from it the way its branches grow there
 * (beside it on its side of the centre, or under or over it), after everything branching from it that
 * way (level with it when it's the first), and further along still while that spot is taken by another
 * node. `toward` picks the way for a central topic, which has all four.
 */
export function childPlace(parent: Item, items: Item[], get: Get, w: number, h: number, toward?: Toward): Point {
  const way = wayFrom(parent, get, toward), a = axis(way);
  const kids = items.filter((i) => i.type === 'mind' && i.parent === parent.id && mindWay(i, parent) === way);
  const placed = kids.flatMap((k) => [k, ...descendants([k.id], items).map(get)]).filter((i): i is Item => !!i);
  // On the left, level with the left edges there (see alignLeft).
  const at = { x: 0, y: 0, ...outFrom(floorOf(parent, items), way, { w: way === 'left' ? Math.max(w, ...kids.map((k) => k.w)) : w, h }) };
  at[a.at] = placed.length ? hi(placed, a) + a.gap : middle(parent, a) - (a.at === 'x' ? w : h) / 2;
  const nodes = items.filter((i) => i.type === 'mind'), g = a.gap / 2;
  for (let tries = 0; tries < 100; tries++) {
    const hit = a.at === 'y'
      ? nodes.find((n) => n.x < at.x + w && n.x + n.w > at.x && n.y < at.y + h + g && n.y + n.h + g > at.y)
      : nodes.find((n) => n.y < at.y + h && n.y + n.h > at.y && n.x < at.x + w + g && n.x + n.w + g > at.x);
    if (!hit) break;
    at[a.at] = hit[a.at] + hit[a.size] + a.gap;
  }
  return at;
}

/** Lines up `blocks` (each a node with what grows from it) one after another along the axis, centred on `on`. */
function lineUp(blocks: Item[][], a: Axis, on: number): void {
  const total = blocks.reduce((t, b) => t + hi(b, a) - lo(b, a), 0) + a.gap * (blocks.length - 1);
  let at = on - total / 2;
  for (const b of blocks) {
    const d = at - lo(b, a);
    shift(b, a, d);
    at += hi(b, a) - lo(b, a) + a.gap;
  }
}

/**
 * New places (by id) after laying out the branches along the way from node `id` to the centre: at
 * each node on the way, its branches growing the same way line up one after another (one under
 * another beside it, side by side under it), each with everything growing from it, centred on it.
 */
export function balance(id: string, items: Item[]): Map<string, Point> {
  const { all, byId, block } = working(items);
  let cur = byId.get(id);
  for (let guard = 0; cur?.parent && guard < 50; guard++) {
    const p: Item | undefined = byId.get(cur.parent);
    if (!p) break;
    const way = mindWay(cur, p), a = axis(way);
    lineUp(branchesOf(p, way, all).sort((m, n) => middle(m, a) - middle(n, a)).map(block), a, middle(p, a));
    cur = p;
  }
  return moved(items, byId);
}

/**
 * New places (by id, the new node's among them) for a new branch `id` (already among the items): its
 * parent's branches growing that way re-centre on the parent, with what grows from them; the parent
 * and every node further up the way to the centre stay put, and where that leaves too little room,
 * the branches of the same level from other parents move away (see clearCousins). `out`: that level as far
 * out as its lines need (see pushOut).
 */
export function addChild(id: string, items: Item[], out = false): Map<string, Point> {
  const { all, byId, block } = working(items);
  const node = byId.get(id), p = node?.parent ? byId.get(node.parent) : undefined;
  if (!node || !p) return new Map();
  const way = mindWay(node, p), a = axis(way);
  lineUpNodes(branchesOf(p, way, all).sort((m, n) => middle(m, a) - middle(n, a)), a, middle(p, a), block);
  if (way === 'left') alignLeft(p, all, block, leftBut(branchesOf(p, way, all), node));
  const ways = new Map(all.filter((k) => k.type === 'mind' && k.parent && byId.has(k.parent)).map((k) => [k.id, mindWay(k, byId.get(k.parent!)!)]));
  spreadGroups(p, all, block, ways);
  clearCousins(p, way, all, byId);
  if (out) pushOut(cousinFamilies(p, way, all, byId), way, all, block);
  keepMindLeftAligned(node, all, byId);
  return moved(items, byId);
}

/**
 * New places (by id) for node `id`'s family and its cousins' («Ровная ветка после плюсов»): each family (the
 * branches growing its way of a branch of its grandparent growing its parent's way) centred on its own
 * parent, one after another the gap apart, each with what grows from it. Where families so come too close
 * (one's reaching past the gap to the next's), all the cousins instead one column, in order, centred on the
 * lines going out to them (between the middles of the first and last parents with branches), the gap between
 * families twice theirs. The parents stay put. A branch of a central topic (no
 * grandparent), its parent's branches centred on it as a new one does them (see addChild).
 */
export function spreadCousins(id: string, items: Item[], out = false): Map<string, Point> {
  const { all, byId, block } = working(items);
  const node = byId.get(id), p = node?.parent ? byId.get(node.parent) : undefined, g = p?.parent ? byId.get(p.parent) : undefined;
  if (!node || !p) return new Map();
  const way = mindWay(node, p), a = axis(way);
  if (!g || axis(mindWay(p, g)).at !== a.at) return addChild(id, items, out);
  const along = (m: Item, n: Item) => middle(m, a) - middle(n, a);
  const parents = branchesOf(g, mindWay(p, g), all).sort(along);
  const families = parents.map((q) => ({ q, kids: branchesOf(q, way, all).sort(along) })).filter((f) => f.kids.length);
  if (!families.length) return new Map();
  // Each on its own parent first.
  for (const f of families) lineUp(f.kids.map(block), a, middle(f.q, a));
  const span = (f: { kids: Item[] }) => { const b = f.kids.flatMap(block); return { lo: lo(b, a), hi: hi(b, a) }; };
  // (Families twice the gap within them apart, at least: closer, crowded.)
  const apart = a.gap * 2;
  const crowded = families.some((f, i) => i > 0 && span(families[i - 1]).hi + apart > span(f).lo + 0.5);
  if (crowded) {
    // (One column, the gap between one family and the next twice the one within them.)
    const blocks = families.map((f) => f.kids.map(block)), size = (b: Item[]) => hi(b, a) - lo(b, a);
    const total = blocks.reduce((t, f) => t + f.reduce((s, b) => s + size(b), 0) + a.gap * (f.length - 1), 0) + apart * (blocks.length - 1);
    // (Centred on the lines going out to them: between the first and last parents with branches, not those without.)
    let at = (middle(families[0].q, a) + middle(families[families.length - 1].q, a)) / 2 - total / 2;
    blocks.forEach((f, i) => {
      if (i) at += apart - a.gap;
      for (const b of f) { shift(b, a, at - lo(b, a)); at += size(b) + a.gap; }
    });
  }
  if (out) pushOut(families, way, all, block);
  // The families of that level elsewhere on that side of the map (of other grandparents) out of their way, as
  // far off them as cousins are from one another (pushed along, each with what grows from it).
  clearKin(node, families.flatMap((f) => f.kids), all, byId, block, a, apart);
  keepMindLeftAligned(node, all, byId);
  return moved(items, byId);
}

/** The most a level of branches beside their parents is moved out from them (see pushOut). */
export const MIND_OUT_MAX = MIND_GAP_X * 2;

/** Branches beside their parents (left or right), `families` of a level: as far out from their parents as their
 *  lines need not to bunch up, no steeper than 2 along for 1 out: MIND_GAP_X, more for a family spread far along
 *  its parent, MIND_OUT_MAX at most; the same for all of them, each with what grows from it. */
function pushOut(families: { q: Item; kids: Item[] }[], way: Way, all: Item[], block: (k: Item) => Item[]): void {
  if (upright(way) || !families.length) return;
  const a = axis(way), reach = Math.max(0, ...families.flatMap((f) => f.kids.map((k) => Math.abs(middle(k, a) - middle(f.q, a)))));
  const gap = Math.round(Math.min(MIND_OUT_MAX, Math.max(MIND_GAP_X, reach / 2)));
  for (const f of families) {
    const fl = floorOf(f.q, all), wide = Math.max(...f.kids.map((k) => k.w));
    // (On the left, by their left edges, as the widest of them stands: see alignLeft.)
    const to = way === 'right' ? fl.x + fl.w + gap : fl.x - gap - wide;
    for (const k of f.kids) { const d = to - k.x; if (d) block(k).forEach((n) => { n.x += d; }); }
  }
}

/** Node `p`'s family growing `way`, and its cousins' (of its grandparent's branches growing its way, if growing
 *  the same axis), each with its parent. */
function cousinFamilies(p: Item, way: Way, all: Item[], byId: Map<string, Item>): { q: Item; kids: Item[] }[] {
  const g = p.parent ? byId.get(p.parent) : undefined;
  const parents = g && axis(mindWay(p, g)).at === axis(way).at ? branchesOf(g, mindWay(p, g), all) : [p];
  return parents.map((q) => ({ q, kids: branchesOf(q, way, all) })).filter((f) => f.kids.length);
}

/** Every node of `node`'s level on its side of the map whose parent isn't one of `mine`'s, by its parent's
 *  family: those past `mine` (with what grows from them) moved on to stand `apart` off them, and off one
 *  another's families, each way. */
function clearKin(node: Item, mine: Item[], all: Item[], byId: Map<string, Item>, block: (k: Item) => Item[], a: Axis, apart: number): void {
  const chain = (n: Item): Item[] => { const out = [n]; for (let c = n; c.parent && out.length < 50;) { const u = byId.get(c.parent); if (!u) break; out.push(u); c = u; } return out; };
  const here = chain(node), root = here[here.length - 1], level = here.length;
  const part = (n: Item) => { const c = chain(n); return c.length > 1 && c[c.length - 1] === root ? mindWay(c[c.length - 2], root) : null; };
  const side = part(node), ours = new Set(mine.map((k) => k.parent));
  const groups = new Map<string, Item[]>();
  for (const i of all) if (i.type === 'mind' && i.parent && !ours.has(i.parent) && chain(i).length === level && part(i) === side) groups.set(i.parent, [...(groups.get(i.parent) ?? []), i]);
  const ourBlocks = mine.flatMap(block), mid = (lo(ourBlocks, a) + hi(ourBlocks, a)) / 2;
  const fam = [...groups.values()].map((kids) => ({ kids, b: () => kids.flatMap(block) }));
  let edge = hi(ourBlocks, a);
  for (const f of fam.filter((f) => middle(byId.get(f.kids[0].parent!)!, a) >= mid).sort((m, n) => lo(m.b(), a) - lo(n.b(), a))) {
    const need = edge + apart - lo(f.b(), a);
    if (need > 0) f.kids.forEach((k) => shift(block(k), a, need));
    edge = Math.max(edge, hi(f.b(), a));
  }
  edge = lo(ourBlocks, a);
  for (const f of fam.filter((f) => middle(byId.get(f.kids[0].parent!)!, a) < mid).sort((m, n) => hi(n.b(), a) - hi(m.b(), a))) {
    const need = hi(f.b(), a) + apart - edge;
    if (need > 0) f.kids.forEach((k) => shift(block(k), a, -need));
    edge = Math.min(edge, lo(f.b(), a));
  }
}

/**
 * New places (by id, the new node's among them) for putting node `id` (already among the items) right
 * before or after node `from`, a branch of the same parent (above or below it beside its parent, to its
 * left or right under it), without `from` moving: the new node goes the gap off `from` itself (whatever
 * grows from it), lined up with it (on the side towards the parent), and the branches beyond it move out
 * of the way.
 */
export function insertBeside(id: string, from: string, where: 'above' | 'below', items: Item[]): Map<string, Point> {
  const { all, byId, block } = working(items);
  const node = byId.get(id)!, start = byId.get(from)!, p = byId.get(start.parent!)!, dir = where === 'below' ? 1 : -1;
  const way = mindWay(start, p), a = axis(way);
  if (way === 'right' || way === 'left') node.x = start.x;
  else if (way === 'down') node.y = start.y;
  else node.y = start.y + start.h - node.h;
  // Next to it by its own size, not what grows from it (kept clear of that below).
  node[a.at] = dir > 0 ? start[a.at] + start[a.size] + a.gap : start[a.at] - a.gap - node[a.size];
  pushPast(start, node, (node[a.size] + a.gap) * dir, dir, all, byId, block, 1);
  if (way === 'left') alignLeft(p, all, block, leftBut(branchesOf(p, way, all), node));
  const ways = new Map(all.filter((k) => k.type === 'mind' && k.parent && byId.has(k.parent)).map((k) => [k.id, mindWay(k, byId.get(k.parent!)!)]));
  spreadGroups(p, all, block, ways);
  clearCousins(p, way, all, byId);
  keepMindLeftAligned(node, all, byId);
  return moved(items, byId);
}

/**
 * New places (by id) for when node `id` has grown by dw × dh as it's typed in (a negative one when it
 * shrinks; it grows away from the centre, and downwards but over its parent, upwards; a central topic
 * rightwards and downwards): beside its parent, the branches below it follow; under (or over) its
 * parent, those after it move along. What grows from it keeps its gap from it, moving out with its far
 * edge, and stays centred on it. The rest of the map stays put.
 */
export function makeRoom(id: string, dw: number, dh: number, items: Item[]): Map<string, Point> {
  const { all, byId, block } = working(items);
  const node = byId.get(id), p = node?.parent ? byId.get(node.parent) : undefined;
  if (!node) return new Map();
  // Its own branches, each way they grow, with all that grows from them.
  for (const k of all.filter((i) => i.type === 'mind' && i.parent === node.id)) {
    const way = mindWay(k, node), d = {
      // (On the left it keeps its left edge, see alignLeft.)
      right: { x: dw, y: dh / 2 }, left: { x: 0, y: dh / 2 }, down: { x: dw / 2, y: dh }, up: { x: dw / 2, y: p ? -dh : 0 },
    }[way];
    block(k).forEach((n) => { n.x += d.x; n.y += d.y; });
  }
  if (p && mindWay(node, p) === 'left') alignLeft(p, all, block);
  clearFloor(node, all, block);
  if (p) {
    const way = mindWay(node, p);
    pushPast(node, null, upright(way) ? dw : dh, 1, all, byId, block, 1);
    clearCousins(p, way, all, byId);
  }
  keepMindLeftAligned(node, all, byId);
  return moved(items, byId);
}

/** Moves by `by` the branches past `start` (after it for dir 1, before for -1) growing its way from
 *  its parent, with all that grows from them, and so on at each node up the way to the centre (for
 *  `levels` levels); `skip` stays put. */
function pushPast(start: Item, skip: Item | null, by: number, dir: 1 | -1, all: Item[], byId: Map<string, Item>, block: (k: Item) => Item[], levels = 50): void {
  for (let cur: Item | undefined = start, guard = 0; cur?.parent && guard < levels; guard++) {
    const p: Item = byId.get(cur.parent)!, way = mindWay(cur, p), a = axis(way), here: Item = cur;
    for (const k of branchesOf(p, way, all)) {
      if (k !== here && k !== skip && (middle(k, a) - middle(here, a)) * dir > 0) shift(block(k), a, by);
    }
    cur = p;
  }
}

/**
 * Keeps the branches of `p` growing that way, with all that grows from them, clear of the branches of
 * the same level from other parents in the same part of the map (to the right, left, below or above
 * the centre): those that now overlap them move away along the line, just as far as it takes, and the ones
 * beyond them in turn; the levels further in stay put.
 */
function clearCousins(p: Item, way: Way, all: Item[], byId: Map<string, Item>): void {
  const get = (k: string) => byId.get(k), a = axis(way);
  const block = (k: Item) => [k, ...descendants([k.id], all).map((d) => byId.get(d)!)];
  // The central topic and which part of the map this is in.
  const chain = (n: Item): Item[] => { const out = [n]; for (let c = n; c.parent && out.length < 50;) { const u = get(c.parent); if (!u) break; out.push(u); c = u; } return out; };
  const toRoot = chain(p), root = toRoot[toRoot.length - 1];
  if (root === p) return;
  const part = (n: Item) => { const c = chain(n); return c.length > 1 && c[c.length - 1] === root ? mindWay(c[c.length - 2], root) : null; };
  const level = toRoot.length, myPart = part(p);
  const kids = branchesOf(p, way, all);
  if (!kids.length) return;
  // Measured by the nodes of the level alone, not what grows further from them; each moves with it.
  const mine = kids;
  const others = all.filter((i) => i.type === 'mind' && i.parent && i.parent !== p.id && chain(i).length === level + 1 && part(i) === myPart).map((i) => [i]);
  // Between the branches of different parents, a node's height at least, and twice the gap between siblings.
  const gap = (b: Item[], from: string) => (b[0].parent !== from ? Math.max(a.gap * 2, b[0].h) : a.gap);
  let edge = hi(mine, a), from = p.id;
  for (const b of others.filter((b) => middle(get(b[0].parent!)!, a) >= middle(p, a)).sort((m, n) => lo(m, a) - lo(n, a))) {
    const need = edge + gap(b, from) - lo(b, a);
    if (need > 0) shift(block(b[0]), a, need);
    edge = Math.max(edge, hi(b, a));
    from = b[0].parent!;
  }
  edge = lo(mine, a);
  from = p.id;
  for (const b of others.filter((b) => middle(get(b[0].parent!)!, a) < middle(p, a)).sort((m, n) => hi(n, a) - hi(m, a))) {
    const need = hi(b, a) + gap(b, from) - edge;
    if (need > 0) shift(block(b[0]), a, -need);
    edge = Math.min(edge, lo(b, a));
    from = b[0].parent!;
  }
}

/** Lays out afresh what grows from `n`, growing `way`: its branches out from it, lined up and centred
 *  on it, each laid out the same way in turn (in the order they stood). */
function layOut(n: Item, way: Way, all: Item[], block: (k: Item) => Item[]): void {
  const a = axis(way), across = a.at === 'x' ? 'y' : 'x';
  const kids = all.filter((k) => k.type === 'mind' && k.parent === n.id).sort((m, q) => m[across] - q[across] || m[a.at] - q[a.at]);
  const wide = kids.length ? widest(kids) : 0;
  for (const k of kids) {
    Object.assign(k, outFrom(floorOf(n, all), way, way === 'left' ? { w: wide, h: k.h } : k));
    k[a.at] = n[a.at];
    layOut(k, way, all, block);
  }
  lineUp(kids.map(block), a, middle(n, a));
}

const TIDY_COLUMN_GAP = 48, TIDY_CHILD_GAP = 9, TIDY_BRANCH_GAP = 40;
type MindBlock = { item: Item; height: number; depth: number; kids: MindBlock[]; folded: Item[] };

function blocksHeight(blocks: MindBlock[], gap: number): number {
  return blocks.reduce((height, block) => height + block.height, 0) + gap * Math.max(0, blocks.length - 1);
}

/** Horizontal trees can be packed as complete branches, keeping every topic centred on its own children. */
function tidyHorizontal(n: Item, all: Item[], byId: Map<string, Item>): boolean {
  const children = new Map<string, Item[]>();
  for (const it of all) {
    if (it.type !== 'mind' || !it.parent) continue;
    const row = children.get(it.parent) ?? [];
    row.push(it);
    children.set(it.parent, row);
  }
  const row = (it: Item) => (children.get(it.id) ?? []).sort((a, b) =>
    a.y + a.h / 2 - b.y - b.h / 2 || a.id.localeCompare(b.id));
  const get = (id: string) => byId.get(id);
  const folded = foldedWays(n, n.parent ? get(n.parent) : undefined);
  const widths: number[] = [];
  const seen = new Set([n.id]);
  let outside = false;
  const measure = (item: Item, side: 'left' | 'right', depth: number): MindBlock => {
    widths[depth] = Math.max(widths[depth] ?? 0, item.w);
    const kids: MindBlock[] = [], folded: Item[] = [];
    if (depth >= 50) {
      outside = true;
    } else if (item.collapsed) {
      for (const id of descendants([item.id], all)) {
        const descendant = byId.get(id);
        if (descendant && descendant !== n) folded.push(descendant);
      }
    } else {
      for (const child of row(item)) {
        if (mindWay(child, item) !== side || seen.has(child.id)) { outside = true; continue; }
        seen.add(child.id);
        kids.push(measure(child, side, depth + 1));
      }
    }
    return { item, height: Math.max(item.h, blocksHeight(kids, TIDY_CHILD_GAP)), depth, kids, folded };
  };

  const sides = { left: [] as MindBlock[], right: [] as MindBlock[] };
  for (const item of row(n)) {
    const way = mindWay(item, n);
    if (folded.includes(way)) continue;
    if (way === 'up' || way === 'down' || seen.has(item.id)) return false;
    seen.add(item.id);
    sides[way].push(measure(item, way, 0));
  }
  // Mixed directions and a single tier use the existing layout.
  if (outside || widths.length < 2) return false;

  let offset = TIDY_COLUMN_GAP;
  const offsets = widths.map((width) => {
    const x = offset;
    offset += width + TIDY_COLUMN_GAP;
    return x;
  });
  const leftEdge = mindLeftEdge(mindRoot(n, get));
  const place = (block: MindBlock, side: 'left' | 'right', center: number) => {
    const { item, depth, kids, folded } = block;
    const x = side === 'right' ? n.x + n.w + offsets[depth] : n.x - offsets[depth] - (leftEdge === 'left' ? widths[depth] : item.w);
    const y = center - item.h / 2;
    for (const child of folded) { child.x += x - item.x; child.y += y - item.y; }
    Object.assign(item, { x, y });
    let top = center - blocksHeight(kids, TIDY_CHILD_GAP) / 2;
    for (const child of kids) {
      place(child, side, top + child.height / 2);
      top += child.height + TIDY_CHILD_GAP;
    }
  };

  const paired = sides.left.length === sides.right.length;
  const shared = paired ? sides.left.map((block, i) => Math.max(block.height, sides.right[i].height)) : undefined;
  for (const side of ['left', 'right'] as const) {
    const blocks = sides[side], heights = shared ?? blocks.map((block) => block.height);
    const height = heights.reduce((sum, h) => sum + h, 0) + TIDY_BRANCH_GAP * Math.max(0, heights.length - 1);
    let top = n.y + n.h / 2 - height / 2;
    blocks.forEach((block, i) => {
      place(block, side, top + heights[i] / 2);
      top += heights[i] + TIDY_BRANCH_GAP;
    });
  }
  return true;
}

/**
 * New places (by id) for "Авторасположение". Horizontal trees use branch blocks. Other maps are
 * laid out level by level. Each way they grow, the
 * nodes of a level go out from their parents the usual gap (off the furthest of their parents' level,
 * as a floor does), each parent's one after another the gap apart in the order they stand, those of
 * different parents (cousins) three times cousinGap apart; all of them centred as one on their
 * parents (on their parent, for one parent's alone). Every node keeps its side of its parent; the
 * node itself stays put.
 */
export function tidyBranches(id: string, items: Item[]): Map<string, Point> {
  const { all, byId } = working(items);
  const n = byId.get(id);
  if (n?.type !== 'mind') return new Map();
  if (tidyHorizontal(n, all, byId)) return moved(items, byId);
  // Each node keeps the way it grows from its parent (its side of it, under, over), as it was before.
  const ways = new Map(all.filter((k) => k.type === 'mind' && k.parent && byId.has(k.parent)).map((k) => [k.id, mindWay(k, byId.get(k.parent!)!)]));
  for (let level = [n], guard = 0; level.length && guard < 50; guard++) {
    const next: Item[] = [];
    for (const way of ['right', 'left', 'down', 'up'] as const) {
      const a = axis(way);
      const groups = [...level].sort((m, q) => middle(m, a) - middle(q, a))
        .map((p) => ({ p, kids: all.filter((k) => k.type === 'mind' && k.parent === p.id && ways.get(k.id) === way).sort((m, q) => middle(m, a) - middle(q, a)) }))
        .filter((g) => g.kids.length);
      if (!groups.length) continue;
      // (On the left, by their left edges, see alignLeft.)
      for (const { p, kids } of groups) { const w = widest(kids); for (const k of kids) Object.assign(k, outFrom(floorOf(p, all), way, way === 'left' ? { w, h: k.h } : k)); }
      const row = groups.flatMap((g) => g.kids);
      const total = row.reduce((t, k, i) => t + k[a.size] + (i ? (k.parent === row[i - 1].parent ? a.gap : 3 * cousinGap(a, row[i - 1], k)) : 0), 0);
      const parents = groups.map((g) => g.p);
      let at = (lo(parents, a) + hi(parents, a)) / 2 - total / 2;
      row.forEach((k, i) => {
        if (i) at += k.parent === row[i - 1].parent ? a.gap : 3 * cousinGap(a, row[i - 1], k);
        k[a.at] = at;
        at += k[a.size];
      });
      next.push(...row);
    }
    level = next;
  }
  keepMindLeftAligned(n, all, byId);
  return moved(items, byId);
}

/** The least gap between the branches of two neighbours (cousins): a node's height, so the groups
 *  stand a little apart. */
const cousinGap = (a: Axis, m: Item, n: Item) => Math.max(a.gap, Math.min(m.h, n.h));

/** Level by level down from `n`: where the branches of two neighbours would come closer than
 *  cousinGap, the later one's (with what grows from them) moves along out of the way, the neighbours
 *  themselves staying put. Each level is measured by its nodes alone (what grows from them is seen to
 *  a level further down). */
function spreadGroups(n: Item, all: Item[], block: (k: Item) => Item[], ways: Map<string, Way>): void {
  for (let level = [n], guard = 0; level.length && guard < 50; guard++) {
    for (const way of ['right', 'left', 'down', 'up'] as const) {
      const a = axis(way);
      let last: Item | null = null;
      for (const p of [...level].sort((m, q) => middle(m, a) - middle(q, a))) {
        const kids = all.filter((k) => k.type === 'mind' && k.parent === p.id && ways.get(k.id) === way).sort((m, q) => m[a.at] - q[a.at]);
        if (!kids.length) continue;
        if (last) {
          const need = last[a.at] + last[a.size] + cousinGap(a, last, kids[0]) - kids[0][a.at];
          if (need > 0) shift(kids.flatMap(block), a, need);
        }
        last = kids[kids.length - 1];
      }
    }
    const ids = new Set(level.map((k) => k.id));
    level = all.filter((k) => k.type === 'mind' && k.parent && ids.has(k.parent));
  }
}

/** Lines up nodes one after another along the axis, the gap apart by their own sizes, centred on
 *  `on`, each with what grows from it. */
function lineUpNodes(kids: Item[], a: Axis, on: number, block: (k: Item) => Item[]): void {
  let at = on - (kids.reduce((t, k) => t + k[a.size], 0) + a.gap * (kids.length - 1)) / 2;
  for (const k of kids) { shift(block(k), a, at - k[a.at]); at += k[a.size] + a.gap; }
}
/** The rounded place of every item the working copies moved. */
function moved(items: Item[], byId: Map<string, Item>): Map<string, Point> {
  const out = new Map<string, Point>();
  for (const i of items) {
    const n = byId.get(i.id)!, x = Math.round(n.x), y = Math.round(n.y);
    if (x !== i.x || y !== i.y) out.set(i.id, { x, y });
  }
  return out;
}

/** The next branch of the same parent growing the same way after node `id` (one under another
 *  beside it, left to right under or over it), or before it for dir -1, round to the first (or last)
 *  past the end; null when it has none. */
export function siblingOf(id: string, items: Item[], dir: 1 | -1 = 1): string | null {
  const it = items.find((i) => i.id === id), p = it?.parent ? items.find((i) => i.id === it.parent) : undefined;
  if (!it || !p) return null;
  const way = mindWay(it, p), a = axis(way);
  const row = branchesOf(p, way, items).sort((m, n) => middle(m, a) - middle(n, a));
  if (row.length < 2) return null;
  return row[(row.indexOf(it) + dir + row.length) % row.length].id;
}

/** Whether node `id` can be moved to hang from `to`: another node, not one growing from it. */
export function canMoveTo(id: string, to: string, items: Item[]): boolean {
  const it = items.find((i) => i.id === id), target = items.find((i) => i.id === to);
  return !!it?.parent && target?.type === 'mind' && id !== to && it.parent !== to && !descendants([id], items).includes(to);
}

/**
 * Where everything goes (and which nodes now grow down or up) when node `id`, with all that grows from
 * it, moves to hang from `to`: after the branches `to` has growing its way (`toward` picks the way for
 * a central topic), the whole branch mirrored if it changes sides, laid out afresh if it turns between
 * beside, under and over, and the branches round both its old and new place re-centred.
 */
export function moveBranch(id: string, to: string, items: Item[], toward: Toward, drop?: Point): Map<string, Point & { down?: boolean; up?: boolean }> {
  const { all, byId, block } = working(items);
  const node = byId.get(id)!, target = byId.get(to)!, old = byId.get(node.parent!)!, get = (k: string) => byId.get(k);
  const sub = descendants([id], all).map((k) => byId.get(k)!);
  const moving = new Set([id, ...sub.map((d) => d.id)]);
  const oldWay = mindWay(node, old), way = wayFrom(target, get, toward);
  const at = childPlace(target, all.filter((i) => !moving.has(i.id)), get, node.w, node.h, toward);
  if (oldWay !== way && (upright(oldWay) || upright(way))) {
    // Turned between beside, under and over: everything in it grows the new way, laid out afresh.
    for (const n of [node, ...sub]) Object.assign(n, { down: way === 'down' || undefined, up: way === 'up' || undefined });
    Object.assign(node, at, { parent: to });
    layOut(node, way, all, block);
  } else {
    // Over to the other side: the branch mirrored about its node.
    const cx = node.x + node.w / 2, flip = way !== oldWay, dx = at.x - node.x, dy = at.y - node.y;
    for (const d of sub) {
      if (upright(way)) d.x += dx;
      else { const rel = d.x + d.w / 2 - cx; d.x = at.x + node.w / 2 + (flip ? -rel : rel) - d.w / 2; }
      d.y += dy;
    }
    Object.assign(node, at, { parent: to });
    // Over to the other side, its rows stand by the edges they stand by there.
    if (flip) alignAcross(node, way, all);
  }
  // Among its new family where it was let go (in order along it), not after the last of them.
  const a = axis(way);
  if (drop) { const d = drop[a.at] - middle(node, a); for (const n of [node, ...sub]) n[a.at] += d; }
  // Only round it: its new family lined up on their parent, the parent and those further up staying put,
  // the next families of that level moved along only as far as they must (as for a branch added, see
  // addChild); its old family closed up on theirs. Nothing else in the map moves.
  lineUpNodes(branchesOf(target, way, all).sort((m, n) => middle(m, a) - middle(n, a)), a, middle(target, a), block);
  if (way === 'left') alignLeft(target, all, block, leftBut(branchesOf(target, way, all), node));
  const rest = branchesOf(old, oldWay, all).filter((k) => !moving.has(k.id)), ao = axis(oldWay);
  if (rest.length && old.id !== target.id) lineUpNodes(rest.sort((m, n) => middle(m, ao) - middle(n, ao)), ao, middle(old, ao), block);
  const ways = new Map(all.filter((k) => k.type === 'mind' && k.parent && byId.has(k.parent)).map((k) => [k.id, mindWay(k, byId.get(k.parent!)!)]));
  spreadGroups(target, all, block, ways);
  clearCousins(target, way, all, byId);
  keepMindLeftAligned(node, all, byId);
  if (oldWay === 'left') keepMindLeftAligned(old, all, byId);
  const out = new Map<string, Point & { down?: boolean; up?: boolean }>();
  for (const i of items) {
    const n = byId.get(i.id)!, x = Math.round(n.x), y = Math.round(n.y);
    if (x !== i.x || y !== i.y || !!n.down !== !!i.down || !!n.up !== !!i.up) out.set(i.id, { x, y, down: n.down, up: n.up });
  }
  return out;
}

/** Buttons and counts grow together, more slowly than the canvas. */
const controlScale = (zoom: number) => Math.max(0.5, Math.min(3, Math.sqrt(zoom)));
const buttonRadius = (zoom: number) => 9 * controlScale(zoom);

/**
 * The buttons round a selected node: "+" on its far side for a branch of its own (the node holding
 * still and its branches centred on it, so it can be clicked again and again), and once it has
 * branches, past that a chevron pointing back at it, folding them away (all that grows from them; the
 * count of what's hidden then stands there, and a click on it unfolds them, see foldBadge); "+" before
 * and after it (above and below beside its parent, left and right under it) for
 * a parallel branch; and on the side of its parent a circle with an arrow, dragged onto another node to
 * move the branch there. The central topic has "+" on all four sides: right, left, below (a branch led
 * down) and above (led up), each way with a chevron of its own, folding that way on its own.
 */
export type MindButton = 'child' | 'left' | 'down' | 'up' | 'fold' | 'above' | 'below' | 'move';
export type MindButtonAt = Point & { kind: MindButton; r: number; way?: Way };
/** A button's name among a node's: its kind, and for a chevron its way too (a central topic has one each way). */
export const buttonKey = (b: { kind: MindButton; way?: Way }): string => (b.kind === 'fold' ? `fold:${b.way}` : b.kind);

/** The ways a node's branches are folded away: a central topic's each on its own, another's all at once (its one way). */
export function foldedWays(it: Item, up: Item | undefined): Way[] {
  if (!up) return it.foldedWays ?? [];
  return it.collapsed ? [mindWay(it, up)] : [];
}

/** The ways a node has branches growing, of these items. */
export function branchWays(it: Item, items: Item[]): Way[] {
  const out = new Set<Way>();
  for (const k of items) if (k.type === 'mind' && k.parent === it.id) out.add(mindWay(k, it));
  return [...out];
}

/** What a node's folding hides, by way: its branches growing each way folded, and all that grows from them. */
export function foldedAway(it: Item, items: Item[], get: Get): Map<Way, string[]> {
  const up = it.parent ? get(it.parent) : undefined, out = new Map<Way, string[]>();
  for (const way of foldedWays(it, up)) {
    const kids = items.filter((k) => k.type === 'mind' && k.parent === it.id && (up || mindWay(k, it) === way)).map((k) => k.id);
    out.set(way, [...kids, ...descendants(kids, items)]);
  }
  return out;
}

/** The change folding a node's branches growing `way` away makes (all of them, but a central topic's), or unfolding them. */
export function folding(it: Item, way: Way, on: boolean): Partial<Item> {
  if (it.parent) return { collapsed: on || undefined };
  const rest = (it.foldedWays ?? []).filter((w) => w !== way), ways = on ? [...rest, way] : rest;
  return { foldedWays: ways.length ? ways : undefined };
}

/** The ways a central topic offers to grow branches (its "Конфигурация"): right only unless set. */
export const mindWays = (it: Item): Way[] => it.mw ?? ['right'];

/** How far a node's branches go on straight out of it before they curve: room for the ring folding them. */
export const BRANCH_STUB = 16;
// Leave a near-vertical (or horizontal) curve beyond the straight folding stub.
export const mindLevelGap = (parent: Item) => (parent.parent ? BRANCH_STUB : 0) + 8;
/** Its branches' lines' width (the ring's too). */
export const BRANCH_W = 1.125 * 1.7;

/** Branches begin at the middle of their side, inset under the central topic when it has a card. */
export function branchFrom(it: Item, way: Way): Point {
  const balloon = !it.parent && !it.mnb;
  if (upright(way)) {
    const inset = balloon ? Math.min(12, it.h / 2) : 0;
    return { x: it.x + it.w / 2, y: way === 'down' ? it.y + it.h - inset : it.y + inset };
  }
  const inset = balloon ? Math.min(24, it.w / 2) : 0;
  return { x: way === 'right' ? it.x + it.w - inset : it.x + inset, y: it.y + it.h / 2 };
}

/** The ring folding a node's branches growing `way`: halfway along their straight start (a central
 *  topic's branches aren't folded: they are the map). */
export function branchBase(it: Item, way: Way): Point {
  // (2 further out than halfway along it.)
  const p = branchFrom(it, way), d = BRANCH_STUB / 2 + 2;
  return way === 'right' ? { ...p, x: p.x + d } : way === 'left' ? { ...p, x: p.x - d } : { ...p, y: way === 'down' ? p.y + d : p.y - d };
}

/** The ring folding a node's branches growing one way: where they leave it, its radius as a button's,
 *  in screen pixels whatever the zoom. */
export const ringRadius = (zoom: number, touch = false): number => touch ? 8 / zoom : Math.min(7 / zoom, 10);

/** A point `off` screen pixels out from a node's side facing `way`, halfway along it. */
function spot(it: Item, way: Way, off: number, zoom: number): Point {
  const d = off / zoom;
  if (upright(way)) return { x: it.x + it.w / 2, y: way === 'down' ? it.y + it.h + d : it.y - d };
  return { x: way === 'right' ? it.x + it.w + d : it.x - d, y: it.y + it.h / 2 };
}

/** Where each of a node's buttons is and its radius, in board coordinates. */
export function mindButtons(it: Item, get: Get, zoom: number): MindButtonAt[] {
  const up = it.parent ? get(it.parent) : undefined;
  const radius = buttonRadius(zoom), gap = 2 + radius;
  const off = gap / zoom, r = radius / zoom, cx = it.x + it.w / 2, cy = it.y + it.h / 2;
  // The "+" for a branch growing that way (folded by the ring where the branches leave it, see foldRing).
  const own = (kind: MindButton, way: Way): MindButtonAt[] => [{ kind, ...spot(it, way, gap, zoom), r }];
  // A central topic's: only the ways it's set to grow (see mindWays).
  if (!up) {
    const on = mindWays(it), kinds: Record<Way, MindButton> = { right: 'child', left: 'left', down: 'down', up: 'up' };
    return (['right', 'left', 'down', 'up'] as const).filter((w) => on.includes(w)).flatMap((w) => own(kinds[w], w));
  }
  // Another's, as a table's: a branch the way it grows, and the one after it beside (under it, or right
  // of it in a column led down or up); it's moved to another family by being dragged (see nearestFamily).
  const way = mindWay(it, up);
  return [...own('child', way), upright(way) ? { kind: 'below', x: it.x + it.w + off, y: cy, r } : { kind: 'below', x: cx, y: it.y + it.h + off, r }];
}

// Slide the badge past the plus, leaving four screen pixels between them.
export function foldBadge(it: Item, way: Way, zoom: number, count: number, out = 0): Point & { w: number; h: number } {
  const scale = controlScale(zoom);
  const w = Math.max(18, String(count).length * 6 + 10) * scale, h = 18 * scale;
  const along = upright(way) ? h : w;
  const off = 4 + along / 2 + (2 * buttonRadius(zoom) + 2) * out;
  return { ...spot(it, way, off, zoom), w: w / zoom, h: h / zoom };
}

/** The connecting branch from a parent to a child: from the parent's facing side to the child's,
 *  leaving and arriving level (or, under or over it, upright). */
export function branchCurve(parent: Item, child: Item, edges?: Map<string, number>): [Point, Point, Point, Point] {
  // A descendant keeps a short straight stretch for the folding control.
  const way = mindWay(child, parent), from = branchFrom(parent, way), stub = parent.parent ? BRANCH_STUB : 0;
  if (way === 'up' || way === 'down') {
    const b = { x: child.x + child.w / 2, y: way === 'up' ? child.y + child.h : child.y };
    const dir = way === 'up' ? -1 : 1;
    const a = { ...from, y: from.y + dir * Math.min(stub, Math.max(0, dir * (b.y - from.y) - 1)) };
    const dy = (b.y - a.y) / 2;
    return [a, { x: a.x, y: a.y + dy }, { x: b.x, y: b.y - dy }, b];
  }
  // To the left, the curve arrives at the shared edge of the row (see branchEdges).
  // Old compressed maps can have a shared left-column edge beyond the parent.
  const edge = Math.min(edges?.get(child.id) ?? child.x + child.w, parent.x - mindLevelGap(parent));
  const b = { x: way === 'right' ? child.x : Math.max(child.x + child.w, edge), y: child.y + child.h / 2 };
  const dir = way === 'right' ? 1 : -1;
  const a = { ...from, x: from.x + dir * Math.min(stub, Math.max(0, dir * (b.x - from.x) - 1)) };
  const dx = (b.x - a.x) / 2;
  return [a, { x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }, b];
}

/** Each node beside its parent's unseen right edge: that of the widest of the row it stands in (its
 *  parent's branches that side), the left edges of the row being level. Branches curve from and to it,
 *  all alike, going on straight to the node's own edge short of it, so they keep together as a sheaf:
 *  on the left, in to it from the parent (on the right, they leave each node's own edge, see branchCurve). */
export function branchEdges(items: Item[], get: Get): Map<string, number> {
  const rows = new Map<string, Item[]>();
  for (const it of items) {
    const up = it.type === 'mind' && it.parent ? get(it.parent) : undefined;
    if (!up || it.down || it.up) continue;
    const key = `${up.id}:${mindWay(it, up)}`;
    rows.set(key, [...(rows.get(key) ?? []), it]);
  }
  const out = new Map<string, number>();
  for (const row of rows.values()) { const r = Math.max(...row.map((k) => k.x + k.w)); for (const k of row) out.set(k.id, r); }
  return out;
}

/** The node a branch dragged about would hang from now: the one whose family (where a branch of it would
 *  go, or those it has) its node is nearest to, but in the branch itself; and only one on the side it grows
 *  from (`way`, as it grew before: right of its parent, one left of it), its line not through it. */
export function nearestFamily(id: string, items: Item[], way: Way = 'right'): string | null {
  const it = items.find((i) => i.id === id);
  if (!it?.parent) return null;
  const away = new Set([id, ...descendants([id], items)]), c = { x: it.x + it.w / 2, y: it.y + it.h / 2 };
  const kids = new Map<string, Item[]>();
  for (const k of items) if (k.type === 'mind' && k.parent && !away.has(k.id)) kids.set(k.parent, [...(kids.get(k.parent) ?? []), k]);
  let best: string | null = null, near = Infinity;
  const beyond = (p: Item) => (way === 'right' ? p.x + p.w <= it.x : way === 'left' ? p.x >= it.x + it.w : way === 'down' ? p.y + p.h <= it.y : p.y >= it.y + it.h);
  for (const p of items) {
    if (p.type !== 'mind' || away.has(p.id) || p.host || !beyond(p)) continue;
    // Where a branch of it would go that way.
    const spot = way === 'right' ? { x: p.x + p.w + MIND_GAP_X + it.w / 2, y: p.y + p.h / 2 } : way === 'left' ? { x: p.x - MIND_GAP_X - it.w / 2, y: p.y + p.h / 2 }
      : { x: p.x + p.w / 2, y: way === 'down' ? p.y + p.h + MIND_GAP_DOWN + it.h / 2 : p.y - MIND_GAP_DOWN - it.h / 2 };
    let d = Math.hypot(c.x - spot.x, c.y - spot.y);
    for (const k of kids.get(p.id) ?? []) d = Math.min(d, Math.hypot(c.x - k.x - k.w / 2, c.y - k.y - k.h / 2));
    if (d < near) { near = d; best = p.id; }
  }
  return best;
}
