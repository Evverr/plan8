import { afterAll, describe, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import { Editor } from '../src/editor/editor';
import { onKeyDown, onPaste } from '../src/editor/keys';
import { copyableLines, withCopies } from '../src/labs/tableCopy';
import { beginCellCopy, copyCellBlock, withCellBlock } from '../src/labs/tableCellsCopy';
import { cellEdges } from '../src/labs/tableGrid';
import { copyGripAt, endGrip, moveGrip, startGrip } from '../src/labs/tableMove';
import { cellAt, cellItem, cellRect, freshTable, lineAt, movedLines, newTable, withCellFormat, withCount, withScale, withTableFormat } from '../src/model/table';
import type { Item } from '../src/model/types';

const table = (extra: Partial<Item> = {}): Item => ({ id: 't', type: 'table', x: 0, y: 0, z: 0, ...newTable(), ...extra } as Item);

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
afterAll(() => vi.unstubAllGlobals());

describe('copy table cells and lines', () => {
  const t = table({ cols: [100, 120, 140], rows: [30, 40, 50], cells: [...'abcdefghi'],
    cellFmt: [null, { bg: 'red', fw: 700, edges: { left: { color: 'blue' } } }] });
  function setup(cells: number[]) {
    const board = new Board();
    board.add(t);
    const ed = new Editor(board);
    ed.cam = { x: 0, y: 0, z: 1 };
    ed.selection = new Set([t.id]);
    ed.cells = cells;
    ed.cellAnchor = cells[0];
    return ed;
  }
  it('copies a formatted block, grows both axes, and undoes the paste as one action', () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const ed = setup([4, 3, 1, 0]);
    expect(ed.copy()).toBe(true);
    ed.cells = [8];
    ed.cellAnchor = 8;
    ed.pasteHere();
    const next = ed.board.get('t')!;
    expect(next.cells).toEqual(['a','b','c','', 'd','e','f','', 'g','h','a','b', '','','d','e']);
    expect(next).toMatchObject({ w: 500, h: 170, cols: [100,120,140,140], rows: [30,40,50,50] });
    expect(next.cellFmt?.[11]).toMatchObject({ bg: 'red', fw: 700 });
    expect(cellEdges(next, 10).right).toEqual(cellEdges(t, 0).right);
    expect(ed.cells).toEqual([10, 11, 14, 15]);
    ed.undo();
    expect(ed.board.get('t')?.cells).toEqual(t.cells);
    expect(ed.cells).toEqual([8]);
    ed.redo();
    expect(ed.cells).toEqual([10, 11, 14, 15]);
    expect(ed.board.list()).toHaveLength(1);
  });
  it('copies inherited formatting and a shared edge to another table, replacing old styles', () => {
    const block = copyCellBlock({ ...t, fs: 22, sc: 'green' }, [0])!;
    const other = table({ fs: 14, fw: 700, cellFmt: [null, { fi: true, bg: 'red' }, { edges: { left: { color: 'red' } } }] });
    const next = { ...other, ...withCellBlock(other, block, 1)!.patch };
    expect(cellItem(next, 1)).toMatchObject({ text: 'a', fs: 22, fw: undefined });
    expect(next.cellFmt?.[1]?.bg).toBeUndefined();
    expect(cellEdges(next, 2).left?.color).toBe('blue');
    expect(cellEdges(next, 1).bottom?.color).toBe('green');
    expect(other.cellFmt?.[2]?.edges).toEqual({ left: { color: 'red' } });
  });
  it('pastes a keyboard copy into a different table, respecting locked destinations', () => {
    let copied = '';
    vi.stubGlobal('navigator', { clipboard: { writeText: async (s: string) => { copied = s; } } });
    const ed = setup([1]);
    ed.lastTap = { id: 't', t: 20 };
    onKeyDown(ed, { key: 'c', code: 'KeyC', metaKey: true } as KeyboardEvent);
    expect(ed.lastTap.id).toBe('');
    expect(copied).toContain('planx-copy:');
    const paste = () => onPaste(ed, { clipboardData: { getData: () => copied }, preventDefault() {} } as unknown as ClipboardEvent);
    ed.board.add(table({ id: 'dest', x: 600, lock: true }));
    ed.setSelection(['dest']);
    ed.pickCell(3, 'one');
    paste();
    expect(ed.board.get('dest')?.cells?.[3]).toBe('');
    ed.board.update('dest', { lock: false });
    paste();
    expect(ed.board.get('dest')?.cells?.[3]).toBe('b');
    expect(ed.board.get('dest')?.cellFmt?.[3]).toMatchObject({ bg: 'red', fw: 700 });
    expect(ed.board.list()).toHaveLength(2);
  });
  it('preserves holes, snapshots overlapping copies and refuses oversized grids', () => {
    const block = copyCellBlock(t, [0,1,3])!;
    expect(withCellBlock(t, block, 1)?.patch.cells).toEqual([...'aabddfghi']);
    expect(withCellBlock(t, [{ ...block[0], row: 9999 }], 1)).toBeNull();
    expect(t.cells).toEqual([...'abcdefghi']);
  });
  it('previews Alt-drag, cancels cleanly and uses the grabbed cell as the drop anchor', () => {
    const ed = setup([1, 4]);
    const p = { x: 150, y: 54 }, q = { x: 280, y: 100 };
    const drag = beginCellCopy(ed, p)!;
    drag.move(q);
    expect(ed.tablePreview('t')?.cells).toEqual([...'abcdebghe']);
    expect(ed.board.get('t')?.cells).toEqual(t.cells);
    drag.finish();
    expect(ed.tablePreview('t')).toBeUndefined();
    const copy = beginCellCopy(ed, { x: 150, y: 20 })!;
    copy.finish(q);
    expect(ed.board.get('t')?.cells).toEqual([...'abcdefghb', '', '', 'e']);
    expect(ed.board.get('t')?.cellFmt?.[8]).toMatchObject({ bg: 'red', fw: 700 });
    expect(ed.cells).toEqual([8, 11]);
  });
  it('copies a column with styling, selects the copy, and restores indices on undo and redo', () => {
    const ed = setup([1, 4, 7]);
    ed.duplicate();
    const next = ed.board.get(t.id)!;
    expect(next).toMatchObject({ cols: [100, 120, 120, 140], w: 480, cells: [...'abbcdeefghhi'] });
    expect(next.cellFmt?.[2]).toEqual(t.cellFmt?.[1]);
    expect(ed.cells).toEqual([2, 6, 10]);
    ed.undo();
    expect(ed.board.get(t.id)?.cells).toEqual(t.cells);
    expect(ed.cells).toEqual([1, 4, 7]);
    ed.redo();
    expect(ed.cells).toEqual([2, 6, 10]);
    expect(ed.board.list()).toHaveLength(1);
  });
  it('uses arrow direction, including non-contiguous rows in table order', () => {
    const ed = setup([8, 7, 6, 2, 1, 0]);
    ed.duplicateArrow(-1, 0);
    expect(ed.board.list()).toHaveLength(1);
    expect(ed.board.get(t.id)?.rows).toEqual(t.rows);
    ed.duplicateArrow(0, -1);
    expect(ed.board.get(t.id)).toMatchObject({ rows: [30, 50, 30, 40, 50], h: 200, cells: [...'abcghiabcdefghi'] });
    expect(ed.cells).toEqual([0, 1, 2, 3, 4, 5]);
    const left = setup([0, 3, 6]);
    left.duplicateArrow(-1, 0);
    expect(left.board.get(t.id)?.cells?.join('')).toBe('aabcddefgghi');
    expect(left.cells).toEqual([0, 4, 8]);
  });
  it('copies by dragging from the selected cells, never deletes on a cancelled or outside drop', () => {
    const ed = setup([3, 4, 5]), p = { x: 150, y: 54 };
    expect(copyGripAt(ed, { x: 150, y: 95 })).toBeNull();
    const grip = copyGripAt(ed, p)!;
    expect(grip).toEqual({ id: 't', axis: 'row', index: 1 });
    for (const y of [54, 350, 120, 119]) {
      startGrip(ed, grip, p, true);
      moveGrip(ed, { x: p.x, y });
      endGrip(ed, y === 120);
      if (y !== 119) expect(ed.board.get(t.id)?.cells).toEqual(t.cells);
    }
    expect(ed.board.get(t.id)?.cells?.join('')).toBe('abcdefghidef');
    expect(ed.cells).toEqual([9, 10, 11]);
  });
  it('inserts a copy at the nearest boundary when an Alt-drag starts on a grip', () => {
    const ed = setup([1, 4, 7]);
    const grip = { id: t.id, axis: 'col' as const, index: 1 };
    startGrip(ed, grip, { x: 160, y: -7 }, true);
    moveGrip(ed, { x: 352, y: -7 });
    endGrip(ed);
    expect(ed.board.get(t.id)).toMatchObject({ cols: [100, 120, 140, 120], cells: [...'abcbdefeghih'] });
    expect(ed.cells).toEqual([3, 7, 11]);
    ed.undo();
    startGrip(ed, grip, { x: 160, y: -7 });
    moveGrip(ed, { x: 352, y: -7 });
    endGrip(ed);
    expect(ed.board.get(t.id)?.cols).toEqual([100, 140, 120]);
  });
  it('handles narrow tables and excludes incomplete selections, locked tables and excessive sizes', () => {
    expect(copyableLines(t, [1, 4])).toBeNull();
    expect(copyableLines({ ...t, lock: true }, [1, 4, 7])).toBeNull();
    expect(copyableLines({ ...t, cols: [90] }, [0, 1, 2])).toEqual({ axis: 'col', lines: [0] });
    expect(withCopies({ ...t, rows: Array(2501).fill(25) }, { axis: 'col', lines: [1] }, 2)).toBeNull();
  });
});

