import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { hitItem, toLocal, type Point } from '../canvas/geometry';
import { CELL_FORMAT, cellAt, cellText, colsOf, rowsOf, withCounts } from '../model/table';
import { inDocLimit } from './docObjects';
import { isLocked, labOn } from './labs';
import { commitTableCopy, MAX_CELLS } from './tableCopy';
import { cellEdges, pasteCellEdges } from './tableGrid';

type Entry = {
  row: number; col: number; text: string;
  style: Record<string, unknown>; edges: ReturnType<typeof cellEdges>;
};
export type CellBlock = Entry[];

const writable = (ed: Editor, it: Item) => it.type === 'table' && !it.calendar && !isLocked(it)
  && !(it.host && isLocked(ed.board.get(it.host))) && !ed.looking && !ed.editingId;
const inherited = (it: Item, key: typeof CELL_FORMAT[number]) =>
  key === 'bg' || key === 'bgo' ? undefined : it[key];

/** Keep a snapshot of only the selected cells, including gaps and inherited formatting. */
export function copyCellBlock(it: Item, cells: number[]): CellBlock | undefined {
  if (it.type !== 'table' || it.calendar || !cells.length || cells.length > MAX_CELLS) return;
  const n = colsOf(it).length, size = n * rowsOf(it).length;
  const indices = [...new Set(cells)].filter(i => Number.isInteger(i) && i >= 0 && i < size).sort((a, b) => a - b);
  if (!indices.length) return;
  const top = Math.floor(indices[0] / n), left = Math.min(...indices.map(i => i % n));
  return indices.map(i => {
    const own = it.cellFmt?.[i], style: Entry['style'] = {};
    for (const key of CELL_FORMAT) {
      const value = own && key in own ? own[key] : inherited(it, key);
      if (value != null) style[key] = value;
    }
    return { row: Math.floor(i / n) - top, col: i % n - left, text: cellText(it, i), style, edges: cellEdges(it, i) };
  });
}

function validBlock(value: unknown): value is CellBlock {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_CELLS && value.every(c =>
    c && Number.isSafeInteger(c.row) && c.row >= 0 && c.row < MAX_CELLS &&
    Number.isSafeInteger(c.col) && c.col >= 0 && c.col < MAX_CELLS && typeof c.text === 'string' &&
    c.style && typeof c.style === 'object' && Object.values(c.style).every(v =>
      typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v)) &&
    ['top', 'right', 'bottom', 'left'].every(side =>
      typeof c.edges?.[side]?.color === 'string' && Number.isFinite(c.edges[side].opacity)));
}

/** Grow right/down once before remapping indices. Overlapping copies always read the original block. */
export function withCellBlock(it: Item, block: CellBlock, start: number) {
  const cols = colsOf(it).length, rows = rowsOf(it).length;
  if (it.type !== 'table' || it.calendar || !block.length || !Number.isInteger(start) || start < 0 || start >= cols * rows) return null;
  const top = Math.floor(start / cols), left = start % cols;
  const n = Math.max(cols, left + 1 + Math.max(...block.map(c => c.col)));
  const m = Math.max(rows, top + 1 + Math.max(...block.map(c => c.row)));
  if (n * m > MAX_CELLS) return null;
  const patch = withCounts(it, n, m);
  const cells = patch.cells ?? Array.from({ length: n * m }, (_, i) => cellText(it, i));
  const fmt = patch.cellFmt ?? Array.from({ length: n * m }, (_, i) => patch.cells ? null : it.cellFmt?.[i] ?? null);
  const selected = block.map(c => (top + c.row) * n + left + c.col);
  const next = { ...it, ...patch };
  block.forEach(({ text, style, edges }, j) => {
    const i = selected[j], own: Entry['style'] = {};
    cells[i] = text;
    for (const key of CELL_FORMAT) {
      if (style[key] !== inherited(it, key)) own[key] = style[key] ?? null;
    }
    fmt[i] = Object.keys(own).length ? own : null;
    pasteCellEdges(next, fmt, i, edges);
  });
  return { patch: { ...patch, cells, cellFmt: fmt.some(Boolean) ? fmt : undefined }, selected };
}

export function pasteCellBlock(ed: Editor, block: unknown) {
  if (!labOn('tableCopy') || !validBlock(block)) return;
  const it = ed.selection.size === 1 && ed.selectedItems()[0];
  if (!it || !writable(ed, it) || !ed.cells.length) return;
  const n = colsOf(it).length;
  const start = Math.min(...ed.cells.map(i => Math.floor(i / n))) * n + Math.min(...ed.cells.map(i => i % n));
  ed.lastTap = { id: '', t: 0 };
  commitTableCopy(ed, it, withCellBlock(it, block, start));
}

function targetCell(ed: Editor, w: Point) {
  const it = hitItem(ed.shown(), w, ed.cam.z);
  if (!it || !writable(ed, it)) return;
  const index = cellAt(it, toLocal(it, w));
  if (index != null) return { it, index };
}

/** Alt-drag carries the grabbed cell, keeping its offset inside the selection. */
export function beginCellCopy(ed: Editor, from: Point) {
  if (!ed.cells.length || ed.selection.size !== 1 || !labOn('tableCopy')) return;
  const origin = targetCell(ed, from);
  if (!origin || !ed.selection.has(origin.it.id) || !ed.cells.includes(origin.index)) return;
  const block = copyCellBlock(origin.it, ed.cells);
  if (!block) return;
  const cols = colsOf(origin.it).length;
  const dr = Math.floor(origin.index / cols) - Math.floor(Math.min(...ed.cells) / cols);
  const dc = origin.index % cols - Math.min(...ed.cells.map(i => i % cols));
  const target = (at: Point) => {
    const cell = targetCell(ed, at);
    if (!cell || (cell.it.id === origin.it.id && cell.index === origin.index)) return;
    const { it, index } = cell, n = colsOf(it).length;
    const r = Math.max(0, Math.floor(index / n) - dr), c = Math.max(0, index % n - dc);
    return { it, start: r * n + c };
  };
  let preview: ReturnType<typeof target>;
  return {
    move(at: Point) {
      const dest = target(at);
      if (preview?.it === dest?.it && preview?.start === dest?.start) return;
      preview = dest;
      const result = dest && withCellBlock(dest.it, block, dest.start);
      const patch = dest && result && inDocLimit(dest.it, result.patch);
      ed.previewTables(dest && patch ? [{ ...dest.it, ...patch }] : [], result?.selected);
    },
    finish(at?: Point) {
      ed.previewTables([]);
      const dest = at && target(at);
      if (dest) commitTableCopy(ed, dest.it, withCellBlock(dest.it, block, dest.start));
    },
  };
}
