import { uid, type Item } from '../model/types';
import type { Board } from '../model/board';
import { paraAt, setPara, type TextLink, type TextRun } from '../model/textLinks';
import { colsOf, rowsOf, tableLook } from '../model/table';
import { DOC_LINE, docLines, docObject, docObjectIn, headingUnder, OBJ_GAP, PAGE_TEXT, pageShown, previewDocObject, showPage, textArea, type DocLine } from './docPage';
import { drawScene, readTheme } from '../canvas/renderer';
import { labOn } from './labs';
import { FORMULA_GAP, formulaSlots, openFormulaPlace } from './docFormulas';

export function slotOf(doc: Item, id: string): { x: number; y: number; page: number } | null {
  const l = docLines(doc).find((d) => d.o === id);
  if (!l) return null;
  const a = textArea(doc), obj = docObjectIn(doc, id);
  const inset = OBJ_GAP + (l.formulaY ?? 0);
  return { x: doc.x + (obj?.inkFull ? 0 : a.x + l.indent), y: doc.y + a.y + l.y + inset, page: l.page };
}

/** Whether a table put in a document is out of sight there: on a page it doesn't show. */
export function offPage(it: Item, get: (id: string) => Item | undefined): boolean {
  const doc = it.inDoc ? get(it.inDoc) : undefined;
  if (!doc) return false;
  const s = slotOf(doc, it.id);
  return !!s && s.page !== pageShown(doc);
}

/** Each object put in a document: on which page it was last, at what size (see tidyDocObjects). */
const lastSeen = new Map<string, { page: number; w: number; h: number }>();

/** Each object put in a document where its room there is (for good: undone, it's put back again). One
 *  whose document's gone, its own again. */
export function tidyDocObjects(board: Board): void {
  const moves = new Map<string, Partial<Item>>();
  for (const it of board.list()) {
    if (!it.inDoc) continue;
    const doc = board.get(it.inDoc);
    if (!doc) { moves.set(it.id, { inDoc: undefined }); continue; }
    const s = slotOf(doc, it.id), p: Partial<Item> = {}, was = lastSeen.get(it.id);
    // Its size changed and it gone on to another page for that: that page shown here, it in sight.
    if (s && was && (was.w !== it.w || was.h !== it.h) && was.page !== s.page && pageShown(doc) === was.page) showPage(doc.id, s.page);
    if (s) lastSeen.set(it.id, { page: s.page, w: it.w, h: it.h });
    if (s && (Math.abs(s.x - it.x) > 0.01 || Math.abs(s.y - it.y) > 0.01)) Object.assign(p, { x: s.x, y: s.y });
    // (Grown past its text or a page some way not held back as it was done: back within them.)
    Object.assign(p, fitted(it, doc));
    if (Object.keys(p).length) moves.set(it.id, p);
  }
  // A place in a document's text for a table that's out of it now (on the board on its own, or in another):
  // taken out, no room left for it there.
  for (const doc of board.list()) {
    if (doc.type !== 'page' || !doc.rs?.some((r) => r.o)) continue;
    const stale = [...new Set(objectsIn(doc))].filter((o) => { const t = board.get(o); return !!t && t.inDoc !== doc.id; });
    if (!stale.length) continue;
    const t = stale.reduce((t, o) => withoutObject(t, o), { text: doc.text ?? '', rs: doc.rs as TextRun[] | undefined, links: doc.links });
    moves.set(doc.id, { text: t.text, rs: t.rs, links: t.links });
  }
  if (moves.size) board.forGood(() => moves.forEach((p, id) => board.updateForGood(id, p)));
}

/** Runs and links (by character) with `n` characters put in at `at` (those from there on moved past them). */
const shifted = <T extends { s: number; e: number }>(list: T[] | undefined, at: number, n: number): T[] | undefined =>
  list?.map((r) => ({ ...r, s: r.s >= at ? r.s + n : r.s, e: r.e > at || (r.e === at && r.s >= at) ? r.e + n : r.e }));
