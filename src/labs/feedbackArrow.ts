import type { Point } from '../canvas/geometry';
import type { Editor } from '../editor/editor';
import { cardLayout } from '../model/card';
import type { Item } from '../model/types';
import { fitNewItem } from './fitNewItem';

/** Put the visible card edge at the tail, keeping the other axis in view. */
function cardCenter(ed: Editor, tail: Point, tip: Point, shape: Item): Point {
  const dx = tip.x - tail.x, dy = tip.y - tail.y;
  const gap = 6 / ed.cam.z;
  const a = ed.viewRect(), b = { x: a.x + a.w, y: a.y + a.h };
  const w = shape.w / 2, h = shape.h / 2;
  const x = Math.max(a.x + w + gap, Math.min(tail.x, b.x - w - gap));
  const y = Math.max(a.y + h + gap, Math.min(tail.y, b.y - h - gap));
  const horizontal = { x: tail.x - (dx >= 0 ? 1 : -1) * (w + gap), y };
  const vertical = { x, y: tail.y - (dy >= 0 ? 1 : -1) * (h + gap) };
  const shiftX = Math.max(0, a.x + w - horizontal.x) - Math.max(0, horizontal.x + w - b.x);
  const shiftY = Math.max(0, a.y + h - vertical.y) - Math.max(0, vertical.y + h - b.y);
  const alongX = Math.abs(shiftX) === Math.abs(shiftY) ? Math.abs(dx) >= Math.abs(dy) : Math.abs(shiftX) < Math.abs(shiftY);
  // In a corner both placements can be offscreen. Reveal the nearer one for typing.
  if (shiftX && shiftY && a.w >= shape.w && a.h >= shape.h) {
    ed.centerOn({ x: a.x + a.w / 2 - (alongX ? shiftX : 0), y: a.y + a.h / 2 - (alongX ? 0 : shiftY) });
  }
  return alongX ? horizontal : vertical;
}

export function addFeedbackArrow(ed: Editor, line: Item, tail: Point, tip: Point) {
  const layout = cardLayout('', '#FFFFFF');
  const shape = layout.parts.find(part => part.type === 'rect')!;
  shape.fo = .7;
  const card = ed.newCard(cardCenter(ed, tail, tip, shape), layout);
  card.hideCardEmoji = true;
  ed.board.transact(() => {
    ed.board.add(line);
    ed.board.add(card);
    ed.settle([line.id, card.id]);
  });
  fitNewItem(ed, card);
  // Instance children normally appear on the next microtask. Focus the actual text child now.
  ed.syncNow();
  const parts = ed.cardParts(ed.board.get(card.id));
  if (parts) ed.startEditing(parts.text.id, null, 'end');
}
