import { hitItem, nearInk, pointInRect, rectsIntersect, type Point } from '../canvas/geometry';
import type { Editor } from '../editor/editor';
import { offlineApp } from '../offline';
import type { Item } from '../model/types';
import { isLocked, labOn } from './labs';
import { documentMarks } from './docMarks';
import { docLines, OBJ_GAP, pageShown, showPage, textArea } from './docPage';
import { objMax, slotOf, spotAt, withObject, withObjectBeforeLine } from './docObjects';

export function canDrawIn(doc?: Item | null): doc is Item {
  return doc?.type === 'page' && !doc.host && !doc.inst && !doc.nt && !doc.doc && !isLocked(doc)
    && labOn('docPage') && labOn('docInk');
}

/** Embedded tables are part of the sheet for both writing tools. */
export function inkDocument(ed: Editor, hit?: Item | null) {
  const doc = hit?.type === 'table' && hit.inDoc && !isLocked(hit) ? ed.board.get(hit.inDoc) : hit;
  return canDrawIn(doc) ? doc : undefined;
}

/** A drawing owns its entire paragraph, including the blank area beside the ink.
 * Only visible paragraphs count: drawings on different pages share coordinates. */
function drawingsOn(items: Item[], doc: Item) {
  return items.filter(it => it.inDoc === doc.id && it.docInk && !isLocked(it));
}

/** Each lift of the pen saves one stroke. Only the first inserts a paragraph. */
export function appendDocInk(ed: Editor, stroke: Item): boolean {
  const pts = stroke.pts;
  if (!pts?.length || !labOn('docInk')) return false;
  const start = { x: stroke.x + pts[0], y: stroke.y + pts[1] };
  const shown = ed.shown(), hit = hitItem(shown, start, ed.cam.z), board = ed.board;
  const doc = inkDocument(ed, hit);
  if (!doc) {
    if (ed.docDrawingId) { ed.docDrawingId = undefined; ed.emit(); }
    return false;
  }
  const drawings = drawingsOn(shown, doc);
  const area = textArea(doc), top = doc.y + area.y, left = doc.x + area.x;
  const inside = drawings.find(it => start.y >= it.y && start.y <= it.y + it.h);
  // An annotation over text never adds a paragraph, even if the pen just
  // finished another drawing. Free margin notes stay on the sheet.
  const margin = stroke.x + stroke.w <= left || stroke.x >= left + area.w ||
    stroke.y + stroke.h <= top || stroke.y >= top + area.h;
  const inDrawing = inside && stroke.y >= inside.y && stroke.y + stroke.h <= inside.y + inside.h;
  // A pen stroke crossing a vertical page margin doesn't fit a paragraph. Anchor it
  // to the sheet instead of translating or shrinking the current drawing on release.
  const crossesMargin = offlineApp && !stroke.hl && hit?.type === 'page' &&
    (stroke.y < top + OBJ_GAP || stroke.y + stroke.h > top + area.h - OBJ_GAP);
  if (stroke.hl ? !inDrawing : crossesMargin || (!inside && margin)) {
    const tables = stroke.hl ? shown.filter(it => it.inDoc === doc.id && it.type === 'table' &&
      !isLocked(it) && rectsIntersect(stroke, it)) : [];
    const parts = documentMarks(doc, tables, stroke);
    board.transact(() => {
      for (const [owner, marks] of parts)
        board.update(owner.id, { docMarks: [...(owner.docMarks ?? []), ...marks] });
    });
    return true;
  }
  // Returning with the pen after typing does not require hitting an old stroke.
  // A stroke starting outside can also cross into the drawing from adjacent text.
  // A pen stroke on a cell always goes before that table, even on its last
  // row. Continue only the drawing immediately above, never a distant one.
  const table = hit?.type === 'table' ? hit : undefined;
  const lines = table ? docLines(doc) : [];
  const index = table ? lines.findIndex(l => l.o === table.id) : -1;
  const before = lines[index];
  const candidates = before ? drawings.filter(it => it.id === lines[index - 1]?.o) : drawings;
  const block = inside
    ?? candidates.find(it => it.id === ed.docDrawingId)
    ?? candidates.find(it => rectsIntersect(stroke, it));
  const full = !!block?.inkFull || stroke.x < left || stroke.x + stroke.w > left + area.w;
  const room = objMax(doc);
  if (full) room.w = doc.w;
  if (room.w <= 0 || room.h <= 0) return false;
  const spot = !block && !before && doc.text ? spotAt(doc, start.y, stroke.id) : undefined;
  const x = full ? doc.x : left, y = block?.y ?? table?.y ?? spot?.objectY ?? (top + OBJ_GAP);
  // Fit strokes crossing a margin as a whole, without flattening their ends.
  const k = Math.min(1, room.w / stroke.w, room.h / stroke.h);
  const dx = Math.max(0, Math.min(stroke.x - x, room.w - stroke.w * k));
  const remaining = doc.y + area.y + area.h - OBJ_GAP - y;
  const height = stroke.h * k <= remaining ? remaining : room.h;
  const dy = Math.max(0, Math.min(stroke.y - y, height - stroke.h * k));
  const ink = { pts: pts.map((p, i) => p * k + (i % 2 ? dy : dx)), sw: (stroke.sw ?? 2) * k,
    color: stroke.color, fo: stroke.fo, hl: stroke.hl, rawInk: stroke.rawInk };
  // The pen preview follows the pointer. Only on release, if it went above the
  // paragraph, make room by translating every stroke by the same amount.
  const shift = block ? Math.max(0, y - stroke.y) : 0;
  const h = Math.max((block?.h ?? 0) + shift, dy + stroke.h * k);
  // Even if the enlarged drawing exceeds a whole sheet, keep the paths together.
  const fit = Math.min(1, room.h / h);
  const previous = block?.docInk ?? [];
  const offset = block ? block.x - x : 0;
  const docInk = shift || offset ? previous.map(s => ({
    ...s, sw: s.sw * fit, pts: s.pts.map((v, i) => (v + (i % 2 ? shift : offset)) * fit),
  })) : [...previous];
  docInk.push(fit === 1 ? ink : { ...ink, sw: ink.sw * fit, pts: ink.pts.map(v => v * fit) });
  const id = block?.id ?? stroke.id, changed = ed.docDrawingId !== id;
  ed.docDrawingId = id;
  const wide = full ? { inkFull: true, w: room.w, x } : {};
  if (block) board.update(id, { docInk, h: h * fit, ...wide });
  else {
    const source = { text: doc.text ?? '', rs: doc.rs, links: doc.links };
    const content = before ? withObjectBeforeLine(source, id, before.s) : withObject(source, id, spot?.after ?? -1);
    board.transact(() => {
      board.add({ id, type: 'ink', x, y, w: room.w, h, z: stroke.z, ly: doc.ly, inDoc: doc.id, docInk, ...wide });
      board.update(doc.id, content);
    });
    const slot = slotOf(board.get(doc.id)!, id);
    if (slot && slot.page !== pageShown(doc)) showPage(doc.id, slot.page);
  }
  if (changed) ed.emit();
  return true;
}