describe('table', () => {
  it('finds cells and their boxes row by row', () => {
    const t = table();
    expect(cellAt(t, { x: 130, y: 45 })).toBe(4);
    expect(cellRect(t, 5)).toEqual({ x: 240, y: 40, w: 120, h: 40 });
    expect(cellAt(t, { x: 400, y: 10 })).toBeNull();
  });

  it('grabs the line after a column or row, outer ones included', () => {
    const t = table();
    expect(lineAt(t, { x: 121, y: 60 }, 4, 1)).toEqual({ axis: 'col', index: 0 });
    expect(lineAt(t, { x: 359, y: 60 }, 4, 1)).toEqual({ axis: 'col', index: 2 });
    expect(lineAt(t, { x: 60, y: 80 }, 4, 1)).toEqual({ axis: 'row', index: 1 });
    expect(lineAt(t, { x: 60, y: 60 }, 4, 1)).toBeNull();
  });

  it('allows all lines when one cell reaches both screen size thresholds', () => {
    const t = table({ cols: [150, 400, 170], rows: [100, 90, 200], w: 720, h: 390 });
    const at = { x: 150, y: 50 };
    expect(lineAt(t, at, 5, 0.1)).toEqual({ axis: 'col', index: 0 });
    expect(lineAt(t, { x: 40, y: 100 }, 5, 0.1)).toEqual({ axis: 'row', index: 0 });
    expect(lineAt({ ...t, cols: [150, 399, 170], w: 719 }, at, 5, 0.1)).toBeNull();
    expect(lineAt({ ...t, rows: [100, 90, 199], h: 389 }, at, 5, 0.1)).toBeNull();
    expect(lineAt(table(), { x: 120, y: 60 }, 10, 0.5)).toEqual({ axis: 'col', index: 0 });
  });

  it('keeps the size in step with the columns and rows', () => {
    const t = table();
    expect(withScale(t, 720, 60)).toEqual({ cols: [240, 240, 240], rows: [20, 20, 20], w: 720, h: 60 });
  });

  it('adds and removes the last column or row, keeping the text in its cells', () => {
    const t = table({ cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] });
    expect(withCount(t, 'col', 1).cells).toEqual(['a', 'b', 'c', '', 'd', 'e', 'f', '', 'g', 'h', 'i', '']);
    expect(withCount(t, 'col', -1).cells).toEqual(['a', 'b', 'd', 'e', 'g', 'h']);
    expect(withCount(t, 'row', 1)).toMatchObject({ rows: [40, 40, 40, 40], h: 160 });
    expect(withCount(t, 'row', -1).cells).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(withCount(table({ cols: [100], cells: ['x', 'y', 'z'] }), 'col', -1)).toEqual({});
  });
  it('moves picked lines together, keeping the gaps between them', () => {
    // Lines 0 and 2 move right by 30: the column between keeps its size, the one after line 0 shrinks.
    expect(movedLines([100, 100, 100, 100], [0, 2], 30, 24)).toEqual([130, 70, 130, 100]);
    // Lines 0 and 1 together: the second column keeps its width.
    expect(movedLines([100, 100, 100], [0, 1], 30, 24)).toEqual([130, 100, 100]);
    // Held back so the shrinking column stays at least the minimum.
    expect(movedLines([100, 50, 100], [0, 2], 40, 24)).toEqual([126, 24, 126]);
  });
  it('keeps each cell its own formatting', () => {
    const t = { id: 't', type: 'table', x: 0, y: 0, z: 0, ...newTable(2, 2) } as Item;
    const bold = { ...t, ...withCellFormat(t, 1, { fw: 700 }) } as Item;
    expect(cellItem(bold, 1).fw).toBe(700);
    expect(cellItem(bold, 0).fw).toBeUndefined();
    // A new column keeps cell 1's formatting with its text (it's now the second cell of three); its top
    // cell is formatted as the one before it (the header going on), the rest are plain.
    const wider = { ...bold, ...withCount(bold, 'col', 1) } as Item;
    expect(wider.cellFmt?.[1]).toEqual({ fw: 700 });
    expect(wider.cellFmt?.[2]).toEqual({ fw: 700 });
    expect(wider.cellFmt?.[5]).toBeNull();
    // Formatting the whole table takes the field off every cell.
    expect(withTableFormat(bold, { fw: 400 })).toEqual({ fw: 400, cellFmt: undefined });
    // On an italic table, a cell set back to upright keeps upright.
    const italic = { ...t, fi: true } as Item;
    expect(cellItem({ ...italic, ...withCellFormat(italic, 0, { fi: undefined }) } as Item, 0).fi).toBeUndefined();
  });
});

