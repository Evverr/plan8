import type { Board } from '../model/board';
import { mindJoints } from '../model/mindLinks';
import { isOrdinaryFrame, type Item, type Link } from '../model/types';
import type { Point, Rect } from '../canvas/geometry';
import { center, frameLabelHeight, fromLocal, hugsContents, instanceBounds, nearestSide, pointInRect, frameMemberIds, toLocal } from '../canvas/geometry';
import type { Scene, Theme } from '../canvas/renderer';
import { frameButtons, type FrameButton } from '../model/frame';
import { descendants, foldedAway } from '../model/mind';
import { isLocked, labOn } from '../labs/labs';
import { hideOtherSlides } from '../labs/presentation';

export function canUnframe(i: Item): boolean {
  return isOrdinaryFrame(i) && !i.slides && !isLocked(i);
}

/** An open frame cannot be squeezed directly against what it holds. */
export const FRAME_CONTENT_PAD = 10;

/** The visible bounds of a frame's contents in that frame's own unturned coordinate system. */
function frameContentBounds(frame: Item, items: Item[]): Rect | null {
  const points: Point[] = [];
  for (const it of items) {
    if (it.id === frame.id) continue;
    const label = it.fold ? 0 : frameLabelHeight(it);
    const corners = [
      { x: it.x, y: it.y - label },
      { x: it.x + it.w, y: it.y - label },
      { x: it.x + it.w, y: it.y + it.h },
      { x: it.x, y: it.y + it.h },
    ];
    points.push(...corners.map((p) => toLocal(frame, fromLocal(it, p))));
  }
  if (!points.length) return null;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Fit a format without moving the contents. Paper sizes are fixed, ratios may grow. */
export function frameFormatOptions(board: Board, frame: Item) {
  const open = frame.fold ? { ...frame, ...frame.fold, fold: undefined } : frame;
  const items = board.list();
  const held = carried(board, [open], items);
  const bounds = frameContentBounds(open, items.filter(item => held.has(item.id)));
  return (size: Pick<Item, 'w' | 'h'>, paper: boolean): Partial<Item> | null => {
    const scale = bounds ? Math.max(1, (bounds.w + 2 * FRAME_CONTENT_PAD) / size.w,
      (bounds.h + 2 * FRAME_CONTENT_PAD) / size.h) : 1;
    if (paper && scale > 1) return null;
    const w = size.w * scale, h = size.h * scale;
    // Keep the top left in place unless moving the frame is needed to retain the padding.
    const origin = (start: number, near: number, length: number, span: number) =>
      Math.max(near + length + FRAME_CONTENT_PAD - span, Math.min(start, near - FRAME_CONTENT_PAD));
    const x = bounds ? origin(open.x, bounds.x, bounds.w, w) : open.x;
    const y = bounds ? origin(open.y, bounds.y, bounds.h, h) : open.y;
    const mid = fromLocal(open, { x: x + w / 2, y: y + h / 2 });
    return { x: mid.x - w / 2, y: mid.y - h / 2, ...(frame.fold ? { fold: { w, h } } : { w, h }),
      ...(!frame.members && { members: membersOf(board, open, items) }) };
  };
}

/** Clamp a proposed ordinary-frame size so the edge being dragged leaves ten board pixels around
 * every carried item. With Alt, both opposite edges move and the fixed point is the frame's centre. */
export function clampFrameResize(frame: Item, items: Item[], proposed: { w: number; h: number }, sx: -1 | 0 | 1, sy: -1 | 0 | 1, fromCenter: boolean): { w: number; h: number } {
  const b = frameContentBounds(frame, items);
  if (!b) return proposed;
  const axis = (start: number, size: number, near: number, far: number, direction: -1 | 0 | 1, wanted: number): number => {
    if (!direction) return wanted;
    const least = fromCenter
      ? Math.max(start + size / 2 - near + FRAME_CONTENT_PAD, far + FRAME_CONTENT_PAD - (start + size / 2)) * 2
      : direction > 0 ? far + FRAME_CONTENT_PAD - start : start + size - near + FRAME_CONTENT_PAD;
    return Math.max(wanted, Math.ceil(least));
  };
  return {
    w: axis(frame.x, frame.w, b.x, b.x + b.w, sx, proposed.w),
    h: axis(frame.y, frame.h, b.y, b.y + b.h, sy, proposed.h),
  };
}

/** What a frame holds: what was put in it, or, in a frame from before frames kept a list,
 *  everything lying inside. */
export function membersOf(board: Board, f: Item, items: Item[]): string[] {
  return frameMemberIds(f, items).filter((id) => board.get(id));
}

/**
 * These items in the order they're drawn (and picked, from the top): as they're stacked, but every
 * frame under all it holds (frames in it and what those hold too), wherever it is in the stack, so a
 * frame put round things or things put into it never covers them.
 */
export function stacked(board: Board, items: Item[]): Item[] {
  const ordered = stackContents(board, items);
  // Annotations stay above all piles and layers. Keep the normal order within
  // each band, with all the tails tucked below the cards.
  if (!ordered.some(it => it.feedbackCard)) return ordered;
  const cards = new Set(ordered.flatMap(it => it.feedbackCard ? [it.feedbackCard] : []));
  const base: Item[] = [], lines: Item[] = [], notes: Item[] = [];
  for (const it of ordered) {
    if (it.type === 'emoji' && it.host && cards.has(it.host)) continue;
    if (it.feedbackCard) lines.push(it);
    else if (cards.has(it.host ?? it.id)) notes.push(it);
    else base.push(it);
  }
  return base.concat(lines, notes);
}

function stackContents(board: Board, items: Item[]): Item[] {
  if (labOn('piles')) return pileOrder(board, items);
  const frames = items.filter((i) => i.type === 'frame');
  if (!frames.length) return items;
  const rank = new Map(items.map((it, i) => [it.id, i])), held = new Map(frames.map((f) => [f.id, membersOf(board, f, items)]));
  const memo = new Map<string, number>(), on = new Set<string>();
  // A frame goes just under the lowest of what it holds, if that's lower than it is.
  const place = (id: string): number => {
    const own = rank.get(id) ?? Infinity, kids = held.get(id);
    if (!kids || on.has(id)) return own;
    if (!memo.has(id)) {
      on.add(id);
      memo.set(id, kids.reduce((r, k) => Math.min(r, place(k) - 0.5), own));
      on.delete(id);
    }
    return memo.get(id)!;
  };
  return [...items].sort((a, b) => place(a.id) - place(b.id));
}

/**
 * «Кучки» (src/labs): a frame (a kanban, a timeline) with all it holds and the header tied to it, one
 * pile: what's in it its own (the smallest frame it's in, a header its kanban's or timeline's; an
 * opened task none, staying over everything). `items` bottom to top.
 */
export function pileParents(board: Board, items: Item[]): Map<string, string> {
  const ids = new Set(items.map((i) => i.id)), out = new Map<string, string>(), area = (f: Item) => f.w * f.h;
  for (const f of items) {
    if (f.type !== 'frame') continue;
    for (const id of membersOf(board, f, items)) {
      const was = out.get(id), it = board.get(id);
      if (id === f.id || !ids.has(id) || (it?.type === 'task' && it.tv)) continue;
      if (!was || area(f) < area(board.get(was)!)) out.set(id, f.id);
    }
  }
  for (const h of items) if (h.tie && ids.has(h.tie)) out.set(h.id, h.tie);
  // (Never round in a ring: one that would be is let go.)
  for (const id of [...out.keys()]) {
    const seen = new Set([id]);
    for (let p = out.get(id); p; p = out.get(p)) { if (seen.has(p)) { out.delete(id); break; } seen.add(p); }
  }
  return out;
}

export const floatsAbove = (it: Item) => it.floatAbove ?? !!it.doodle;
export const stackLayer = (it: Item) => it.ly ?? 'base';

// Keep the slots assigned to each layer and to expanded tasks. Within a layer,
// float doodles above ordinary siblings, preserving their relative z order.
function floatDoodles(items: Item[]): Item[] {
  if (!items.some(floatsAbove)) return items;
  const groups = new Map<string, number[]>(), out = [...items];
  items.forEach((it, i) => {
    if (it.type === 'task' && it.tv) return;
    const key = stackLayer(it);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  });
  for (const slots of groups.values()) {
    let next = 0;
    for (const floating of [false, true]) {
      for (const i of slots) if (floatsAbove(items[i]) === floating) out[slots[next++]] = items[i];
    }
  }
  return out;
}

/** The items as piles are drawn (and picked, from the top): each frame, kanban or timeline with all its pile
 *  right over it, together where the lowest of it is among the rest (see pileParents). */
export function pileOrder(board: Board, items: Item[], parents = pileParents(board, items)): Item[] {
  if (!parents.size) return floatDoodles(items);
  const kids = new Map<string | null, Item[]>(), rank = new Map(items.map((it, i) => [it.id, i])), memo = new Map<string, number>();
  for (const it of items) { const p = parents.get(it.id) ?? null; kids.set(p, [...(kids.get(p) ?? []), it]); }
  const place = (it: Item): number => {
    if (!memo.has(it.id)) memo.set(it.id, (kids.get(it.id) ?? []).reduce((r, k) => Math.min(r, place(k)), rank.get(it.id)!));
    return memo.get(it.id)!;
  };
  const out: Item[] = [];
  const put = (list: Item[]) => floatDoodles([...list].sort((a, b) => place(a) - place(b) || rank.get(a.id)! - rank.get(b.id)!)).forEach((it) => { out.push(it); put(kids.get(it.id) ?? []); });
  put(kids.get(null) ?? []);
  return out;
}

/** What's in hidden piles («Скрыть объект» on a frame, kanban or timeline, «Кучки», src/labs): all they hold
 *  and their headers, not drawn nor picked (the frame itself picked as ever). */
export function pileHidden(items: Item[], get: (id: string) => Item | undefined): Set<string> {
  const out = new Set<string>();
  if (!labOn('piles')) return out;
  const hid = items.filter((i) => i.hid && (i.type === 'frame' || items.some((h) => h.tie === i.id)));
  const stack = [...hid];
  while (stack.length) {
    const f = stack.pop()!;
    const held = [...(f.members ?? []), ...items.filter((h) => h.tie === f.id).map((h) => h.id)];
    for (const id of held) {
      const it = get(id);
      if (!it || out.has(id)) continue;
      out.add(id);
      if (it.type === 'frame') stack.push(it);
    }
  }
  return out;
}

/** These items, what the frames among them hold (frames in frames too) and the branches of mind
 *  map nodes, each with where it is now. */
export function carried(board: Board, sel: Item[], items: Item[]): Map<string, Point> {
  const orig = new Map<string, Point>();
  sel.forEach((i) => orig.set(i.id, { x: i.x, y: i.y }));
  const frames = sel.filter((i) => i.type === 'frame');
  while (frames.length) {
    for (const id of membersOf(board, frames.pop()!, items)) {
      const i = board.get(id);
      if (!i || orig.has(id)) continue;
      orig.set(id, { x: i.x, y: i.y });
      if (i.type === 'frame') frames.push(i);
    }
  }
  // A mind map node brings its branches along.
  for (const id of descendants(orig.keys(), items)) {
    const i = board.get(id);
    if (i) orig.set(id, { x: i.x, y: i.y });
  }
  for (const id of mindJoints(board.linkList(), new Set(orig.keys()))) {
    const i = board.get(id);
    if (i) orig.set(id, { x: i.x, y: i.y });
  }
  return orig;
}

/** What an item hides: all a folded frame holds (frames in it, and all those hold, too), or what a mind
 *  map node's folding hides (see foldedAway). */
function hiddenBy(board: Board, f: Item, items: Item[]): string[] {
  // A component (or an instance) put away: it and all it holds.
  if ((f.comp || f.inst) && f.stowed) return [...carried(board, [f], items).keys()];
  if (f.type === 'frame') return f.fold ? [...carried(board, [f], items).keys()].filter((id) => id !== f.id) : [];
  if (f.type === 'mind' && (f.collapsed || f.foldedWays)) return [...foldedAway(f, items, (id) => board.get(id)).values()].flat();
  return [];
}

/** Whether nothing of an item shows: a line or an icon at no opacity, a shape or a sticker with no fill,
 *  outline or text to it. Not seen, it can't be taken hold of either. */
export function unseen(it: Item): boolean {
  // The scale and tray have their own paint, independent of the backing rectangle.
  if (it.webObject || it.opinion) return false;
  if (it.type === 'formula' || it.type === 'ink' || it.type === 'icon') return it.fo === 0;
  if (it.type !== 'rect' && it.type !== 'ellipse' && it.type !== 'polygon' && it.type !== 'sticky') return false;
  const noFill = it.color === 'none' || it.fo === 0, noLine = it.type === 'sticky' || it.sc === 'none' || it.so === 0;
  return noFill && noLine && (!it.text?.trim() || it.to === 0);
}

/** Of these items, everything folded frames hold and folded mind map nodes hide, and components put
 *  away with what they hold. */
export function hiddenIn(board: Board, items: Item[]): Set<string> {
  const out = new Set<string>();
  for (const f of items) {
    if (f.slides) hideOtherSlides(board, f, out);
    // The component layout keeps a 10px minimum text box. Hide that last sliver beside the emoji.
    if (f.type === 'text' && f.w <= 10 && f.host && board.get(f.host)?.objectLayout?.frame.cardTemplate) out.add(f.id);
    if (f.type === 'emoji' && f.host && board.get(f.host)?.hideCardEmoji) out.add(f.id);
    for (const id of hiddenBy(board, f, items)) out.add(id);
  }
  return out;
}

/**
 * The links as they're seen: one whose end is hidden in a folded frame goes to that frame's bar
 * instead (the outermost one in sight, for frames in frames), one to a node folded away in a mind map
 * to the folded node, and one with both ends hidden in the same place isn't seen at all.
 */
export function linksIn(board: Board, items: Item[], hidden: Set<string>): Link[] {
  const links = board.linkList().filter((l) => !l.mind ||
    (!hidden.has(l.from) && !hidden.has(l.to) && !hidden.has(l.mind) && !hidden.has(board.get(l.mind)?.parent ?? '')));
  if (!hidden.size) return links;
  const stand = new Map<string, string>();
  const offSlide = new Set<string>();
  for (const f of items) {
    if (hidden.has(f.id)) continue;
    if (f.slides) hideOtherSlides(board, f, offSlide);
    for (const id of hiddenBy(board, f, items)) stand.set(id, f.id);
  }
  // A curved link meets the bar on its side towards the other end.
  const moved = (l: Link): Link => {
    const from = stand.get(l.from) ?? l.from, to = stand.get(l.to) ?? l.to, a = board.get(from), b = board.get(to);
    if (!l.fromSide || !l.toSide || !a || !b) return { ...l, from, to };
    return { ...l, from, to, fromSide: from !== l.from ? nearestSide(a, center(b)) : l.fromSide, toSide: to !== l.to ? nearestSide(b, center(a)) : l.toSide };
  };
  return links.map((l) => (stand.has(l.from) || stand.has(l.to) ? moved(l) : l)).filter((l) =>
    l.from !== l.to && !offSlide.has(l.from) && !offSlide.has(l.to));
}

/** The frame button under the point, of the topmost frame among these that has one there; `pad`
 *  widens each button's reach. */
export function frameButtonAt(items: Item[], w: Point, pad: number): { id: string; kind: FrameButton } | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.type !== 'frame') continue;
    const p = toLocal(it, w);
    const onTimeline = items.some((f) => !!f.tl && f.members?.includes(it.id));
    const b = frameButtons(it, onTimeline).find((b) => pointInRect(p, { x: b.x - pad, y: b.y - pad, w: b.s + pad * 2, h: b.s + pad * 2 }));
    if (b) return { id: it.id, kind: b.kind };
  }
  return null;
}