/** Runs and links with the character at `at` taken out (those on it alone gone). */
const cut = <T extends { s: number; e: number }>(list: T[] | undefined, at: number): T[] | undefined => {
  const out = list?.map((r) => ({ ...r, s: r.s > at ? r.s - 1 : r.s, e: r.e > at ? r.e - 1 : r.e })).filter((r) => r.e > r.s);
  return out?.length ? out : undefined;
};

type Text = { text: string; rs: TextRun[] | undefined; links: TextLink[] | undefined };

/** Its text with a paragraph for a table (`id`) after paragraph number `after` (−1: before the first). */
export function withObject(t: Text, id: string, after: number): Text {
  const paras = t.text.split('\n');
  if (after >= paras.length - 1) {
    // (After the last: its end a line break now, the new paragraph's place past it.)
    const text = `${t.text}\n`, rs = setPara(text, t.rs, text.length, text.length, 'o', id);
    return { text, rs, links: t.links };
  }
  // (Before what follows: a line break put in where that starts, the new paragraph's place.)
  const at = after < 0 ? 0 : paras.slice(0, after + 1).reduce((n, p) => n + p.length + 1, 0);
  const text = `${t.text.slice(0, at)}\n${t.text.slice(at)}`;
  return { text, rs: setPara(text, shifted(t.rs, at, 1), at, at, 'o', id), links: shifted(t.links, at, 1) };
}

/** A drawing can also start at a visual line break inside a wrapped paragraph.
 * Keep the paragraph's formatting on both sides of that break. */
export function withObjectBeforeLine(t: Text, id: string, at: number): Text {
  const before = t.text.slice(0, at), para = before.split('\n').length - 1;
  if (!at || before.endsWith('\n')) return withObject(t, id, para - 1);
  const text = before + '\n' + t.text.slice(at);
  let rs = shifted(t.rs, at, 1);
  for (const key of ['h', 'l', 'z', 'a', 'k', 'd'] as const) {
    const value = paraAt(t.text, t.rs, at, key);
    if (value) rs = setPara(text, rs, at, at, key, value);
  }
  return withObject({ text, rs, links: shifted(t.links, at, 1) }, id, para);
}

/** Its text with the paragraph a table (`id`) was put in taken out. */
export function withoutObject(t: Text, id: string): Text {
  const a = t.rs?.find((r) => r.o === id);
  if (!a) return t;
  // (Each place it has: any copied by a slip, one left over after the first taken out would keep its room.)
  const t2 = withoutPlace(t, a.s);
  return (t2.rs?.filter((r) => r.o === id).length ?? 0) < (t.rs?.filter((r) => r.o === id).length ?? 0) ? withoutObject(t2, id) : t2;
}
function withoutPlace(t: Text, at: number): Text {
  const rs = setPara(t.text, t.rs, at, at, 'o', undefined);
  // (Its paragraph's empty: its line break goes, or, the last, the one before it, that paragraph's keys
  // kept on its end.)
  if (at < t.text.length) return { text: t.text.slice(0, at) + t.text.slice(at + 1), rs: cut(rs, at), links: cut(t.links, at) };
  if (at === 0) return { text: '', rs: undefined, links: t.links };
  return { text: t.text.slice(0, at - 1), rs: rs?.filter((r) => r.s < at), links: t.links };
}

/** The ids of the objects put in a document's text. */
export const objectsIn = (doc: Item): string[] => ((doc.rs ?? []) as TextRun[]).filter((r) => r.o).map((r) => r.o!);

/** Where a table let go with its top at `y` goes in a sheet's page shown: after which paragraph (−1: over
 *  the first), the one whose middle is over that or the last over it (its own place, `skip`, left out), and
 *  where that is on the board (between that paragraph and the next, a little under it), for the blue line. */
