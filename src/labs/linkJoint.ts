import type { Editor } from '../editor/editor';
import { uid, type Item, type Link } from '../model/types';
import { center, linkHandles, linkShape, pathMiddle, nearestSide, type Point } from '../canvas/geometry';
import { isLocked } from './labs';
import { mindJoints } from '../model/mindLinks';
import { itemTextHeight } from '../canvas/text';
import { linkWidth } from '../canvas/renderer';

/**
 * "Узел на линии": with a line picked, a text, sticker, shape, emoji or task dragged onto one of its middle
 * circles stands in the line's middle there and becomes a part of it: the line is two then, from its
 * start to it and from it to its end (each with its middle circle), stopping 3 short of it either side
 * (see linkShape), and moving it moves the line. Dragged with Cmd (Ctrl) held, it comes out again.
 */

/** What can be put into a line: those, and the game stickers (pictures). */
const JOINABLE = new Set(['text', 'sticky', 'rect', 'ellipse', 'polygon', 'emoji', 'icon', 'task']);
const joinable = (it: Item) => JOINABLE.has(it.type) || (it.type === 'image' && !!it.doodle);
/** A middle circle's radius on the screen, and that of the one taken: what's dragged takes it as soon
 *  as any of it is over that. */
const MID_R = 6, HOT_R = 10;

/** The line picked as the press began, its middles waiting for something to be dragged onto them. */
let picked: string | null = null;
/** Where the drag ended up joining, worked out before the editor lets go, done after. */
let pending: { link: string; item: string; at: number; p: Point } | null = null;

/** Whether the press is still on (the line shown as picked meanwhile, from the moment something's
 *  pressed, not only once it's moved). */
let down = false;

/** A press: the line picked, if one is, alone. */
export function notePress(ed: Editor): void {
  const ids = [...ed.selection];
  picked = ids.length === 1 && ed.board.getLink(ids[0]) ? ids[0] : null;
  down = !!picked;
}

/** Each middle circle of the line: where, and which stretch of it. */
function middles(ed: Editor, link: Link): Array<{ p: Point; at: number }> {
  const shape = linkShape(link, (id) => ed.board.get(id));
  return shape ? linkHandles(link, shape).middles : [];
}

function insertion(ed: Editor, link: Link) {
  const shape = linkShape(link, id => ed.board.get(id));
  if (!shape?.pts.length) return null;
  const { p, segment } = pathMiddle(shape.pts);
  // Smooth stretches have 16 samples each. Elbows use one segment per bend.
  const at = link.style === 'straight' || link.style === 'elbow' ? segment : Math.floor(segment / 16);
  return { p, at, route: link.style === 'elbow' ? shape.pts : undefined };
}

export function insertLineText(ed: Editor, link: Link): void {
  const spot = insertion(ed, link);
  if (!spot) return;
  ed.pickForLink = null;
  const it = ed.newItem('text', 0, 0, { text: '', ta: 'center', lineLabel: true, w: 24 });
  it.h = itemTextHeight(it);
  ed.board.beginGesture();
  ed.lineDraft = { id: it.id, link };
  ed.board.transact(() => {
    ed.board.add(it);
    joinLine(ed, link, it, spot.at, spot.p, spot.route);
  });
  ed.startEditing(it.id);
}

function accepts(link: Link, it: Item): boolean {
  return joinable(it) && !it.pt && !it.joint && it.id !== link.from && it.id !== link.to;
}

export function pickLineObject(ed: Editor, it: Item | null | undefined): boolean {
  const link = ed.pickForLink && ed.board.getLink(ed.pickForLink);
  if (!link || !it || it.type === 'frame') return false;
  if (!accepts(link, it) || isLocked(it)) return true;
  const spot = insertion(ed, link);
  if (!spot) return false;
  ed.pickForLink = null;
  ed.board.transact(() => {
    joinLine(ed, link, it, spot.at, spot.p, spot.route);
    ed.settle([it.id]);
  });
  ed.setSelection([it.id]);
  return true;
}

/** What's taken hold of (pressed, or being dragged), if it can go into the picked line (not one of
 *  its ends, nor in a line already). */