// Kanbans and timelines also use the frame model, but remain valid containers.
type ContainerKind = 'frame' | 'component';
function kindOf(it: Item): ContainerKind | undefined {
  if (it.type !== 'frame') return undefined;
  if (it.comp || it.inst) return 'component';
  return it.kb || it.tl || it.slides ? undefined : 'frame';
}

// An instance and its original have the same nesting limits, wherever the
// original is stored. Follow intervening frames, but never count generated parts.
function componentId(it: Item): string | undefined {
  if (it.host) return;
  return it.comp ? it.id : it.inst?.startsWith('@') ? undefined : it.inst;
}

export function componentAbove(board: Board, parents: Map<string, string>, id?: string): string | undefined {
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const it = board.get(id);
    if (it?.comp) return id;
    id = parents.get(id);
  }
}

function componentLevels(board: Board, parents: Map<string, string>, items: Item[]) {
  const inner = new Set<string>(), outer = new Set<string>();
  for (const it of items) {
    const child = componentId(it);
    if (!child) continue;
    const owner = componentAbove(board, parents, parents.get(it.id));
    if (owner) { outer.add(owner); inner.add(child); }
  }
  return { inner, outer };
}

function ancestorsAllow(board: Board, parents: Map<string, string>, id: string | undefined, kinds: Set<ContainerKind>,
  components: Set<string>, items: Item[]): boolean {
  const seen = new Set<string>();
  while (id) {
    if (seen.has(id)) return false;
    seen.add(id);
    const item = board.get(id);
    const kind = item && kindOf(item);
    if (kind === 'frame' && kinds.has(kind)) return false;
    if (item?.comp && components.size) {
      const { inner, outer } = componentLevels(board, parents, items);
      if (inner.has(id) || components.has(id) || [...components].some(c => outer.has(c))) return false;
    }
    id = parents.get(id);
  }
  return true;
}