export function spotAt(doc: Item, y: number, skip: string): { after: number; y: number; objectY: number } {
  const text = doc.text ?? '', n = pageShown(doc), top0 = doc.y + textArea(doc).y, lines = docLines(doc).filter((l) => l.page === n && l.o !== skip);
  const para = (l: DocLine) => text.slice(0, l.s).split('\n').length - 1, top = (l: DocLine) => top0 + l.y, bottom = (l: DocLine) => top(l) + (l.tall ?? l.size * DOC_LINE);
  let after = -1;
  for (const l of lines) {
    if (y < (top(l) + bottom(l)) / 2) break;
    after = para(l);
  }
  // (Over all of this page: after what's on the pages before it.)
  if (after < 0 && n > 0 && lines.length) after = para(lines[0]) - 1;
  const prev = lines.filter((l) => para(l) <= after).pop(), next = lines.find((l) => para(l) > after);
  const from = prev ? bottom(prev) : top0, to = next ? top(next) : from + OBJ_GAP * 2;
  // The insertion guide is between paragraphs. The actual object has its own padding.
  const objectY = from + (prev?.h ? headingUnder(prev.size) : 0) + OBJ_GAP;
  return { after, y: Math.round(from + Math.min((to - from) / 2, OBJ_GAP)), objectY };
}

function canDrop(it: Item): boolean {
  if (it.host || it.calendar) return false;
  if (it.type === 'table') return true;
  if (it.lock || it.gp?.length || it.lineLabel || it.tie || it.hd) return false;
  return it.type === 'formula' ? !!it.formula && labOn('formula') : it.type === 'text' && !!it.text?.trim();
}

type Drag = { start: { x: number; y: number }; orig: ReadonlyMap<string, { x: number; y: number }> };
type Drop = {
  doc: Item; after: number; x: number; y: number; w: number; h?: number;
  beside?: Item; formulaX?: number; formulaY?: number;
  spacingOnly?: { x: number; y: number };
  arranged?: { id: string; x: number; y: number }[];
};

/** A formula already on a sheet can extend its area down over the text.
 * A new formula from the canvas still starts a paragraph when dropped below. */