describe('table rows and columns moved ("Перестановка в таблице")', () => {
  it('takes a column with its width, text and formatting', async () => {
    const { withMoved } = await import('../src/labs/tableMove');
    const t = table({ cols: [100, 120, 140], cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], cellFmt: [{ fw: 700 }, null, null, null, null, null, null, null, null] });
    const p = withMoved(t, 'col', 0, 2);
    expect(p.cols).toEqual([120, 140, 100]);
    expect(p.cells).toEqual(['b', 'c', 'a', 'e', 'f', 'd', 'h', 'i', 'g']);
    expect(p.cellFmt?.[2]).toEqual({ fw: 700 });
    expect(p.cellFmt?.[0]).toBeNull();
  });

  it('takes a column or row away with its cells, but not the last one', async () => {
    const { withRemoved } = await import('../src/labs/tableMove');
    const t = table({ cols: [100, 120, 140], cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], cellFmt: [null, { fw: 700 }, null, null, null, null, null, null, null] });
    expect(withRemoved(t, 'col', 0)).toEqual({ cols: [120, 140], w: 260, cells: ['b', 'c', 'e', 'f', 'h', 'i'], cellFmt: [{ fw: 700 }, null, null, null, null, null] });
    expect(withRemoved(t, 'row', 1)).toMatchObject({ rows: [40, 40], h: 80, cells: ['a', 'b', 'c', 'g', 'h', 'i'] });
    expect(withRemoved(table({ cols: [100], cells: ['x', 'y', 'z'] }), 'col', 0)).toEqual({});
  });

  it('takes a row back over the others', async () => {
    const { withMoved } = await import('../src/labs/tableMove');
    const t = table({ rows: [40, 50, 60], cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] });
    const p = withMoved(t, 'row', 2, 0);
    expect(p.rows).toEqual([60, 40, 50]);
    expect(p.cells).toEqual(['g', 'h', 'i', 'a', 'b', 'c', 'd', 'e', 'f']);
    expect(p.cellFmt).toBeUndefined();
  });
});