/** Check both the selection's contents and the containers it already belongs to. */
export function canWrap(board: Board, selected: Item[], kind: ContainerKind): boolean {
  if (!selected.length) return false;
  const items = board.list(), parents = pileParents(board, items), held = carried(board, selected, items);
  if (kind === 'component') {
    // A new component can go above a leaf or below a root, never between them.
    if (selected.some(i => i.host || i.stowed)) return false;
    const owners = new Set(selected.map(i => componentAbove(board, parents, parents.get(i.id))));
    if (owners.size > 1) return false;
    const owner = [...owners][0], { inner, outer } = componentLevels(board, parents, items);
    if (owner && inner.has(owner)) return false;
    for (const id of held.keys()) {
      const it = board.get(id), child = it && componentId(it);
      if (child && (owner || outer.has(child))) return false;
    }
    return true;
  }
  const kinds = new Set([kind]), components = new Set<string>();
  for (const id of held.keys()) {
    const it = board.get(id);
    if (it && (kindOf(it) === kind || !ancestorsAllow(board, parents, it.host ?? parents.get(id), kinds, components, items))) return false;
  }
  return true;
}

/** Drawing a frame inside another, or around one, would create a nested frame. */
export function overlapsFrame(candidate: Item, visible: Item[]): boolean {
  return visible.some(f => f.id !== candidate.id && kindOf(f) === 'frame' && !f.fold &&
    (f.w * f.h >= candidate.w * candidate.h
      ? pointInRect(toLocal(f, center(candidate)), f)
      : pointInRect(toLocal(candidate, center(f)), candidate)));
}