function formulaDrop(doc: Item, it: Item, x: number, y: number): Drop | null {
  const area = textArea(doc), page = pageShown(doc), top = doc.y + area.y;
  const left = doc.x + area.x, room = objMax(doc);
  const lines = docLines(doc).filter(l => l.page === page && l.o && l.formulaY != null);
  const origin = lines.find(l => l.o === it.id);
  const under = lines.find(l => y >= top + l.y && y < top + l.y + l.tall!);
  const anchor = under ?? (origin && y >= top + origin.y ? origin : undefined);
  if (!anchor) return null;
  const members = lines.filter(l => l.y === anchor.y).map(line => ({ line, item: docObjectIn(doc, line.o!)! }));
  const originalIndex = members.findIndex(r => r.item.id === it.id);
  const row = members.filter(r => r.item.id !== it.id);
  const rowY = top + anchor.y, height = anchor.tall!;
  const para = (line: DocLine) => (doc.text ?? '').slice(0, line.s).split('\n').length - 1;
  const next = it.inDoc === doc.id ? row.findIndex(r => x < left + r.line.indent + r.item.w / 2) : -1;
  const index = next < 0 ? row.length : next;
  const localY = it.y - rowY - OBJ_GAP;
  const manual = members.some(r => r.item.formulaY != null);
  // Keep the existing horizontal reorder gesture for an automatic row.
  const swap = originalIndex !== index && localY + it.h > 0 && localY < height - OBJ_GAP * 2;
  const moving = originalIndex >= 0;
  // The canvas rounds a dragged position to a whole unit. Preserve an
  // automatic row when only that rounding changed the vertical coordinate.
  const shiftedDownOrUp = origin && Math.abs(localY - origin.formulaY!) > 0.5;
  if (manual || (moving && !swap && (originalIndex === 0 || shiftedDownOrUp))) {
    const held = row.map(({ line, item }) => ({
      id: item.id, x: line.indent, y: line.formulaY!, w: item.w, h: item.h,
    }));
    const target = { x: it.x - left, y: localY, w: it.w, h: it.h };
    if (!moving) {
      // On initial insertion still prefer the space to the right of a formula.
      const beside = held.filter(b => localY < b.y + b.h && localY + it.h > b.y);
      const right = beside.reduce((end, b) => Math.max(end, b.x + b.w + FORMULA_GAP), 0);
      if (right + it.w <= room.w) target.x = Math.max(target.x, right);
    }
    const place = openFormulaPlace(target, held, { w: room.w, h: room.h - anchor.y });
    if (place && it.w <= room.w && it.h <= room.h) {
      const last = members[members.length - 1];
      return {
        doc, after: para(last.line), beside: last.item,
        x: left + Math.max(0, place.x - FORMULA_GAP / 2), y: rowY + OBJ_GAP + place.y, w: 0, h: it.h,
        formulaX: place.x, formulaY: place.y,
        arranged: moving ? [...held, { id: it.id, ...place }] : undefined,
      };
    }
    return { doc, after: para(members[members.length - 1].line), x: left, y: rowY + height, w: area.w };
  }
  if (!row.length) return null;
  const last = row[row.length - 1];
  const width = row.reduce((w, entry) => w + entry.item.w + FORMULA_GAP, it.w);
  if (width > area.w) return { doc, after: para(last.line), x: left, y: rowY + height, w: area.w };
  // A new formula appends. For an existing one the pointer can also pick a
  // position before the first formula or between two neighbors.
  const after = next < 0 ? para(last.line) : para(row[next].line) - 1;
  // Use the dragged edge for spacing, even when grabbed off center. Lay out
  // the proposed order so the guide already accounts for the right margin.
  const formulaRow = last.item.formulaRow ?? last.item.id;
  const trial = row.map(r => r.item);
  trial.splice(index, 0, { ...it, formulaRow, formulaX: it.x - left, formulaY: undefined });
  const slots = formulaSlots(trial.map((item, at) => ({ item, at })), room);
  const offset = slots.get(it.id)!.x, prev = trial[index - 1];
  const minimum = prev ? slots.get(prev.id)!.x + prev.w + FORMULA_GAP : 0;
  const formulaX = offset > minimum + 0.01 ? offset : undefined;
  const spacingOnly = originalIndex === index ? { x: left + offset, y: rowY + (height - it.h) / 2 } : undefined;
  return { doc, after, beside: last.item, formulaX, spacingOnly,
    x: left + Math.max(0, offset - FORMULA_GAP / 2), y: rowY + OBJ_GAP, w: 0, h: height - 2 * OBJ_GAP };
}

/** The sheet and insertion guide for the current drag. */
export function docDropAt(board: Board, it: Item, drag?: Drag): Drop | null {
  if (!canDrop(it)) return null;
  const doc = board.list().filter((i) => i.type === 'page' && !i.hid).reverse().find(d => {
    const w = Math.max(0, Math.min(it.x + it.w, d.x + d.w) - Math.max(it.x, d.x));
    const h = Math.max(0, Math.min(it.y + it.h, d.y + d.h) - Math.max(it.y, d.y));
    // A large formula will shrink to fit the page once released.
    const area = it.type === 'formula' ? Math.min(it.w, d.w) * Math.min(it.h, d.h) : it.w * it.h;
    return w * h >= area / 2;
  });
  if (!doc || (it.type !== 'table' && doc.lock)) return null;
  let y = it.y + 10;
  if (it.type === 'formula') {
    const start = drag?.orig.get(it.id);
    const x = it.x + (drag && start ? drag.start.x - start.x : it.w / 2);
    if (drag && start) y = it.y + drag.start.y - start.y;
    const row = formulaDrop(doc, it, x, y);
    if (row) return row;
  }
  const area = textArea(doc), spot = spotAt(doc, y, it.id);
  return { doc, after: spot.after, x: doc.x + area.x, y: spot.y, w: area.w };
}