export function resumeDrawing(ed: Editor, block: Item): void {
  ed.docDrawingId = block.id;
  ed.setSelection([]);
  ed.setTool('pen');
}

export function resumeDrawingAt(ed: Editor, doc: Item, at: Point): boolean {
  if (!canDrawIn(doc)) return false;
  const tol = 10 / ed.cam.z;
  const drawings = drawingsOn(ed.shown(), doc);
  const block = drawings.find(it => pointInRect(at, it))
    ?? drawings.find(it => pointInRect(at, { x: it.x - tol, y: it.y - tol, w: it.w + 2 * tol, h: it.h + 2 * tol })
      && it.docInk?.some(s => nearInk({ ...it, ...s }, at, tol)));
  if (!block) return false;
  resumeDrawing(ed, block);
  return true;
}

/** Invoked directly from a tap, so the on-screen keyboard can open with the editor. */
export function finishDocInk(ed: Editor): boolean {
  if (!ed.docDrawingId || (ed.tool !== 'pen' && ed.tool !== 'marker')) return false;
  const block = ed.board.get(ed.docDrawingId), doc = block?.inDoc ? ed.board.get(block.inDoc) : undefined;
  if (!block?.docInk || !canDrawIn(doc)) return false;
  const slot = slotOf(doc, block.id);
  if (!slot) return false;
  showPage(doc.id, slot.page);
  ed.setTool('select');
  ed.startEditing(doc.id, null, { afterDrawing: block.id });
  return true;
}