/**
 * The frames' lists after putting each of these items in the innermost frame its middle lies in, or
 * taking it out of frames when it lies in none (`fresh`, a frame just made, starts empty): the new
 * list of each frame that changes. Only this puts things in frames: an item that merely ends up under
 * a frame (a frame put around others, or dragged over it) stays out until it's moved or made there.
 */
export function settled(board: Board, ids: Iterable<string>, fresh?: string, componentBoxes?: ReadonlyMap<string, Rect>): Map<string, string[]> {
  // Worked out on one look at the board (it reads back stale within a change).
  const items = board.list(), frames = items.filter((f) => f.type === 'frame');
  const held = new Map(frames.map((f) => [f.id, f.id === fresh ? [] : membersOf(board, f, items)]));
  // Out of sight (a component put away, what it holds, a folded frame's): takes nothing in, loses nothing,
  // or what's let go over the place it stood would go out of sight with it.
  const away = hiddenIn(board, items);
  // A locked frame acts as a background. Freeze its existing tree, including any
  // containers inside it. Never infer new children from overlap while locked.
  const frozen = new Set(frames.filter(f => isOrdinaryFrame(f) && isLocked(f)).map(f => f.id));
  for (const id of frozen) {
    for (const child of board.get(id)?.members ?? []) frozen.add(child);
  }
  let parents: Map<string, string> | undefined;
  const changed = new Set<string>();
  const area = (r: Rect) => r.w * r.h;
  const zone = (f: Item) => componentBoxes?.get(f.id) ?? f;
  for (const id of ids) {
    const it = board.get(id);
    // Mind map branches go wherever their node goes, what's in an instance where its component has it.
    if (!it || frozen.has(id) || it.host || (it.type === 'mind' && it.parent) || it.slides) continue;
    const moving = componentBoxes && hugsContents(it) ? instanceBounds(it, items) : it;
    const c = center(moving);
    const inside = it.type === 'frame' ? new Set(carried(board, [it], items).keys()) : new Set([id]);
    const kinds = new Set<ContainerKind>(), components = new Set<string>();
    if (it.type === 'frame') {
      for (const child of inside) {
        const item = board.get(child), kind = item && kindOf(item);
        if (kind) kinds.add(kind);
        const childId = item && componentId(item);
        if (childId) components.add(childId);
      }
    }
    const target = frames
      .filter(f => {
        if (f.fold || f.inst || frozen.has(f.id) || away.has(f.id) || inside.has(f.id)) return false;
        const rect = zone(f);
        if (rect === f) return pointInRect(toLocal(f, center(it)), f) && (it.type !== 'frame' || area(f) > area(it));
        return pointInRect(c, rect) && (it.type !== 'frame' || area(rect) > area(moving) || held.get(f.id)!.includes(id));
      })
      .sort((a, b) => area(zone(a)) - area(zone(b)) ||
        (componentBoxes && a.comp && b.comp ? Number(held.get(b.id)!.includes(id)) - Number(held.get(a.id)!.includes(id)) : 0))[0];
    // A forbidden drop inside the child must not silently attach to its parent.
    const home = target && (!kinds.size || held.get(target.id)!.includes(id) ||
      ancestorsAllow(board, parents ??= pileParents(board, items), target.id, kinds, components, items)) ? target : undefined;
    if (parents && it.type === 'frame') {
      if (home) parents.set(id, home.id);
      else parents.delete(id);
    }
    for (const f of frames) {
      if (away.has(f.id)) continue;
      const list = held.get(f.id)!, has = list.includes(id);
      if (f === home && (!has || !f.members)) { held.set(f.id, has ? list : [...list, id]); changed.add(f.id); }
      else if (f !== home && has) { held.set(f.id, list.filter((m) => m !== id)); changed.add(f.id); }
    }
  }
  if (fresh) changed.add(fresh);
  return new Map([...changed].map((f) => [f, held.get(f)!]));
}

