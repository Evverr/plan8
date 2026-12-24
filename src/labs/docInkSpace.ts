import type { Point } from '../canvas/geometry';
import type { Editor } from '../editor/editor';
import { uid, type Item } from '../model/types';
import { canDrawIn } from './docInk';
import { slotOf, withObjectBeforeLine, withoutObject } from './docObjects';
import { DOC_LINE, docLines, lineSpan, OBJ_GAP, pageShown, previewDocObject, textArea } from './docPage';
import { trackDocMarks } from '../model/docMarks';
import { isLocked } from './labs';

export interface InkSpace {
  type: 'inkSpace';
  doc: Item;
  page: number;
  start: number;
  original?: Item;
  block: Item;
  min: number;
  max: number;
  guide: { x: number; y: number; w: number };
  content?: ReturnType<typeof withObjectBeforeLine>;
  preview: Item;
}

const padding = 2 * OBJ_GAP;

/** Only a press on the printed line moves it. Blank space remains available to the pen. */
export function beginInkSpace(ed: Editor, doc: Item | null | undefined, at: Point): InkSpace | null {
  if (ed.tool !== 'pen' || !canDrawIn(doc)) return null;
  const area = textArea(doc), x = doc.x + area.x, top = doc.y + area.y;
  if (at.x < x || at.x > x + area.w || at.y < top || at.y >= top + area.h) return null;
  const page = pageShown(doc), lines = docLines(doc).filter(l => l.page === page);
  const index = lines.findIndex(l => at.y < top + l.y + (l.tall ?? l.size * DOC_LINE));
  const line = lines[index];
  if (!line || line.o || line.k === 'hr' || at.y < top + line.y) return null;
  const text = (doc.text ?? '').slice(line.s, line.e);
  if (!text.trim()) return null;
  const span = lineSpan(doc, line, line.s + text.length - text.trimStart().length, line.s + text.trimEnd().length);
  if (at.x < span.x || at.x > span.x + span.w) return null;
  const above = lines[index - 1];
  const drawing = (id?: string) => {
    const it = id ? ed.board.get(id) : undefined;
    return it?.docInk && it.inDoc === doc.id && !isLocked(it) ? it : undefined;
  };
  const original = drawing(above?.o);
  const y = original ? original.y - OBJ_GAP : top + line.y;
  const max = top + area.h - y - padding;
  if (max < 1) return null;
  let min = 0;
  for (const stroke of original?.docInk ?? []) {
    for (let i = 1; i < stroke.pts.length; i += 2) min = Math.max(min, stroke.pts[i] + stroke.sw / 2);
  }
  const block: Item = original ?? { id: uid(), type: 'ink', x, y: y + OBJ_GAP, w: area.w, h: 0,
    z: ed.board.maxZ() + 1, ly: doc.ly, inDoc: doc.id, docInk: [] };
  const content = original ? undefined : withObjectBeforeLine(
    { text: doc.text ?? '', rs: doc.rs, links: doc.links }, block.id, line.s);
  return { type: 'inkSpace', doc, page, start: at.y, original, block, min, max, content, preview: doc,
    guide: { x, y: original ? y + original.h + padding : y, w: area.w } };
}

/** The draft is local. No temporary paragraphs reach undo, autosave or peers. */
export function moveInkSpace(ed: Editor, g: InkSpace, at: Point): void {
  const dy = at.y - g.start, old = g.original?.h ?? 0;
  const wanted = (g.original ? old + padding : 0) + dy;
  const h = Math.abs(dy) * ed.cam.z < 4 ? old
    : Math.min(g.max, Math.max(g.min, wanted <= padding ? 0 : wanted - padding));
  if (h === g.block.h) return;
  g.block = { ...g.block, h };
  g.guide.y = g.block.y - OBJ_GAP + (h ? h + padding : 0);
  if (h === old) g.preview = g.doc;
  else if (!h) {
    const { text, rs, links } = g.doc;
    g.preview = { ...g.doc, ...withoutObject({ text: text ?? '', rs, links }, g.block.id) };
  } else {
    g.preview = { ...g.doc, ...g.content };
    previewDocObject(g.preview, g.block);
  }
  if (g.doc.docMarks && g.preview !== g.doc) {
    g.preview.docMarks = trackDocMarks(g.doc.docMarks, g.doc.text ?? '', g.preview.text ?? '');
  }
  ed.requestRender();
}

export function inkSpaceItems(items: Item[], g: InkSpace): Item[] {
  if (g.preview === g.doc) return items;
  const result: Item[] = [];
  for (const it of items) {
    if (it.id === g.doc.id) result.push(g.preview);
    else if (it.inDoc !== g.doc.id) result.push(it);
    else {
      const slot = slotOf(g.preview, it.id);
      if (slot?.page === g.page) result.push({ ...it, x: slot.x, y: slot.y });
    }
  }
  return result;
}

export function finishInkSpace(ed: Editor, g: InkSpace): void {
  const { doc, original, block, preview } = g;
  if (preview === doc) return;
  const board = ed.board, current = board.get(doc.id);
  // Another editor may have changed this paragraph while the pen was down.
  if (!canDrawIn(current) || pageShown(current) !== g.page || current.text !== doc.text ||
    current.rs !== doc.rs || current.links !== doc.links) return;
  if (original) {
    const now = board.get(block.id);
    if (!now || now.inDoc !== doc.id || isLocked(now) || now.h !== original.h || now.docInk !== original.docInk) return;
  }
  ed.docDrawingId = block.h ? block.id : undefined;
  board.transact(() => {
    if (!block.h) board.remove([block.id]);
    else if (original) board.update(block.id, { h: block.h });
    else board.add(block);
    if (!original || !block.h) board.update(doc.id, { text: preview.text, rs: preview.rs, links: preview.links });
  });
  ed.emit();
}
