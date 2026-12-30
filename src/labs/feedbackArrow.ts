import { center, hitItem, inkNodes, type Point } from '../canvas/geometry';
import type { Editor } from '../editor/editor';
import { itemTextHeight, textContentSize } from '../canvas/text';
import { clampCardGrowth } from '../model/components';
import { cardLayout } from '../model/card';
import { INK_COLORS, INK_STRONG_SWATCHES, type Item } from '../model/types';
import { fitNewItem } from './fitNewItem';
import { heldInPlace, labOn } from './labs';
import { cancelNib, nibPoints } from './nib';
import { shapedBy } from './paths';
import { feedbackSpan } from './taperedArrow';

export const FEEDBACK_RED = '#E9393F';
export const FEEDBACK_SWATCHES: Array<[string, string]> = INK_STRONG_SWATCHES.map(pair =>
  pair[0] === 'gray' ? [FEEDBACK_RED, FEEDBACK_RED] : pair);

// Ink and shape outlines use different keys, especially for the light row.
const feedbackStroke = (color: string) => INK_COLORS[color] ?? color;

export function syncFeedbackStroke(ed: Editor, line: Item, color: string) {
  if (!line.feedbackCard) return;
  const card = ed.cardParts(ed.board.get(line.feedbackCard));
  if (card) ed.updateAppearance(card.shape, { sc: feedbackStroke(color) });
}

const about = (p: Point, pivot: Point, k: number) => ({
  x: pivot.x + (p.x - pivot.x) * k, y: pivot.y + (p.y - pivot.y) * k,
});

export function feedbackPort(direction: Point, shape: Pick<Item, 'w' | 'h'>) {
  const step = Math.PI / 4, angle = Math.round(Math.atan2(direction.y, direction.x) / step) * step;
  return {
    x: Math.round(Math.cos(angle)) * Math.max(0, shape.w / 2 - 12),
    y: Math.round(Math.sin(angle)) * Math.max(0, shape.h / 2 - 12),
  };
}

function arrowBox(tail: Point, tip: Point, arrowScale: number) {
  return { arrowScale, ...shapedBy({ type: 'ink', shapeLine: 'arrow', w: 1, sw: 0, arrowScale },
    [tail, tip].map(p => ({ p, i: p, o: p }))) };
}

export function addFeedbackArrow(ed: Editor, line: Item, start: Point, tip: Point) {
  const layout = cardLayout('', '#FFFFFF');
  const shape = layout.parts.find(part => part.type === 'rect')!;
  const text = layout.parts.find(part => part.type === 'text')!;
  // Callouts keep 60% of the regular card's insets and use both sides for text.
  const inset = (px: number) => Math.round(px * .6);
  const side = inset(text.x - shape.x), top = inset(text.y - shape.y);
  const bottom = inset(shape.y + shape.h - text.y - text.h);
  text.x = shape.x + side;
  text.y = shape.y + top;
  text.w = shape.w - 2 * side;
  text.h = shape.h - top - bottom;
  // The whole callout face is a text target, including the right-hand inset.
  layout.parts = [shape, text];
  layout.frame.members = [shape.id, text.id];
  shape.fo = .7;
  shape.sc = feedbackStroke(line.color ?? FEEDBACK_RED);
  shape.so = .4;
  shape.sw = 2;
  const zoom = labOn('fixedFeedback') ? ed.cam.z : 1;
  const { tail, scale } = feedbackSpan(about(start, tip, zoom), tip);
  const port = feedbackPort({ x: tip.x - tail.x, y: tip.y - tail.y }, shape);
  const card = ed.newCard({ x: tail.x - port.x, y: tail.y - port.y }, layout);
  card.z = line.z + 1;
  Object.assign(line, arrowBox(tail, tip, scale), { feedbackCard: card.id });
  ed.board.transact(() => {
    ed.board.add(line);
    ed.board.add(card);
    ed.settle([line.id, card.id]);
  });
  if (!labOn('fixedFeedback')) fitNewItem(ed, card);
  ed.syncNow();
  const parts = ed.cardParts(ed.board.get(card.id));
  if (!parts) return;
  // Reveal the card at the edge of the viewport without changing its port or zoom.
  const a = ed.viewRect(), c = about(center(card), tip, 1 / zoom);
  const dx = Math.max(0, (a.w - shape.w / zoom) / 2), dy = Math.max(0, (a.h - shape.h / zoom) / 2);
  const v = center(a), x = Math.min(c.x + dx, Math.max(c.x - dx, v.x)), y = Math.min(c.y + dy, Math.max(c.y - dy, v.y));
  if (x !== v.x || y !== v.y) ed.centerOn({ x, y });
  ed.startEditing(parts.text.id, null, 'end');
}