/** How a table made in a document looks to begin with (by «Стиль» → «Таблица», or a Markdown file's): as one
 *  drawn on the board, but its header row in a grey of its own (not the light blue): 'doc', #EEF0F7 in the
 *  light theme, #282D38 in the dark (--doc-head, styles/theme.css). One dragged in keeps its own look. */
export const DOC_TABLE_HEAD = 'doc';
/** (Its lines twice as dark as a board table's, 16% and 8%: on paper, a PDF of it, they'd be hardly seen.) */
export const docTableLook = (n: number): Partial<Item> => {
  const look = tableLook(n);
  return { ...look, so: (look.so ?? 0.08) * 2, vo: (look.vo ?? 0.04) * 2, cellFmt: look.cellFmt?.map((f) => (f ? { ...f, bg: DOC_TABLE_HEAD, bgo: 1 } : f)) };
};

export function fitFormula(size: Pick<Item, 'w' | 'h'>, room: Pick<Item, 'w' | 'h'>) {
  const k = Math.min(1, room.w / size.w, room.h / size.h);
  return { w: size.w * k, h: size.h * k };
}

/** Keep the formula's aspect ratio and leave drawings at their own size. */
function fitted(it: Item, doc: Item): Partial<Item> {
  if (it.type === 'table') return fitTableToPage(it, {}, objMax(doc), true) ?? {};
  if (it.type === 'formula') {
    const size = fitFormula(it, objMax(doc));
    if (size.w < it.w - 0.001 || size.h < it.h - 0.001) return size;
  }
  return {};
}

/** How big a table put in a document may be: as wide as its text, as tall as a page of it (ГОСТ's margins;
 *  a sheet's own, objMax). */
export const DOC_OBJ_MAX = { w: PAGE_TEXT.w, h: PAGE_TEXT.h - OBJ_GAP * 2 };
export const objMax = (doc: Item | undefined): { w: number; h: number } => {
  if (!doc) return DOC_OBJ_MAX;
  const a = textArea(doc);
  return { w: a.w, h: a.h - OBJ_GAP * 2 };
};

/** Keep shrinking embedded objects and changing the sheet in the same undo step. */
export function setPageFormat(board: Board, doc: Item, { w, h }: Pick<Item, 'w' | 'h'>) {
  if (doc.w === w && doc.h === h) return;
  const resized = { ...doc, w, h };
  board.beginGesture();
  board.transact(() => {
    board.update(doc.id, { w, h });
    for (const id of objectsIn(doc)) {
      const obj = board.get(id);
      if (obj?.inDoc !== doc.id) continue;
      const patch = fitted(obj, resized);
      if (Object.keys(patch).length) board.update(id, patch);
    }
  });
  board.endGesture();
}

/** The room a table put in a document has where it is: as wide as the text; as tall as what's left of its
 *  page under where it stands (a page, at a page's top), so it's never made to go past the sheet's bottom. */
export function roomFor(it: Item): { w: number; h: number } {
  const doc = it.inDoc ? docObject(it.inDoc) : undefined, l = doc && docLines(doc).find((d) => d.o === it.id), max = objMax(doc);
  return { w: max.w, h: l ? max.h - l.y : max.h };
}

/** A change to a table's size, as one put in a document may have it (any other's as it is): no wider than
 *  its text (its columns narrowed alike to fit), no taller than its room (`here`, see roomFor; or a page:
 *  rows that would make it so not added, null; taller rows, made shorter alike to fit). */
export function inDocLimit(it: Item, patch: Partial<Item>, here = true): Partial<Item> | null {
  if (!it.inDoc || it.type !== 'table') return patch;
  return fitTableToPage(it, patch, here ? roomFor(it) : objMax(docObject(it.inDoc)), !here);
}