function dragged(ed: Editor): { link: Link; it: Item } | null {
  if (!picked || !down || ed.selection.size !== 1) return null;
  const link = ed.board.getLink(picked), it = ed.selectedItems()[0];
  if (!link || !it || !accepts(link, it)) return null;
  return { link, it };
}

/** The middle a box (on the board: what's dragged) is over, any of it. */
function over(ed: Editor, link: Link, b: { x: number; y: number; w: number; h: number }): { p: Point; at: number } | null {
  const r = HOT_R / ed.cam.z;
  return middles(ed, link).find((m) => {
    const dx = m.p.x - Math.max(b.x, Math.min(m.p.x, b.x + b.w)), dy = m.p.y - Math.max(b.y, Math.min(m.p.y, b.y + b.h));
    return Math.hypot(dx, dy) <= r;
  }) ?? null;
}

/** A button being dragged off the rail, with the line picked: the box of what it'd make, centred on
 *  the pointer (on the board). */
let railBox: { x: number; y: number; w: number; h: number } | null = null;
export function railOver(ed: Editor, at: Point | null, size: { w: number; h: number } | null): void {
  const was = !!railBox;
  railBox = at && size ? (() => { const c = ed.toWorld(at.x, at.y); return { x: c.x - size.w / 2, y: c.y - size.h / 2, ...size }; })() : null;
  if (was || railBox) ed.requestRender();
}

/** While dragging: the picked line in blue, as picked, and its middles as dashed circles (as thick as
 *  the line), the one under what's dragged bigger and filled. */
export function drawJoint(ctx: CanvasRenderingContext2D, ed: Editor): void {
  // Something taken hold of; or off the rail, the line picked still.
  const sel = [...ed.selection], fromRail = railBox && sel.length === 1 ? ed.board.getLink(sel[0]) : undefined;
  const d = dragged(ed) ?? (fromRail && railBox ? { link: fromRail, it: null } : null);
  if (!d) return;
  const hit = over(ed, d.link, d.it ?? railBox!), color = getComputedStyle(document.documentElement).getPropertyValue('--fmt-on-ink').trim() || '#0080FF';
  const width = linkWidth(ed.cam.z), pts = linkShape(d.link, (id) => ed.board.get(id))?.pts ?? [];
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((q, i) => { const s = ed.toScreen(q); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); });
  ctx.stroke();
  for (const m of middles(ed, d.link)) {
    const p = ed.toScreen(m.p), on = hit?.at === m.at;
    ctx.beginPath();
    // (No fill: just its dashed edge.)
    ctx.arc(p.x, p.y, on ? HOT_R : MID_R, 0, Math.PI * 2);
    ctx.setLineDash([3, 3]);
    ctx.stroke();
  }
  ctx.restore();
}

/** Letting go (before the editor does): whether it'll join, and where. */
export function beforeUp(ed: Editor): void {
  const d = dragged(ed), hit = d && over(ed, d.link, d.it);
  railOver(ed, null, null);
  pending = d && hit && ed.moving ? { link: d.link.id, item: d.it.id, at: hit.at, p: hit.p } : null;
  picked = null;
  down = false;
  ed.requestRender();
}

/** Let go (after the editor): it joins the line. */
export function afterUp(ed: Editor): void {
  if (!pending) return;
  const { link: id, item, at, p } = pending;
  pending = null;
  const link = ed.board.getLink(id), it = ed.board.get(item);
  if (link && it) joinLine(ed, link, it, at, p);
}

/** Something just made by a rail button dropped on the board, a line `linkId` picked as it was: put
 *  into the line if it was dropped on one of its middles. */
export function joinDropped(ed: Editor, linkId: string | null, it: Item | undefined): void {
  const link = linkId ? ed.board.getLink(linkId) : undefined;
  if (!link || !it || !joinable(it)) return;
  const hit = over(ed, link, it);
  if (hit) joinLine(ed, link, it, hit.at, hit.p);
}

