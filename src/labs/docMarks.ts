import { inkPoints, pointInRect, type Point, type Rect } from '../canvas/geometry';
import type { Item } from '../model/types';
import { cellAt, cellRect, colsOf, rowsOf } from '../model/table';
import { wordRange, type DocMark, type MarkAnchor } from '../model/docMarks';
import { DOC_LINE, docLines, lineSpan, pageShown, textArea, type DocLine } from './docPage';

export function relativePoints(pts: Point[], box: Rect): number[] {
  return pts.flatMap(p => [(p.x - box.x) / box.w, (p.y - box.y) / box.h]);
}

function absolutePoints(mark: DocMark, box: Rect) {
  const pts: Point[] = [];
  for (let i = 0; i < mark.pts.length; i += 2)
    pts.push({ x: box.x + mark.pts[i] * box.w, y: box.y + mark.pts[i + 1] * box.h });
  return pts;
}

function markAt(stroke: Item, anchor: MarkAnchor, box: Rect, pts: Point[]): DocMark {
  return { id: stroke.id, anchor, pts: relativePoints(pts, box), sw: stroke.sw ?? 2, color: stroke.color,
    fo: stroke.fo, hl: stroke.hl, rawInk: stroke.rawInk };
}

/** Split even a straight, two-point stroke at the boundaries it crosses. */
function splitAt(pts: Point[], xs: number[], ys: number[]) {
  const parts: Point[][] = [], cuts: number[] = [];
  let current = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    cuts.length = 0;
    if (a.x !== b.x) for (const x of xs) cuts.push((x - a.x) / (b.x - a.x));
    if (a.y !== b.y) for (const y of ys) cuts.push((y - a.y) / (b.y - a.y));
    let prev = -1;
    for (const t of cuts.sort((l, r) => l - r)) {
      if (t <= 0 || t >= 1 || t === prev) continue;
      const p = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
      current.push(p);
      parts.push(current);
      current = [p];
      prev = t;
    }
    current.push(b);
    if (i < pts.length - 1 && (xs.includes(b.x) || ys.includes(b.y))) {
      parts.push(current);
      current = [b];
    }
  }
  parts.push(current);
  return parts;
}