function fitTableToPage(it: Item, patch: Partial<Item>, room: { w: number; h: number }, fitHeight: boolean) {
  const out = { ...patch }, cols = out.cols ?? colsOf(it), rows = out.rows ?? rowsOf(it), w = cols.reduce((a, b) => a + b, 0), h = rows.reduce((a, b) => a + b, 0);
  if (w > room.w + 0.5) {
    const k = room.w / w;
    out.cols = cols.map((v) => Math.floor(v * k * 10) / 10);
    out.w = out.cols.reduce((a, b) => a + b, 0);
  }
  if (h > room.h + 0.5 && (fitHeight || h > it.h)) {
    if (rows.length > rowsOf(it).length) return null;
    const k = (fitHeight ? room.h : Math.max(room.h, it.h)) / h;
    out.rows = rows.map((v) => Math.floor(v * k * 10) / 10);
    out.h = out.rows.reduce((a, b) => a + b, 0);
  }
  return out;
}

/** Paragraph styles live on newlines, including a virtual newline at the end.
 * Appending turns that last anchor into a real newline without moving its marks. */
export function withBoardText(doc: Text, item: Item, after: number): Text {
  const value = item.text ?? '';
  const paragraphs = doc.text || doc.rs?.some(r => r.o) ? doc.text.split('\n') : [];
  const index = Math.max(0, Math.min(after + 1, paragraphs.length));
  const at = paragraphs.slice(0, index).reduce((n, line) => n + line.length + 1, 0);
  paragraphs.splice(index, 0, value);

  // Split crossing ranges so surrounding links and formatting don't leak into the insertion.
  function insert<T extends { s: number; e: number }>(old: T[] = [], added: T[] = []): T[] {
    const n = value.length + 1;
    return [
      ...old.filter(r => r.s < at).map(r => ({ ...r, e: Math.min(r.e, at) })),
      ...added.map(r => ({ ...r, s: r.s + at, e: r.e + at })),
      ...old.filter(r => r.e > at).map(r => ({ ...r, s: Math.max(at, r.s) + n, e: r.e + n })),
    ];
  }

  const base: TextRun = { s: 0, e: value.length, fs: item.fs, c: item.tc,
    b: item.fw === 700 || undefined, i: item.fi, u: item.fu, x: item.fx };
  let runs = setPara(value, [base, ...(item.rs ?? [])], 0, value.length, 'a', item.ta);
  if (item.ls) runs = setPara(value, runs, 0, value.length, 'l', item.ls);
  const links = insert(doc.links, item.links);
  return { text: paragraphs.join('\n'), rs: insert(doc.rs, runs), links: links.length ? links : undefined };
}

