import { calendarCell } from './calendar';
import type { Item } from './types';
import type { Point, Rect } from '../canvas/geometry';

/**
 * Tables: column widths (`cols`) and row heights (`rows`) in board units, and the cells' text row by
 * row (`cells`). The item's w and h are always the sums of the widths and heights.
 */
export const COL_W = 120, ROW_H = 40, MIN_COL = 24, MIN_ROW = 24;

export const colsOf = (it: Item): number[] => (it.cols?.length ? it.cols : [COL_W, COL_W, COL_W]);
export const rowsOf = (it: Item): number[] => (it.rows?.length ? it.rows : [ROW_H, ROW_H, ROW_H]);
export const cellText = (it: Item, i: number): string => it.cells?.[i] ?? '';

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
// Row and column arrays are replaced on resize. Reuse their offsets when painting many cells.
const offsets = new WeakMap<number[], number[]>();
function starts(sizes: number[]) {
  let result = offsets.get(sizes);
  if (!result) {
    let at = 0;
    result = sizes.map(size => { const start = at; at += size; return start; });
    offsets.set(sizes, result);
  }
  return result;
}
/** Index of the last start at or before v, -1 if none. */
const lastAtOrBefore = (a: number[], v: number) => a.reduce((found, s, i) => (v >= s ? i : found), -1);

/** A new table's fields: `n` columns and `m` rows of the default size. */
export const newTable = (n = 3, m = 3): Partial<Item> => ({
  cols: Array(n).fill(COL_W), rows: Array(m).fill(ROW_H), cells: Array(n * m).fill(''), w: n * COL_W, h: m * ROW_H,
});

/** How a table drawn on the board looks to begin with: a header row in light blue (at 30%) and bold, the
 *  lines black at 8%, those down between columns at 4%. */
export const tableLook = (n = 3): Partial<Item> => ({
  sc: 'ink', so: 0.08, vc: 'ink', vo: 0.04, cellFmt: Array.from({ length: n }, () => ({ bg: 'blue', bgo: 0.3, fw: 700 })),
});

/** A new table as one is drawn: 4 columns and 5 rows, in tableLook. */
export const freshTable = (): Partial<Item> => ({ ...newTable(4, 5), ...tableLook(4) });

/** The box of cell i (row by row) on the board. */
export function cellRect(it: Item, i: number): Rect {
  const cols = colsOf(it), rows = rowsOf(it), c = i % cols.length, r = Math.floor(i / cols.length);
  return { x: it.x + starts(cols)[c], y: it.y + starts(rows)[r], w: cols[c], h: rows[r] };
}

/** The cell under a point, or null outside the table. */
export function cellAt(it: Item, p: Point): number | null {
  const cols = colsOf(it), rows = rowsOf(it);
  const c = lastAtOrBefore(starts(cols), p.x - it.x), r = lastAtOrBefore(starts(rows), p.y - it.y);
  if (c < 0 || r < 0 || p.x > it.x + it.w || p.y > it.y + it.h) return null;
  return r * cols.length + c;
}

/** A strict subset of the table made up of entire rows or entire columns. */
export function wholeLines(it: Item, cells: number[]): { axis: 'col' | 'row'; lines: number[] } | null {
  const n = colsOf(it).length, m = rowsOf(it).length, picked = new Set(cells);
  if (!picked.size || picked.size === n * m || cells.some(i => i < 0 || i >= n * m)) return null;
  for (const axis of ['row', 'col'] as const) {
    const lines = new Set(cells.map(i => axis === 'row' ? Math.floor(i / n) : i % n));
    // No duplicates and all indices in bounds, so matching the area proves every cell is present.
    if (picked.size === lines.size * (axis === 'row' ? n : m)) return { axis, lines: [...lines].sort((a, b) => a - b) };
  }
  return null;
}

/** A line of a table: the right edge of a column or the bottom edge of a row. */
export interface TableLine { id: string; axis: 'col' | 'row'; index: number }

/** The column's right edge or the row's bottom edge within `tol` of the point (the outer right and
 *  bottom edges included), as the line to drag to resize that column or row. */
export function lineAt(it: Item, p: Point, tol: number, zoom: number): { axis: 'col' | 'row'; index: number } | null {
  if (p.x < it.x - tol || p.x > it.x + it.w + tol || p.y < it.y - tol || p.y > it.y + it.h + tol) return null;
  const cols = colsOf(it), rows = rowsOf(it);
  // The widest column and tallest row intersect, so one cell must reach 40 × 20 screen pixels.
  if (!cols.some(width => width * zoom >= 40) || !rows.some(height => height * zoom >= 20)) return null;
  const col = cols.findIndex((_, i) => Math.abs(it.x + sum(cols.slice(0, i + 1)) - p.x) <= tol);
  if (col >= 0) return { axis: 'col', index: col };
  const row = rows.findIndex((_, i) => Math.abs(it.y + sum(rows.slice(0, i + 1)) - p.y) <= tol);
  return row >= 0 ? { axis: 'row', index: row } : null;
}

/**
 * Sizes after moving the picked lines (line i ends column or row i) by d together, the gaps between
 * them kept: the lines past the last picked one go along, those before the first stay put, and an
 * unpicked line between picked ones stays put too. d is held back so nothing gets under `min`.
 */
export function movedLines(sizes: number[], picked: number[], d: number, min: number): number[] {
  const last = Math.max(...picked), moves = (j: number) => j >= 0 && (picked.includes(j) || j > last);
  const coef = sizes.map((_, j) => Number(moves(j)) - Number(moves(j - 1)));
  let lo = -Infinity, hi = Infinity;
  sizes.forEach((s, j) => { if (coef[j] > 0) lo = Math.max(lo, min - s); if (coef[j] < 0) hi = Math.min(hi, s - min); });
  const k = Math.min(hi, Math.max(lo, d));
  return sizes.map((s, j) => Math.round(s + coef[j] * k));
}