describe('a row or column put in between ("Перестановка в таблице")', () => {
  it('puts an empty column in, as wide as the one before it, the header going on, the table wider', async () => {
    const { withInserted } = await import('../src/labs/tableMove');
    const t = table({ cols: [100, 120, 140], cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], cellFmt: [{ fw: 700 }, null, null, null, null, null, null, null, null] });
    const p = withInserted(t, 'col', 1);
    expect(p.cols).toEqual([100, 100, 120, 140]);
    expect(p.w).toBe(460);
    expect(p.cells).toEqual(['a', '', 'b', 'c', 'd', '', 'e', 'f', 'g', '', 'h', 'i']);
    expect(p.cellFmt?.[1]).toEqual({ fw: 700 });
    expect(p.cellFmt?.[5]).toBe(null);
  });
  it('puts an empty row in, before the first too', async () => {
    const { withInserted } = await import('../src/labs/tableMove');
    const t = table({ cols: [100, 120, 140], cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] });
    const p = withInserted(t, 'row', 0);
    expect(p.rows?.length).toBe(4);
    expect(p.cells).toEqual(['', '', '', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
    expect(withInserted(t, 'row', 3).cells?.slice(9)).toEqual(['', '', '']);
  });
});

describe('a table as one is drawn', () => {
  it('is 4 by 5, with a bold light blue header and faint black lines, fainter down between columns', () => {
    const t = freshTable();
    expect(t.cellFmt).toEqual([0, 1, 2, 3].map(() => ({ bg: 'blue', bgo: 0.3, fw: 700 })));
    expect(t).toMatchObject({ sc: 'ink', so: 0.08, vc: 'ink', vo: 0.04, w: 480, h: 200 });
  });
});

describe('whole rows and columns picked ("Удаление строк и столбцов")', () => {
  it('finds them, and takes them away', async () => {
    const { wholeLines, withoutLines } = await import('../src/labs/tableCut');
    const t = table({ cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] });
    expect(wholeLines(t, [1, 4, 7])).toEqual({ axis: 'col', lines: [1] });
    expect(wholeLines(t, [0, 2, 3, 5, 6, 8])).toEqual({ axis: 'col', lines: [0, 2] });
    expect(wholeLines(t, [3, 4, 5, 6, 7, 8])).toEqual({ axis: 'row', lines: [1, 2] });
    expect(wholeLines(t, [0, 1, 4])).toBeNull();
    // Every cell: neither way leaves any.
    expect(wholeLines(t, [0, 1, 2, 3, 4, 5, 6, 7, 8])).toBeNull();
    expect(withoutLines(t, 'col', [0, 2])).toMatchObject({ cols: [120], w: 120, cells: ['b', 'e', 'h'] });
  });
});