// The shared board always stores the 100% geometry. A local camera change must
// never move a collaborator's annotation, or create a history entry.
export function feedbackView(items: Item[], lines: Item[], zoom: number, draft?: Item) {
  const byId = new Map<string, Item>(), cards = new Map<string, Item>();
  const anchors = new Map<string, Point>();
  for (const line of lines) {
    if (!line.feedbackCard || line.pts?.length !== 4) continue;
    cards.set(line.feedbackCard, line);
    const tip = inkNodes(line)[1].p;
    anchors.set(line.id, tip);
    anchors.set(line.feedbackCard, tip);
  }
  const host = draft?.host && items.find(i => i.id === draft.host);
  const fit = host && draft && feedbackFit(host, cards.get(host.id), draft);
  const k = 1 / zoom;
  const shown = !lines.length || (k === 1 && !fit) ? items : items.map(it => {
    const tip = anchors.get(it.host ?? it.id);
    if (!tip) return it;
    if (host && fit && (it.host ?? it.id) === host.id) {
      const { dx, dy, dw, dh, grow } = fit;
      it = { ...it, x: it.x + dx, y: it.y + dy, w: it.w + dw, h: it.h + dh };
      if (it.id === host.id) {
        it.grow = grow;
        if (it.constraintBox) it.constraintBox = { ...it.constraintBox, w: it.constraintBox.w + dw, h: it.constraintBox.h + dh };
      }
    }
    const v = { ...it, ...about(it, tip, k), w: it.w * k, h: it.h * k };
    if (it.rad) v.rad = it.rad * k;
    if (it.sw) v.sw = it.sw * k;
    if (it.fs) v.fs = it.fs * k;
    if (it.rs) v.rs = it.rs.map(r => r.fs ? { ...r, fs: r.fs * k } : r);
    const b = it.constraintBox;
    if (b) v.constraintBox = { x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k };
    // Some tools ask for instance bounds with the unprojected board list.
    if (it.inst && !b) {
      const face = it.objectLayout?.parts.find(part => part.type === 'rect');
      if (face) v.constraintBox = { x: face.x * k, y: face.y * k, w: (face.w + (it.grow?.w ?? 0)) * k, h: (face.h + (it.grow?.h ?? 0)) * k };
    }
    byId.set(it.id, v);
    return v;
  });
  return { shown, byId, cards, anchors, zoom, items, draft };
}

export function feedbackTipAt(ed: Editor, w: Point) {
  if (!(ed.feedbackArrow || ed.tool === 'select') || ed.spaceDown) return;
  const { cards, anchors } = ed.feedbackView();
  let id: string | undefined;
  for (const [card, line] of cards) {
    const tip = anchors.get(line.id)!;
    if (Math.hypot(w.x - tip.x, w.y - tip.y) <= ed.reach(10) && ed.board.get(card)
        && !heldInPlace(line, ed.board.list()) && !heldInPlace(ed.board.get(card), ed.board.list())) id = line.id;
  }
  return id;
}

export type FeedbackDrag = {
  type: 'feedback'; start: Point; line: Item; card: Item; part: 'tip' | 'card' | 'arrow'; moved: boolean;
  switchCard?: boolean;
};

export function pressFeedback(ed: Editor, e: PointerEvent, textHost?: string) {
  if (e.button || ed.spaceDown || ed.pointers.size || !ed.canvas
      || !(ed.feedbackArrow || ed.tool === 'select')) return;
  const view = ed.feedbackView();
  if (!view.cards.size) return;
  const sp = ed.local(e), w = ed.toWorld(sp.x, sp.y);
  const tip = textHost ? undefined : feedbackTipAt(ed, w);
  if (!tip && !textHost && !ed.feedbackArrow && !ed.editingId) return;
  const hit = textHost || tip ? null : hitItem(view.shown, w, ed.cam.z);
  const line = tip ? ed.board.get(tip) : view.cards.get(textHost ?? hit?.feedbackCard ?? hit?.host ?? hit?.id ?? '');
  const card = line?.feedbackCard && ed.board.get(line.feedbackCard);
  if (!line || !card) return;
  const part = tip ? 'tip' : hit?.feedbackCard ? 'arrow' : 'card';
  // A different card gets the usual select/drag/double-click path after the draft is committed.
  if (part === 'card' && !ed.feedbackArrow && ed.editingId && ed.board.get(ed.editingId)?.host !== card.id) return;
  const overCard = part === 'card' && ed.feedbackArrow;
  if (overCard && nibPoints()) cancelNib(ed);
  if (e.shiftKey || e.altKey || heldInPlace(card, ed.board.list()) || heldInPlace(line, ed.board.list())) return overCard;
  if (ed.editingId && ed.board.get(ed.editingId)?.host !== card.id) ed.stopEditing();
  if (!textHost) e.preventDefault();
  ed.canvas.setPointerCapture(e.pointerId);
  ed.pointers.set(e.pointerId, sp);
  ed.gesture = { type: 'feedback', line, card, part, start: w, moved: false };
  return true;
}