const middle = (pts: Point[]) => {
  const a = pts[0], b = pts[1] ?? a;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

function tableMarks(table: Item, stroke: Item, points: Point[]): DocMark[] {
  const cols = colsOf(table), rows = rowsOf(table);
  const edges = (at: number, sizes: number[]) => sizes.slice(0, -1).map(v => at += v);
  const parts = splitAt(points, edges(table.x, cols), edges(table.y, rows));
  return parts.map(pts => {
    const p = middle(pts);
    const i = cellAt(table, { x: Math.max(table.x, Math.min(table.x + table.w, p.x)),
      y: Math.max(table.y, Math.min(table.y + table.h, p.y)) }) ?? 0;
    return markAt(stroke, { row: Math.floor(i / cols.length), col: i % cols.length }, cellRect(table, i), pts);
  });
}

function charAt(doc: Item, line: DocLine, x: number) {
  let lo = line.s, hi = line.e - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const span = lineSpan(doc, line, line.s, mid + 1);
    if (span.x + span.w <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Follow a range of the document's text. A margin note in blank space
 * belongs to the sheet, never to a paragraph on another page. */
function pageMarks(doc: Item, stroke: Item, pts: Point[]): DocMark[] {
  const page = pageShown(doc), text = doc.text ?? '';
  const sheet = () => [markAt(stroke, { page }, doc, pts)];
  if (!stroke.hl || !text) return sheet();
  const top = doc.y + textArea(doc).y;
  const lines = docLines(doc).filter(l => l.page === page && !l.o && l.k !== 'hr' && l.e > l.s &&
    top + l.y < stroke.y + stroke.h && top + l.y + (l.tall ?? l.size * DOC_LINE) > stroke.y);
  const parts = splitAt(pts, [], lines.slice(1).map(l => top + l.y));
  return parts.map(part => {
    const y = middle(part).y;
    const line = lines.find(l => y >= top + l.y && y < top + l.y + (l.tall ?? l.size * DOC_LINE));
    if (line) {
      const span = lineSpan(doc, line);
      let left = Infinity, right = -Infinity;
      for (const p of part) { left = Math.min(left, p.x); right = Math.max(right, p.x); }
      if (right >= span.x && left <= span.x + span.w) {
        let s = charAt(doc, line, left), e = charAt(doc, line, right) + 1;
        while (s < e && /\s/.test(text[s])) s++;
        while (e > s && /\s/.test(text[e - 1])) e--;
        if (e > s) {
          const word = wordRange(text, s, e);
          const range = { s: Math.max(line.s, word.s), e: Math.min(line.e, word.e) };
          const box = lineSpan(doc, line, range.s, range.e);
          if (box.w > 0) return markAt(stroke, range, box, part);
        }
      }
    }
    return markAt(stroke, { page }, doc, part);
  });
}

/** A single stroke may start in a margin and continue across a table.
 * Cut only where its owner changes, retaining one stroke id for the eraser. */
export function documentMarks(doc: Item, tables: Item[], stroke: Item) {
  const pieces: { owner: Item; pts: Point[] }[] = [];
  const xs = tables.flatMap(t => [t.x, t.x + t.w]), ys = tables.flatMap(t => [t.y, t.y + t.h]);
  for (const pts of splitAt(inkPoints(stroke), xs, ys)) {
    const p = middle(pts), owner = tables.find(t => pointInRect(p, t)) ?? doc;
    const last = pieces.at(-1);
    if (last?.owner === owner) last.pts.push(...pts.slice(1));
    else pieces.push({ owner, pts });
  }
  const result = new Map<Item, DocMark[]>();
  for (const { owner, pts } of pieces) {
    const marks = result.get(owner) ?? [];
    marks.push(...(owner === doc ? pageMarks(doc, stroke, pts) : tableMarks(owner, stroke, pts)));
    result.set(owner, marks);
  }
  return result;
}

export interface PlacedMark { mark: DocMark; box: Rect; pts: Point[]; page: number }

/** Resolve from the current text metrics and cell sizes on each new layout.
 * No writes are needed for page turns, font changes, or moving the sheet. */
export function placedMarks(it: Item, page?: number): PlacedMark[] {
  const out: PlacedMark[] = [];
  if (!it.docMarks?.length) return out;
  const put = (mark: DocMark, box: Rect, n: number) => {
    if ((page == null || n === page) && box.w > 0 && box.h > 0)
      out.push({ mark, box, pts: absolutePoints(mark, box), page: n });
  };
  const lines = it.type === 'page' ? docLines(it) : [];
  for (const mark of it.docMarks) {
    const a = mark.anchor;
    if ('row' in a) {
      const n = colsOf(it).length;
      if (a.col < n && a.row < rowsOf(it).length) put(mark, cellRect(it, a.row * n + a.col), 0);
    } else if ('page' in a) put(mark, it, a.page);
    else {
      const spans = lines.filter(l => !l.o && l.s < a.e && l.e > a.s).map(l => {
        const s = Math.max(a.s, l.s), e = Math.min(a.e, l.e);
        return { s, e, box: lineSpan(it, l, s, e), page: l.page };
      }).filter(r => r.box.w > 0);
      if (spans.length === 1) { put(mark, spans[0].box, spans[0].page); continue; }
      if (!spans.length) continue;
      // If marked words wrap, divide the original trace between the new rows.
      const w = spans.reduce((sum, s) => sum + s.box.w, 0);
      let x = 0;
      const ends = spans.map(s => x += s.box.w);
      const parts = splitAt(absolutePoints(mark, { x: 0, y: 0, w, h: 1 }), ends.slice(0, -1), []);
      for (const part of parts) {
        const mid = middle(part).x;
        const i = ends.slice(0, -1).filter(end => end <= mid).length;
        const { s, e, box, page: n } = spans[i];
        const pts = relativePoints(part, { x: ends[i] - box.w, y: 0, w: box.w, h: 1 });
        put({ ...mark, anchor: { s, e }, pts }, box, n);
      }
    }
  }
  return out;
}

/** Join adjacent parts before painting to avoid darker dots at cell borders. */
export function markPaths(it: Item, page?: number) {
  const paths: { mark: DocMark; pts: Point[] }[] = [];
  for (const { mark, pts } of placedMarks(it, page)) {
    if (!pts.length) continue;
    const prev = paths.at(-1), last = prev?.pts.at(-1);
    if (prev?.mark.id === mark.id && last && Math.hypot(last.x - pts[0].x, last.y - pts[0].y) < .01)
      prev.pts.push(...pts.slice(1));
    else paths.push({ mark, pts });
  }
  return paths;
}