/**
 * What the look into a folded frame shows: the frame as it is unfolded, with what it holds, fitted
 * into a w × h view with `pad` round it.
 */
export function peekView(board: Board, id: string, theme: Theme, w: number, h: number, dpr: number, pad: number, padY = pad, slide?: ReadonlySet<string>): Scene | null {
  const f = board.get(id);
  if (f?.type !== 'frame') return null;
  const items = board.list(), held = slide ?? carried(board, [f], items);
  const open: Item = { ...f, ...(f.fold ?? {}), fold: undefined, text: '' };
  // Frames inside it, folded or not, are shown as they are; what they hold stays hidden if folded.
  const inner = hiddenIn(board, items.filter((i) => held.has(i.id) && i.id !== f.id));
  // (What it holds alone, not the frame itself.)
  const shown = stacked(board, items.filter((i) => held.has(i.id) && i.id !== f.id && !inner.has(i.id)));
  const ids = new Set(shown.map((i) => i.id));
  const z = Math.min((w - pad * 2) / open.w, (h - padY * 2) / open.h);
  return {
    items: shown,
    links: board.linkList().filter((l) => ids.has(l.from) && ids.has(l.to)),
    get: (k) => (k === id ? open : board.get(k)),
    cam: { x: (w - open.w * z) / 2 - open.x * z, y: (h - open.h * z) / 2 - open.y * z, z },
    theme, width: w, height: h, dpr,
    selection: new Set(), editingId: null, marquee: null, linkPreview: null, peers: [], showHandle: false, byFinger: false,
    hotDot: null, hotPlus: null, plusFade: 0, mindMove: null, tableLines: [], editingCell: null, guides: [], pickedCells: null, stroke: null,
  };
}