/** Tables and formulas remain objects. Text becomes native paragraphs in the same undo step as the drag. */
export function dropDocObjects(board: Board, ids: Iterable<string>, drag?: Drag): void {
  const textOf = (d: Item): Text => ({ text: d.text ?? '', rs: d.rs as TextRun[] | undefined, links: d.links });
  for (const id of ids) {
    const it = board.get(id);
    if (!it || !canDrop(it)) continue;
    const spot = docDropAt(board, it, drag), was = it.inDoc ? board.get(it.inDoc) : undefined;
    if (it.type === 'text') {
      if (spot) board.transact(() => {
        board.update(spot.doc.id, withBoardText(textOf(spot.doc), it, spot.after));
        board.remove([id]);
      });
      continue;
    }
    if (!spot && !was) continue;
    if (spot?.arranged) {
      // Capture the automatic positions once. On subsequent drags leave the
      // other formulas alone, including their preferences for a wider sheet.
      const formulaRow = it.formulaRow ?? uid();
      board.transact(() => {
        for (const p of spot.arranged!) {
          if (p.id !== id && board.get(p.id)?.formulaY != null) continue;
          board.update(p.id, { formulaRow, formulaX: p.x, formulaY: p.y });
        }
        const slot = slotOf(spot.doc, id);
        if (slot) {
          board.update(id, { x: slot.x, y: slot.y });
          showPage(spot.doc.id, slot.page);
        }
      });
      continue;
    }
    if (spot?.spacingOnly) {
      // Horizontal adjustments don't touch paragraph anchors or text formatting.
      board.update(id, { ...spot.spacingOnly, formulaX: spot.formulaX });
      continue;
    }
    board.transact(() => {
      // (Out of where it was; moved in the same one, put in again in what's left, its paragraphs after its
      // place one fewer.)
      let left: Text | null = null, after = spot?.after ?? -1;
      if (was) {
        left = withoutObject(textOf(was), id);
        board.update(was.id, { text: left.text, rs: left.rs, links: left.links });
        if (spot?.doc.id === was.id) {
          const t = was.text ?? '';
          for (const r of (was.rs ?? []) as TextRun[]) if (r.o === id && t.slice(0, r.s).split('\n').length - 1 <= spot.after) after--;
        } else left = null;
      }
      if (spot) {
        const doc = spot.doc, t = withObject(left ?? textOf(doc), id, after);
        const patch: Partial<Item> = { inDoc: doc.id, ...fitted(it, doc) };
        if (it.z <= doc.z) patch.z = board.maxZ() + 1;
        if (it.type === 'formula') {
          const neighbor = spot.beside;
          patch.formulaRow = neighbor ? neighbor.formulaRow ?? neighbor.id : uid();
          patch.formulaX = spot.formulaX;
          patch.formulaY = spot.formulaY;
          // Give legacy formulas an explicit key too, so a copy of the document
          // keeps the row when the individual object IDs change.
          if (neighbor && !neighbor.formulaRow) board.update(neighbor.id, { formulaRow: patch.formulaRow });
          // Record the aligned position in the drag itself. A later non-undoable
          // correction would leave the formula on the sheet after undoing the drop.
          patch.rot = undefined;
          const sheet = { ...doc, ...t };
          previewDocObject(sheet, { ...it, ...patch });
          const slot = slotOf(sheet, id);
          if (slot) {
            patch.x = slot.x;
            patch.y = slot.y;
            showPage(doc.id, slot.page);
          }
        }
        board.update(doc.id, { text: t.text, rs: t.rs, links: t.links });
        board.update(id, patch);
      } else board.update(id, { inDoc: undefined, formulaRow: undefined, formulaX: undefined, formulaY: undefined });
    });
  }
}

/** An embedded object as a picture (its data URL), for the field a document's typed in (which covers the sheet and
 *  what's on it): drawn as the board draws it, at twice the size, kept while it's the same. */
const pictures = new Map<string, { key: string; url: string }>();
export function objectPicture(it: Item, theme = readTheme()): string {
  const key = JSON.stringify([it, theme.dark]), was = pictures.get(it.id);
  if (was?.key === key) return was.url;
  const scale = 2, canvas = document.createElement('canvas');
  canvas.width = Math.ceil(it.w * scale) + 2;
  canvas.height = Math.ceil(it.h * scale) + 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const one = { ...it, x: 0, y: 0, inDoc: undefined };
  drawScene(ctx, {
    items: [one], links: [], get: (id) => (id === it.id ? one : undefined), cam: { x: 0, y: 0, z: scale }, theme,
    width: canvas.width, height: canvas.height, dpr: 1, noBackground: true, selection: new Set(), editingId: null, marquee: null, linkPreview: null,
    peers: [], showHandle: false, byFinger: false, hotDot: null, hotPlus: null, plusFade: 0, mindMove: null, tableLines: [], editingCell: null,
    guides: [], pickedCells: null, stroke: null,
  });
  const url = canvas.toDataURL('image/png');
  pictures.set(it.id, { key, url });
  return url;
}

/** Whether the paragraph a character's in holds a table. */
export const objectAt = (text: string, rs: TextRun[] | undefined, at: number): string | undefined => paraAt(text, rs, at, 'o');
