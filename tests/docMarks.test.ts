import { afterAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../src/model/board';
import { Editor } from '../src/editor/editor';
import { appendDocInk } from '../src/labs/docInk';
import { beginInkSpace, finishInkSpace, moveInkSpace } from '../src/labs/docInkSpace';
import { docLines, lineSpan, showPage, textArea } from '../src/labs/docPage';
import { objectsIn, tidyDocObjects, withObject } from '../src/labs/docObjects';
import { markPaths, placedMarks } from '../src/labs/docMarks';
import { eraseDocMarks } from '../src/labs/eraseArea';
import { eraseAlong } from '../src/editor/gestures';
import { newTable, cellRect } from '../src/model/table';
import { withInserted, withMoved, withRemoved } from '../src/labs/tableMove';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
afterAll(() => vi.unstubAllGlobals());

function setup(text = 'First ticket here') {
  const board = new Board(), ed = new Editor(board);
  const doc = ed.newItem('page', 30, 40, { text });
  board.add(doc);
  ed.setTool('marker');
  const sheet = () => board.get(doc.id)!;
  const area = textArea(doc), left = doc.x + area.x, y = doc.y + area.y + 10;
  const stroke = (x: number, y: number, dx: number, dy = 0, hl = true) =>
    appendDocInk(ed, ed.newItem('ink', x - 2, y - 2, { x: x - 2, y: y - 2, w: dx + 4, h: dy + 4, sw: 4,
      pts: [2, 2, dx + 2, dy + 2], color: '#fdbb05', fo: .35, hl }));
  const table = () => {
    const t = ed.newItem('table', left, y + 20, { ...newTable(3, 3), inDoc: doc.id });
    board.add(t);
    board.update(doc.id, withObject({ text, rs: undefined, links: undefined }, t.id, 0));
    tidyDocObjects(board);
    return () => board.get(t.id)!;
  };
  return { board, ed, doc, sheet, left, y, stroke, table };
}

describe('ink in document margins', () => {
  it('starts a space only on the actual text, including right-aligned lines', () => {
    const { board, ed, doc, sheet, left, y } = setup('Right\n');
    ed.setTool('pen');
    board.update(doc.id, { ta: 'right' });
    const x = lineSpan(sheet(), docLines(sheet())[0]).x + 3;
    expect(beginInkSpace(ed, sheet(), { x, y })).toBeTruthy();
    for (const p of [{ x: left, y }, { x: left - 40, y }, { x, y: y + 26 }])
      expect(beginInkSpace(ed, sheet(), p)).toBeNull();
  });

  it('keeps margin notes on the sheet without adding paragraphs or moving text', () => {
    const { ed, sheet, doc, stroke, y, board } = setup();
    ed.setTool('pen');
    const lines = docLines(doc);
    for (const [x, top] of [[50, y], [doc.x + doc.w - 40, y], [220, 53], [220, doc.y + doc.h - 42]]) {
      expect(stroke(x, top, 20, 18, false)).toBe(true);
      expect(markPaths(sheet()).at(-1)!.pts[0].x).toBeCloseTo(x);
      expect(markPaths(sheet()).at(-1)!.pts[0].y).toBeCloseTo(top);
    }
    expect(board.list()).toHaveLength(1);
    expect(docLines(sheet())).toEqual(lines);
    expect(sheet().text).toBe(doc.text);
    eraseAlong(ed, { x: 54, y }, { x: 58, y: y + 15 });
    expect(sheet().docMarks).toHaveLength(3);
  });

  it('inserts pen strokes above the embedded table even when starting on its bottom row', () => {
    const { board, sheet, stroke, ed, table, doc } = setup('Heading\nAfter');
    const read = table(), grid = read(), x = grid.x + 15, y = grid.y + grid.h - 29;
    stroke(x, y, 50);
    ed.setTool('pen');
    expect(stroke(x, y, 62, 14, false)).toBe(true);
    tidyDocObjects(board);
    const [drawing, other] = objectsIn(sheet());
    const ink = () => board.get(drawing)!;
    expect(other).toBe(grid.id);
    expect(ink().inDoc).toBe(doc.id);
    expect(ink().y + ink().docInk![0].pts[1]).toBeCloseTo(y);
    expect(read().y).toBeGreaterThan(ink().y + ink().h);
    expect(markPaths(read())[0].pts[0].y).toBeCloseTo(y + read().y - grid.y);
    expect(stroke(x + 90, read().y + 10, 24, 11, false)).toBe(true);
    tidyDocObjects(board);
    expect(ink().docInk).toHaveLength(2);
    expect(objectsIn(sheet())).toEqual([drawing, grid.id]);
    const inkY = ink().y, tableY = read().y;
    board.update(doc.id, { text: 'Intro\n' + sheet().text, rs: sheet().rs?.map(r => ({ ...r, s: r.s + 6, e: r.e + 6 })) });
    tidyDocObjects(board);
    expect(ink().y).toBeGreaterThan(inkY);
    expect(read().y - tableY).toBeCloseTo(ink().y - inkY);
    board.undo();
    board.undo();
    board.undo();
    tidyDocObjects(board);
    expect(read().y).toBeCloseTo(grid.y);
    expect(objectsIn(sheet())).toEqual([grid.id]);
    expect(read().docMarks).toHaveLength(1);
  });

  it('widens a drawing into both side margins without moving earlier strokes', () => {
    const { ed, sheet, stroke, y, board, doc } = setup();
    ed.setTool('pen');
    stroke(200, y + 60, 40, 40, false);
    const id = objectsIn(sheet())[0];
    stroke(65, y + 60, 730, 35, false);
    tidyDocObjects(board);
    const block = board.get(id)!;
    expect(block.inkFull).toBe(true);
    expect(block.x).toBe(doc.x);
    expect(block.docInk![0].pts[0] + block.x).toBeCloseTo(200);
    expect(block.docInk![1].pts[0] + block.x).toBeCloseTo(65);
    expect(block.docInk![1].pts[2] + block.x).toBeCloseTo(795);
    expect(beginInkSpace(ed, sheet(), { x: 60, y: y + 65 })).toBeNull();
  });
});

describe('highlighter inside documents', () => {
  it('attaches to a word, follows edits before it and resizes over its replacement', () => {
    const { ed, board, sheet, doc, stroke, y } = setup();
    const word = lineSpan(doc, docLines(doc)[0], 6, 12);
    stroke(word.x + 1, y, word.w - 2);
    const paths = () => markPaths(sheet(), 0);
    expect(board.list()).toHaveLength(1);
    expect(paths()[0].mark.anchor).toEqual({ s: 6, e: 12 });
    expect(paths()[0].pts[0].x).toBeCloseTo(word.x + 1);
    board.update(doc.id, { text: 'New line\n' + doc.text });
    expect(paths()[0].pts[0].y - y).toBeCloseTo(word.h);
    board.update(doc.id, { text: 'New line\nFirst reservation here' });
    expect(paths()[0].mark.anchor).toEqual({ s: 15, e: 26 });
    expect(paths()[0].pts[1].x).toBeGreaterThan(word.x + word.w);
    const before = paths()[0].pts[0];
    ed.setTool('pen');
    const g = beginInkSpace(ed, sheet(), before)!;
    moveInkSpace(ed, g, { x: before.x, y: before.y + 90 });
    expect(markPaths(g.preview)[0].pts[0].y).toBeCloseTo(before.y + 90);
    finishInkSpace(ed, g);
    expect(paths()[0].pts[0].y).toBeCloseTo(before.y + 90);
    board.undo();
    expect(paths()[0].pts[0].y).toBeCloseTo(before.y);
    board.update(doc.id, { text: 'New line\nFirst  here' });
    expect(paths()).toHaveLength(0);
    board.undo();
    expect(paths()).toHaveLength(1);
  });

  it('limits a replacement to the marked word when several edits are saved together', () => {
    const { board, sheet, stroke, left, doc, y } = setup('First ticket here');
    stroke(left + 60, y, 34);
    const marked = () => {
      const a = sheet().docMarks![0].anchor;
      return 's' in a ? sheet().text!.slice(a.s, a.e) : undefined;
    };
    expect(marked()).toBe('ticket');
    board.update(doc.id, { text: 'Intro\nFirst booking here\nOutro' });
    expect(marked()).toBe('booking');
    board.update(doc.id, { text: 'Intro\nSecond reservation there\nOutro' });
    expect(marked()).toBe('reservation');
  });

  it('wraps a long mark and follows the text to a later page without erasing through pages', () => {
    const { sheet, board, doc, stroke, left, y, ed } = setup('First ticket here');
    stroke(left + 1, y, 140);
    board.update(doc.id, { w: 380, fs: 40 });
    expect(markPaths(sheet())).toHaveLength(3);
    board.update(doc.id, { w: doc.w, fs: 16, text: 'Extra\n'.repeat(48) + doc.text });
    expect(markPaths(sheet(), 0)).toHaveLength(0);
    const path = markPaths(sheet(), 1)[0];
    eraseDocMarks(ed, sheet(), path.pts[0], path.pts[1], 10, true);
    expect(sheet().docMarks).toHaveLength(1);
    showPage(doc.id, 1);
    eraseDocMarks(ed, sheet(), path.pts[0], path.pts[1], 10, true);
    expect(sheet().docMarks).toBeUndefined();
  });

  it('keeps the two pieces after soft erasing attached on reopen and undo', () => {
    const { ed, board, sheet, doc, stroke, left, y } = setup();
    stroke(left + 3, y, 138);
    const pt = { x: left + 65, y };
    eraseDocMarks(ed, sheet(), pt, pt, 8, false);
    expect(markPaths(sheet())).toHaveLength(2);
    board.update(doc.id, { text: 'Intro\n' + doc.text });
    const copy = new Board();
    Y.applyUpdate(copy.doc, Y.encodeStateAsUpdate(board.doc));
    const paths = markPaths(copy.get(doc.id)!);
    expect(paths).toHaveLength(2);
    expect(paths.every(p => p.pts[0].y > y)).toBe(true);
    board.undo();
    board.undo();
    expect(markPaths(sheet())).toHaveLength(1);
  });

  it('moves a mark with its edited cell, including inserted and rearranged columns', () => {
    const { board, table, stroke, ed } = setup();
    const read = table(), t = read(), box = cellRect(t, 4);
    stroke(box.x + 15, box.y + 11, 52);
    expect(read().docMarks?.[0].anchor).toEqual({ row: 1, col: 1 });
    const cells = [...t.cells!];
    cells[4] = 'Edited';
    board.update(t.id, { cells });
    board.update(t.id, withInserted(read(), 'row', 0));
    board.update(t.id, withMoved(read(), 'col', 1, 2));
    expect(read().docMarks?.[0].anchor).toEqual({ row: 2, col: 2 });
    const next = cellRect(read(), 8);
    const pt = markPaths(read())[0].pts[0];
    expect(pt.x).toBeCloseTo(next.x + 15);
    expect(pt.y).toBeCloseTo(next.y + 11);
    board.update(t.id, withRemoved(read(), 'col', 2));
    expect(markPaths(read())).toHaveLength(0);
    board.undo();
    eraseDocMarks(ed, read(), pt, pt, 5, true);
    expect(read().docMarks).toBeUndefined();
    expect(read().cells![8]).toBe('Edited');
  });

  it('joins a horizontal stroke across cells, adjusts to resized cells and erases as one', () => {
    const { board, table, stroke, ed } = setup();
    const read = table(), t = read();
    stroke(t.x + 5, t.y + 14, 270);
    expect(placedMarks(read())).toHaveLength(3);
    expect(markPaths(read())).toHaveLength(1);
    board.update(t.id, { cols: [160, 80, 120] });
    expect(markPaths(read())[0].pts[0].x).toBeCloseTo(t.x + 5 * 160 / 120);
    const p = { x: t.x + 200, y: t.y + 14 };
    eraseDocMarks(ed, read(), p, p, 5, true);
    expect(read().docMarks).toBeUndefined();
  });

  it('draws across the edge of a table from a margin and undoes the whole erasure', () => {
    const { board, sheet, table, stroke, ed } = setup();
    const read = table(), t = read(), y = t.y + 17;
    stroke(t.x - 40, y, 190);
    expect(sheet().docMarks?.[0].anchor).toEqual({ page: 0 });
    expect(read().docMarks?.map(m => m.anchor)).toEqual([{ row: 0, col: 0 }, { row: 0, col: 1 }]);
    const p = { x: t.x + 34, y };
    eraseDocMarks(ed, read(), p, p, 5, true);
    expect(read().docMarks).toBeUndefined();
    expect(sheet().docMarks).toBeUndefined();
    board.undo();
    expect(markPaths(read())).toHaveLength(1);
    expect(markPaths(sheet())).toHaveLength(1);
    board.undo();
    expect(read().docMarks).toBeUndefined();
    expect(sheet().docMarks).toBeUndefined();
  });

  it('leaves canvas text and standalone tables alone', () => {
    const { board, ed, stroke } = setup();
    board.add(ed.newItem('table', 960, 100, newTable()));
    board.add(ed.newItem('text', 960, 400, { text: 'Hello' }));
    expect(stroke(970, 112, 80)).toBe(false);
    expect(stroke(970, 412, 30)).toBe(false);
  });
});