/** Fields after adding (+1) or removing (-1) the last column or row; a table keeps at least one of each.
 *  A new column or row is as big as the last one. */
export function withCount(it: Item, axis: 'col' | 'row', delta: 1 | -1): Partial<Item> {
  return withCounts(it, colsOf(it).length + (axis === 'col' ? delta : 0), rowsOf(it).length + (axis === 'row' ? delta : 0));
}

// A new header inherits text and background, never a neighbouring cell's borders.
export function headerFormat(cell: NonNullable<Item['cellFmt']>[number] | undefined) {
  if (!cell?.edges) return cell ?? null;
  const { edges: _, ...rest } = cell;
  return Object.keys(rest).length ? rest : null;
}

/** Resize both axes in a single pass. Keep the top-left cells and extend the header style to the right. */
export function withCounts(it: Item, columns: number, rows: number): Partial<Item> {
  const widths = colsOf(it), heights = rowsOf(it), n = widths.length, m = heights.length;
  if (it.calendar || !Number.isSafeInteger(columns) || !Number.isSafeInteger(rows) || columns < 1 || rows < 1 ||
      (columns === n && rows === m)) return {};
  const resize = (sizes: number[], count: number) => Array.from({ length: count }, (_, i) => sizes[i] ?? sizes[sizes.length - 1]);
  const cols = resize(widths, columns), lines = resize(heights, rows);
  const cells: string[] = [], fmt: NonNullable<Item['cellFmt']> = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const existing = r < m && c < n, index = r * n + c;
    cells.push(existing ? cellText(it, index) : '');
    fmt.push((existing ? it.cellFmt?.[index] : r === 0 ? headerFormat(it.cellFmt?.[n - 1]) : null) ?? null);
  }
  return {
    ...(it.docMarks?.length && { docMarks: it.docMarks.filter(({ anchor }) => !('row' in anchor) || (anchor.row < rows && anchor.col < columns)) }),
    ...(columns !== n && { cols, w: sum(cols) }),
    ...(rows !== m && { rows: lines, h: sum(lines) }),
    cells, cellFmt: fmt.some(Boolean) ? fmt : undefined,
  };
}

/** The text formatting a cell can have of its own, over the table's, and its fill (bg: a key of
 *  FILLS or '#rrggbb'; bgo: its opacity, 0…1). A null in a cell's formatting means the usual look there, whatever the table's. */
export const CELL_FORMAT = ['fs', 'ff', 'fw', 'fi', 'fu', 'fx', 'tc', 'to', 'mk', 'mo', 'ta', 'va', 'ls', 'bg', 'bgo'] as const;

/** Cell i as an item of its own: its box and text, in the table's formatting with its own over it. */
export function cellItem(it: Item, i: number): Item {
  const box = cellRect(it, i);
  return { ...cellStyle(it, i), ...(it.calendar ? calendarCell(box, i).note : box), text: cellText(it, i) };
}

/** Same inheritance for the panel and canvas, without calculating cell geometry for a selection. */
export function cellStyle(it: Item, i: number): Item {
  const own = it.cellFmt?.[i];
  return own ? { ...it, ...Object.fromEntries(Object.entries(own).map(([k, v]) => [k, v ?? undefined])) } : it;
}

/** Fields for formatting cell i by `patch`; a field set back to the usual (undefined) is a null when
 *  the table has formatting of its own there, so the cell keeps the usual look. */
export function withCellFormat(it: Item, i: number, patch: Partial<Item>): Partial<Item> {
  return withCellFormats(it, [i], patch);
}

/** Format a selection (empty means the entire table), copying the formatting array only once. */
export function withCellFormats(it: Item, cells: number[], patch: Record<string, unknown>): Partial<Item> {
  const size = colsOf(it).length * rowsOf(it).length;
  const fmt = Array.from({ length: size }, (_, k) => it.cellFmt?.[k] ?? null);
  const fields = Object.entries(patch).filter(([k]) => (CELL_FORMAT as readonly string[]).includes(k));
  for (let j = 0; j < (cells.length || size); j++) {
    const i = cells.length ? cells[j] : j;
    if (i < 0 || i >= size) continue;
    const own: Record<string, unknown> = { ...(fmt[i] ?? {}) };
    for (const [k, v] of fields) {
      if (v !== undefined) own[k] = v;
      else if ((it as unknown as Record<string, unknown>)[k] !== undefined) own[k] = null;
      else delete own[k];
    }
    fmt[i] = Object.keys(own).length ? own : null;
  }
  return { cellFmt: fmt.some(Boolean) ? fmt : undefined };
}

/** Fields for formatting the whole table by `patch`: every cell takes it, dropping its own there. */
export function withTableFormat(it: Item, patch: Partial<Item>): Partial<Item> {
  const fmt = it.cellFmt?.map((f) => {
    if (!f) return null;
    const own = { ...f };
    for (const k of Object.keys(patch)) delete own[k];
    return Object.keys(own).length ? own : null;
  });
  return { ...patch, cellFmt: fmt?.some(Boolean) ? fmt : undefined };
}

/** Fields after resizing the whole table to w × h: every column and row scales alike. */
export function withScale(it: Item, w: number, h: number): Partial<Item> {
  const kx = w / it.w, ky = h / it.h, r = (v: number) => Math.round(v * 10) / 10;
  const cols = colsOf(it).map((v) => r(v * kx)), rows = rowsOf(it).map((v) => r(v * ky));
  return { cols, rows, w: sum(cols), h: sum(rows) };
}