export function tapFeedbackCard(ed: Editor, g: FeedbackDrag, e: PointerEvent) {
  if (!ed.feedbackArrow || g.part !== 'card' || ed.editingId || e.type !== 'pointerup') return;
  const now = performance.now(), last = ed.lastTap, at = ed.local(e);
  if (last.id === g.card.id && last.at && last.pointer === e.pointerType && now - last.t < 380
      && Math.hypot(last.at.x - at.x, last.at.y - at.y) < (ed.byFinger ? 16 : 8)) {
    ed.lastTap = { id: '', t: 0 };
    const card = ed.cardParts(ed.board.get(g.card.id));
    if (card) ed.startEditing(card.text.id, null, 'all');
  } else ed.lastTap = { id: g.card.id, t: now, at, pointer: e.pointerType };
}

export function moveFeedback(ed: Editor, g: FeedbackDrag, w: Point) {
  const dx = w.x - g.start.x, dy = w.y - g.start.y;
  if (!g.moved) {
    if (Math.hypot(dx, dy) * ed.cam.z < 3) return;
    ed.lastTap = { id: '', t: 0 };
    if (g.part !== 'card' && ed.editingId) {
      // Committing fits and repositions the card. Drag from its new bounds.
      ed.stopEditing();
      const fitted = ed.board.get(g.card.id);
      if (!fitted) return;
      g.card = fitted;
    }
    if (g.part === 'arrow' || (g.part === 'card' && !ed.editingId && !ed.feedbackArrow)) ed.setNudged(true);
    ed.board.beginGesture();
    g.moved = true;
  }
  const { card, line } = g;
  if (g.part === 'arrow') {
    // Translating the pivot and the card equally preserves the original port at any zoom.
    ed.board.transact(() => {
      for (const it of [line, card]) ed.board.update(it.id, { x: it.x + dx, y: it.y + dy });
    });
    return;
  }
  const old = inkNodes(line)[1].p, z = ed.feedbackView().zoom;
  const tip = g.part === 'tip' ? { x: old.x + dx, y: old.y + dy } : old;
  // When the pivot moves the inverse zoom offset keeps the card stationary.
  // When the card moves its screen displacement is measured at 100%.
  const k = g.part === 'tip' ? 1 - z : z;
  placeFeedback(ed, line, card, { x: card.x + dx * k, y: card.y + dy * k }, tip);
}

/** Move the tail to the nearest compass port, keeping the tip on the marked detail. */
export function placeFeedback(ed: Editor, line: Item, card: Item, pos: Point, tip: Point, grow = card.grow) {
  const face = card.objectLayout?.parts.find(p => p.type === 'rect');
  if (!face) return;
  const w = face.w + (grow?.w ?? 0), h = face.h + (grow?.h ?? 0);
  const cx = pos.x + face.x + w / 2, cy = pos.y + face.y + h / 2;
  const port = feedbackPort({ x: tip.x - cx, y: tip.y - cy }, { w, h });
  const { tail, scale } = feedbackSpan({ x: cx + port.x, y: cy + port.y }, tip);
  ed.board.transact(() => {
    ed.board.update(card.id, { x: pos.x, y: pos.y, ...(grow !== card.grow && { grow }) });
    ed.board.update(line.id, arrowBox(tail, tip, scale));
  });
}

// Keep the attachment stationary when the text box shrinks or grows. The card's
// template already reserves its own padding above and below the editable area.
function feedbackFit(card: Item, line: Item | undefined, text: Item) {
  const parts = card.objectLayout?.parts;
  const slot = parts?.find(p => p.type === 'text');
  if (!line || !parts || !slot) return;
  const natural = textContentSize({ ...text, autoWidth: true });
  const width = Math.min(slot.w, Math.max(24, natural.w + 2));
  const grow = { w: width - slot.w, h: itemTextHeight(text, text.text, width) - slot.h };
  clampCardGrowth(grow, parts);
  const dw = grow.w - (card.grow?.w ?? 0), dh = grow.h - (card.grow?.h ?? 0);
  if (!dw && !dh) return;
  const tail = inkNodes(line)[0].p, c = center(card);
  const anchor = (offset: number) => Math.abs(offset) <= 1 ? .5 : offset > 0 ? 1 : 0;
  return { grow, dw, dh, dx: -dw * anchor(tail.x - c.x), dy: -dh * anchor(tail.y - c.y) };
}

export function fitFeedback(ed: Editor, text: Item) {
  if (text.type !== 'text' || !text.host) return;
  const card = ed.board.get(text.host);
  if (!card) return;
  const fit = feedbackFit(card, ed.feedbackView().cards.get(card.id), text);
  if (fit) ed.board.update(card.id, { grow: fit.grow, x: card.x + fit.dx, y: card.y + fit.dy });
}