/** Keep labels, inserted objects and manual bends between their topics as a mind map is laid out. */
export function moveMindInserts(ed: Editor, moves: Map<string, Point>): void {
  if (!moves.size) return;
  const board = ed.board, groups = new Map<string, Link[]>();
  for (const l of board.linkList()) if (l.mind) {
    const parts = groups.get(l.mind) ?? [];
    parts.push(l);
    groups.set(l.mind, parts);
  }
  const offset = (it: Item) => {
    const p = moves.get(it.id);
    return p ? { x: p.x - it.x, y: p.y - it.y } : { x: 0, y: 0 };
  };
  for (const [id, parts] of groups) {
    const child = board.get(id), parent = child?.parent ? board.get(child.parent) : undefined;
    if (!child || !parent || (!moves.has(child.id) && !moves.has(parent.id))) continue;
    const a = center(parent), b = center(child), dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
    const p = offset(parent), q = offset(child);
    if (!p.x && !p.y && !q.x && !q.y) continue;
    const delta = (at: Point): Point => {
      const t = length ? Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length)) : 0.5;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    };
    for (const jointId of mindJoints(parts, new Set([id]))) {
      const joint = board.get(jointId);
      if (!joint || moves.has(jointId)) continue;
      const d = delta(center(joint));
      moves.set(jointId, { x: Math.round(joint.x + d.x), y: Math.round(joint.y + d.y) });
    }
    for (const l of parts) if (l.via?.length) board.updateLink(l.id, { via: l.via.map((v) => {
      const d = delta(v);
      return { x: Math.round(v.x + d.x), y: Math.round(v.y + d.y) };
    }) });
  }
}

/** Things put into lines going: each line through one is made one again, as it was (from the start of
 *  the one into it to the end of the one out of it, its nodes, sides and heads theirs). The links made,
 *  to be added once they're gone (the two halves go with them). */
export function rejoined(ed: Editor, gone: Set<string>): Link[] {
  const links = ed.board.linkList(), out: Link[] = [];
  for (const id of gone) {
    if (!ed.board.get(id)?.joint) continue;
    for (const start of links.filter((l) => l.mind && l.to === id && !gone.has(l.from) && !gone.has(l.mind))) {
      let joined: Link | null = start;
      const visited = new Set<string>();
      while (joined && gone.has(joined.to) && !visited.has(joined.to)) {
        visited.add(joined.to);
        const next = links.find((l) => l.mind === start.mind && l.from === joined!.to);
        joined = next ? throughOne(joined.to, joined, next) : null;
      }
      if (joined && !gone.has(joined.to)) out.push(joined);
    }
    const into = links.filter((l) => !l.mind && l.to === id), from = links.filter((l) => !l.mind && l.from === id);
    if (into.length !== 1 || from.length !== 1) continue;
    const a = into[0], z = from[0];
    if (gone.has(a.from) || gone.has(z.to) || a.from === z.to) continue;
    const startHead = a.heads === 'start' || a.heads === 'both', endHead = z.heads === undefined || z.heads === 'both';
    const via = [...(a.via ?? []), ...(z.via ?? [])], sided = !!(a.fromSide && z.toSide);
    out.push({ id: uid(), from: a.from, to: z.to, style: a.style, color: a.color, lo: a.lo, dash: a.dash, lw: a.lw,
      ...(startHead ? { heads: endHead ? 'both' as const : 'start' as const } : endHead ? {} : { heads: 'none' as const }),
      ...(via.length && { via }), ...(sided && { fromSide: a.fromSide, toSide: z.toSide, fromAt: a.fromAt, toAt: z.toAt }) });
  }
  return out;
}

/** Dragged with Cmd (or Ctrl) held: what's in a line among `ids` (put into it, or with just two lines
 *  to it, whichever way they run) comes out of it, the two one line between their other ends, each end's
 *  arrowhead, side and nodes as they were. */
export function pullOut(ed: Editor, ids: Iterable<string>): void {
  const b = ed.board;
  for (const id of ids) {
    const it = b.get(id), touching = b.linkList().filter((l) => l.from === id || l.to === id);
    if (!it || touching.length !== 2) continue;
    const line = throughOne(id, touching[0], touching[1]);
    if (!line && touching.some((l) => l.mind)) continue;
    b.transact(() => {
      if (it.joint) b.update(id, { joint: undefined });
      if (line) { b.remove(touching.map((l) => l.id)); b.addLink(line); }
    });
  }
  ed.requestRender();
}

/** Two links meeting at `id` as one, between their other ends (none if those are the same). */
function throughOne(id: string, a: Link, z: Link): Link | null {
  if (a.mind !== z.mind) return null;
  if (a.mind && z.to === id) [a, z] = [z, a];
  if (a.mind && (a.to !== id || z.from !== id)) return null;
  // Each half from its other end to `id`: that end, its arrowhead there, its side, its nodes that way.
  const half = (l: Link) => {
    const atFrom = l.from !== id, end = atFrom ? l.from : l.to, via = l.via ?? [];
    const head = atFrom ? l.heads === 'start' || l.heads === 'both' : l.heads === undefined || l.heads === 'both';
    return { end, head, side: atFrom ? l.fromSide : l.toSide, at: atFrom ? l.fromAt : l.toAt, via: atFrom ? via : [...via].reverse() };
  };
  // The one coming in first, if one does.
  const [p, q] = a.to === id || z.from === id ? [half(a), half(z)] : [half(z), half(a)];
  if (p.end === q.end || p.end === id || q.end === id) return null;
  const via = [...p.via, ...[...q.via].reverse()], sided = !!(p.side && q.side);
  return { id: uid(), from: p.end, to: q.end, style: a.style, color: a.color, lo: a.lo, dash: a.dash, lw: a.lw,
    ...(a.mind && { mind: a.mind, mindStart: a.mindStart }),
    ...(p.head ? { heads: q.head ? 'both' as const : 'start' as const } : q.head ? {} : { heads: 'none' as const }),
    ...(via.length && { via }), ...(sided && { fromSide: p.side, toSide: q.side, fromAt: p.at, toAt: q.at }) };
}

/** Puts `it` into the line at its middle `p` on stretch `at`: the line made two, through it. */
export function joinLine(ed: Editor, link: Link, it: Item, at: number, p: Point, route?: Point[]): void {
  const b = ed.board, x = p.x - it.w / 2, y = p.y - it.h / 2, mid = { ...it, x, y };
  const a = b.get(link.from), z = b.get(link.to);
  if (!a || !z) return;
  // Menu insertion keeps the visible bends. Drag insertion still lets elbows reroute.
  const via = link.style === 'elbow' ? route?.slice(1, -1) : link.via, before = via?.slice(0, at), after = via?.slice(at);
  // The heads it had at its start and end, on the two.
  const h = link.heads, startHead = h === 'start' || h === 'both', endHead = h === undefined || h === 'both';
  const look = { style: link.style, color: link.color, lo: link.lo, dash: link.dash, lw: link.lw };
  // Pinned to its ends' sides, each meets the thing in the middle by the side facing the other end.
  const first: Link = { id: uid(), from: link.from, to: it.id, ...look, heads: startHead ? 'start' : 'none',
    ...(link.mind && { mind: link.mind, mindStart: link.mindStart }),
    ...(before?.length && { via: before }), ...(link.fromSide && { fromSide: link.fromSide, fromAt: link.fromAt, toSide: nearestSide(mid, before?.length ? before[before.length - 1] : center(a)) }) };
  const second: Link = { id: uid(), from: it.id, to: link.to, ...look, ...(endHead ? {} : { heads: 'none' as const }),
    ...(link.mind && { mind: link.mind }),
    ...(after?.length && { via: after }), ...(link.toSide && { fromSide: nearestSide(mid, after?.length ? after[0] : center(z)), toSide: link.toSide, toAt: link.toAt }) };
  if (route) {
    // Follow the segment at the cut, including when the line loops back.
    const entry = route[at], exit = route[at + 1];
    const side = Math.abs(exit.x - entry.x) > Math.abs(exit.y - entry.y)
      ? (exit.x > entry.x ? 'right' : 'left') : (exit.y > entry.y ? 'bottom' : 'top');
    first.fromSide ??= nearestSide(a, route[1]);
    first.toSide = ({ right: 'left', left: 'right', bottom: 'top', top: 'bottom' } as const)[side];
    second.fromSide = side;
    second.toSide ??= nearestSide(z, route[route.length - 2]);
  }
  b.transact(() => {
    b.update(it.id, { x, y, joint: true });
    b.remove([link.id]);
    b.addLink(first);
    b.addLink(second);
  });
  ed.requestRender();
}
