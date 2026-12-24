import { afterAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../src/model/board';
import { press, dragByFinger } from '../src/editor/press';
import { endGesture, moveGesture } from '../src/editor/gestures';
import { Editor } from '../src/editor/editor';
import { beginInkSpace, finishInkSpace, inkSpaceItems, moveInkSpace, type InkSpace } from '../src/labs/docInkSpace';
import { appendDocInk, finishDocInk, resumeDrawingAt } from '../src/labs/docInk';
import { objectsIn, slotOf, tidyDocObjects } from '../src/labs/docObjects';
import { docLines, lineSpan, pageShown, showPage, textArea } from '../src/labs/docPage';
import { eraseDocInk } from '../src/labs/eraseArea';
import { defaultLabOn, SETTINGS_LABS, setLab } from '../src/labs/labs';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
afterAll(() => vi.unstubAllGlobals());

function setup(text = 'Before') {
  const board = new Board(), ed = new Editor(board);
  const page = ed.newItem('page', 0, 0, { text });
  board.add(page);
  ed.setTool('pen');
  const draw = (x = 180, y = 200, w = 100, h = 2) => {
    const stroke = ed.newItem('ink', x, y, { w, h, color: '#183382', sw: 2, pts: [1, 1, w - 1, h - 1] });
    return appendDocInk(ed, stroke);
  };
  const sheet = () => board.get(page.id)!;
  const ink = () => board.get(objectsIn(sheet())[0])!;
  return { board, ed, sheet, draw, ink };
}

describe('making space with the pen on text', () => {
  function textGesture(text = 'Before\nAfter') {
    const s = setup(text);
    const area = textArea(s.sheet());
    const grab = (index: number) => {
      const line = docLines(s.sheet())[index];
      return beginInkSpace(s.ed, s.sheet(), { x: lineSpan(s.sheet(), line).x + 3, y: area.y + line.y + 3 })!;
    };
    const pull = (g: InkSpace, dy: number) => moveInkSpace(s.ed, g, { x: area.x / 2, y: g.start + dy });
    return { ...s, grab, pull, area };
  }

  it.each(['pen', 'touch', 'finger with a stylus'])('routes a %s text gesture at double zoom and cancels cleanly', mode => {
    const { ed, sheet, ink, board, area } = textGesture();
    ed.cam = { x: 30, y: 10, z: 2 };
    ed.canvas = {
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      getContext: () => null, hasPointerCapture: () => true,
    } as unknown as HTMLCanvasElement;
    const start = { x: 30 + 2 * (area.x + 5), y: 10 + 2 * (area.y + docLines(sheet())[1].y + 5) };
    const pointer = (type: string, dy: number) => ({ type, pointerId: 1, button: 0,
      pointerType: mode === 'pen' ? 'pen' : 'touch', clientX: start.x, clientY: start.y + dy }) as PointerEvent;
    for (const type of ['pointercancel', 'pointerup']) {
      if (mode === 'finger with a stylus') expect(dragByFinger(ed, pointer('pointermove', 20), start)).toBe(true);
      else press(ed, pointer('pointerdown', 0));
      const g = ed.gesture!;
      expect(g.type).toBe('inkSpace');
      const p = { ...start, y: start.y + 200 };
      moveGesture(ed, g, pointer('pointermove', 200), p, ed.toWorld(p.x, p.y));
      ed.pointers.clear();
      ed.gesture = null;
      endGesture(ed, g, pointer(type, 200));
      if (type === 'pointercancel') expect(board.list()).toHaveLength(1);
    }
    expect(ink().docInk).toEqual([]);
    expect(docLines(sheet())[2].y - docLines(sheet())[1].y).toBeCloseTo(100);
  });

  it('clamps to the current page and moves an embedded drawing with the following text in the preview', () => {
    const { ed, sheet, grab, pull, area, draw, ink } = textGesture();
    draw(200, 180, 100, 50);
    const first = ink();
    const g = grab(1);
    pull(g, 60);
    const shown = inkSpaceItems(ed.shown(), g);
    expect(shown.find(i => i.id === first.id)!.y).toBeCloseTo(first.y + 60);
    expect(ink().y).toBe(first.y);
    pull(g, area.h * 2);
    expect(g.guide.y).toBeCloseTo(area.y + area.h);
    expect(inkSpaceItems(ed.shown(), g).some(i => i.id === first.id)).toBe(false);
    finishInkSpace(ed, g);
    expect(slotOf(sheet(), first.id)?.page).toBe(1);
    expect(slotOf(sheet(), g.block.id)?.page).toBe(0);
  });

  it('moves the text live, saves once, accepts a stroke without reflow and undoes both actions', () => {
    const { board, ed, sheet, ink, draw, grab, pull } = textGesture();
    const g = grab(1), lines = docLines(sheet());
    const top = g.guide.y;
    pull(g, 130);
    expect(g.guide.y - top).toBeCloseTo(130);
    expect(sheet().text).toBe('Before\nAfter');
    expect(board.list()).toHaveLength(1);
    const draft = inkSpaceItems(ed.shown(), g).find(i => i.id === sheet().id)!;
    expect(docLines(draft)[0]).toEqual(lines[0]);
    expect(docLines(draft)[2].y).toBeCloseTo(lines[1].y + 130);
    finishInkSpace(ed, g);
    expect(ink().docInk).toEqual([]);
    expect(ink().id).toBe(ed.docDrawingId);
    expect(sheet().text).toBe('Before\n\nAfter');
    expect(docLines(sheet())).toEqual(docLines(draft));
    draw(300, 130, 100, 40);
    expect(ink().docInk).toHaveLength(1);
    expect(docLines(sheet())).toEqual(docLines(draft));
    board.undo();
    expect(ink().docInk).toEqual([]);
    board.undo();
    expect(board.list()).toHaveLength(1);
    expect(docLines(sheet())).toEqual(lines);
  });

  it('allows returning to the starting point or closing the empty space later', () => {
    const { ed, sheet, board, grab, pull } = textGesture();
    const g = grab(0);
    pull(g, 88);
    pull(g, 1);
    finishInkSpace(ed, g);
    expect(board.list()).toHaveLength(1);
    const next = grab(1);
    pull(next, 80);
    finishInkSpace(ed, next);
    const back = grab(2);
    pull(back, -90);
    finishInkSpace(ed, back);
    expect(board.list()).toHaveLength(1);
    expect(sheet().text).toBe('Before\nAfter');
    expect(ed.docDrawingId).toBeUndefined();
    board.undo();
    expect(objectsIn(sheet())).toHaveLength(1);
  });

  it('resizes the existing drawing from the next line without moving or clipping any ink', () => {
    const { ed, draw, grab, pull, ink, sheet } = textGesture();
    const g = grab(1);
    pull(g, 110);
    finishInkSpace(ed, g);
    draw(200, 125, 150, 60);
    const before = ink();
    const more = grab(2);
    pull(more, 100);
    finishInkSpace(ed, more);
    expect(ink().h).toBeCloseTo(before.h + 100);
    expect(objectsIn(sheet())).toEqual([before.id]);
    expect(grab(1)).toBeNull();
    const less = grab(2);
    pull(less, -300);
    finishInkSpace(ed, less);
    expect(ink().y).toBe(before.y);
    expect(ink().docInk).toEqual(before.docInk);
    expect(ink().h + ink().y).toBeCloseTo(185);
  });

  it('opens a gap at a wrapped line, preserving formatting, links and text on both sides', () => {
    const text = 'A few words '.repeat(15) + 'link';
    const { ed, grab, pull, sheet, board } = textGesture(text);
    board.update(sheet().id, { rs: [{s: 0, e: text.length, b: true}, {s: text.length, e: text.length + 1, a: 'center'}],
      links: [{s: text.length - 4, e: text.length, url: 'https://example.org/'}] });
    const lines = docLines(sheet()), g = grab(1);
    pull(g, 100);
    finishInkSpace(ed, g);
    expect(sheet().text).toBe(text.slice(0, lines[1].s) + '\n\n' + text.slice(lines[1].s));
    expect(docLines(sheet())[0].a).toBe('center');
    expect(docLines(sheet())[2].a).toBe('center');
    expect(docLines(sheet())[2].y - lines[1].y).toBeCloseTo(100);
    const link = sheet().links![0];
    expect(sheet().text!.slice(link.s, link.e)).toBe('link');
    board.undo();
    expect(sheet().text).toBe(text);
  });

  it('only starts beside content, respects locks and never overwrites a concurrent edit', () => {
    const { ed, sheet, board, grab, pull, area } = textGesture();
    expect(beginInkSpace(ed, sheet(), { x: 55, y: area.y + 5 })).toBeNull();
    expect(beginInkSpace(ed, sheet(), { x: area.x + 260, y: area.y + 5 })).toBeNull();
    expect(beginInkSpace(ed, sheet(), { x: 50, y: area.y + 500 })).toBeNull();
    const g = grab(1);
    pull(g, 120);
    board.update(sheet().id, { text: 'Someone typed' });
    finishInkSpace(ed, g);
    expect(sheet().text).toBe('Someone typed');
    expect(board.list()).toHaveLength(1);
    ed.setTool('marker');
    expect(grab(0)).toBeNull();
    ed.setTool('pen');
    board.update(sheet().id, { lock: true });
    expect(grab(0)).toBeNull();
  });
});

describe('drawing in a document', () => {
  it('saves each stroke immediately, in one paragraph with separate undo steps', () => {
    const { board, ed, sheet, draw, ink } = setup();
    expect(draw()).toBe(true);
    expect(sheet().text).toBe('Before\n');
    const first = ink().docInk![0];
    expect(first.pts[0] + ink().x).toBeCloseTo(181);
    expect(first.pts[1] + ink().y).toBeCloseTo(201);
    draw(160, 150);
    expect(objectsIn(sheet())).toHaveLength(1);
    expect(ink().docInk).toHaveLength(2);
    expect(ink().docInk![0]).toEqual(first);
    board.undo();
    expect(ink().docInk).toHaveLength(1);
    board.undo();
    expect(board.list()).toHaveLength(1);
    expect(sheet().text).toBe('Before');
    expect(finishDocInk(ed)).toBe(false);
    board.redo();
    expect(ink().docInk).toHaveLength(1);
  });

  it('reuses the full drawing paragraph after leaving the pen, even in its empty right half', () => {
    const { board, ed, draw, ink, sheet } = setup('Before');
    draw(180, 140, 100, 140);
    const first = ink(), text = 'Before\n\nAfter';
    board.update(sheet().id, { text });
    ed.setTool('select');
    ed.setTool('pen');
    const lines = docLines(sheet());
    draw(510, 170, 100, 40);
    expect(objectsIn(sheet())).toEqual([first.id]);
    expect(ink().docInk![0]).toEqual(first.docInk![0]);
    expect(ink().h).toBe(first.h);
    expect(ink().x + ink().docInk![1].pts[0]).toBeCloseTo(511);
    expect(ink().y + ink().docInk![1].pts[1]).toBeCloseTo(171);
    expect(docLines(sheet())).toEqual(lines);
    expect(ed.docDrawingId).toBe(first.id);
    ed.setTool('select');
    expect(resumeDrawingAt(ed, sheet(), { x: 450, y: 210 })).toBe(true);
  });

  it('extends only the lower edge when a new stroke crosses the paragraph below', () => {
    const { board, ed, draw, ink, sheet } = setup();
    draw(180, 140, 100, 140);
    const first = ink();
    board.update(sheet().id, { text: 'Before\n\nAfter' });
    const below = () => docLines(sheet()).at(-1)!.y;
    const was = below();
    ed.setTool('select');
    ed.setTool('pen');
    draw(480, 250, 90, 70);
    expect(objectsIn(sheet())).toEqual([first.id]);
    expect(ink().docInk![0]).toEqual(first.docInk![0]);
    expect(ink().y + ink().docInk![1].pts[1]).toBeCloseTo(251);
    expect(below() - was).toBeCloseTo(40);
  });

  it('makes room above the whole drawing and undoes the new stroke and displacement together', () => {
    const { board, ed, draw, ink, sheet } = setup();
    draw(180, 140, 100, 140);
    draw(325, 190, 100, 40);
    const first = ink(), shift = first.y - 90;
    board.update(sheet().id, { text: 'Before\n\nAfter' });
    const lines = docLines(sheet());
    ed.setTool('select');
    ed.setTool('pen');
    // Start inside the block and draw up into the preceding line.
    appendDocInk(ed, ed.newItem('ink', 430, 90, { w: 102, h: 122, sw: 2, pts: [1, 121, 101, 1] }));
    expect(objectsIn(sheet())).toEqual([first.id]);
    expect(ink().y).toBe(first.y);
    expect(ink().h).toBeCloseTo(first.h + shift);
    const strokes = ink().docInk!;
    first.docInk!.forEach((s, i) => s.pts.forEach((p, j) =>
      expect(strokes[i].pts[j]).toBeCloseTo(p + (j % 2 ? shift : 0))));
    expect(strokes[2].pts[1] + ink().y).toBeCloseTo(211 + shift);
    expect(strokes[2].pts[3] + ink().y).toBeCloseTo(91 + shift);
    expect(docLines(sheet())[0]).toEqual(lines[0]);
    expect(docLines(sheet()).at(-1)!.y - lines.at(-1)!.y).toBeCloseTo(shift);
    board.undo();
    expect(ink()).toEqual(first);
    expect(docLines(sheet())).toEqual(lines);
  });

  it('keeps drawings editable after saving, reopening and moving the sheet', () => {
    const { board, draw, sheet, ink } = setup('');
    draw();
    const copy = new Board();
    Y.applyUpdate(copy.doc, Y.encodeStateAsUpdate(board.doc));
    const ed = new Editor(copy);
    const id = sheet().id, block = copy.get(ink().id)!;
    expect(block.docInk).toEqual(ink().docInk);
    copy.update(id, { x: 300, y: 50 });
    tidyDocObjects(copy);
    expect(copy.get(block.id)).toMatchObject({ x: block.x + 300, y: block.y + 50 });
    expect(resumeDrawingAt(ed, copy.get(id)!, { x: 500, y: 251 })).toBe(true);
    expect(ed.tool).toBe('pen');
    expect(finishDocInk(ed)).toBe(true);
    expect(ed.editingId).toBe(id);
    expect(ed.editCaret).toEqual({ afterDrawing: block.id });
    expect(ed.docDrawingId).toBeUndefined();
  });

  it('moves the entire drawing onto the next page as text grows and ignores erasing from another page', () => {
    const { board, ed, draw, sheet, ink } = setup();
    draw(150, 150, 180, 400);
    const before = ink(), text = 'Before\n'.repeat(30);
    board.update(sheet().id, { text, rs: [{ s: text.length, e: text.length + 1, o: before.id }] });
    tidyDocObjects(board);
    const slot = slotOf(sheet(), before.id)!;
    expect(slot.page).toBe(1);
    expect(ink().y).toBe(slot.y);
    expect(ink().docInk).toEqual(before.docInk);
    expect(docLines(sheet()).filter(l => l.o)).toHaveLength(1);
    showPage(sheet().id, 0);
    expect(ed.shown()).not.toContain(ink());
    const at = { x: ink().x + ink().docInk![0].pts[0], y: ink().y + ink().docInk![0].pts[1] };
    eraseDocInk(ed, ink(), at, at, 10, true);
    expect(ink().docInk).toEqual(before.docInk);
    expect(finishDocInk(ed)).toBe(true);
    expect(pageShown(sheet())).toBe(1);
  });

  it('erases part of a stroke, a whole stroke, and removes the paragraph on the last one', () => {
    const { board, ed, draw, sheet, ink } = setup();
    draw();
    draw(180, 300);
    const erase = (x: number, y: number, whole: boolean) => eraseDocInk(ed, ink(), { x, y }, { x, y }, 6, whole);
    erase(230, 201, false);
    expect(ink().docInk).toHaveLength(3);
    erase(200, 201, true);
    erase(270, 201, true);
    expect(ink().docInk).toHaveLength(1);
    erase(200, 301, true);
    expect(sheet().text).toBe('Before');
    expect(objectsIn(sheet())).toEqual([]);
    board.undo();
    expect(ink().docInk).toHaveLength(1);
  });

  it('keeps ordinary pen behavior outside the page, over a foreground shape, when locked or switched off', () => {
    const { board, ed, draw, sheet } = setup();
    expect(defaultLabOn('docInk')).toBe(true);
    expect(SETTINGS_LABS.some(l => l.id === 'docInk')).toBe(true);
    expect(draw(900)).toBe(false);
    board.add(ed.newItem('rect', 160, 180, { w: 110, h: 110 }));
    expect(draw()).toBe(false);
    board.update(sheet().id, { lock: true });
    expect(draw(300)).toBe(false);
    board.update(sheet().id, { lock: false });
    setLab('docInk', false);
    try { expect(draw(300)).toBe(false); } finally { setLab('docInk', true); }
    expect(objectsIn(sheet())).toEqual([]);
  });

  it('treats the drawing as part of its page on duplicate, delete and undo', () => {
    const { board, ed, draw, ink, sheet } = setup();
    draw();
    const original = sheet(), originalInk = ink();
    ed.setSelection([originalInk.id]);
    expect([...ed.selection]).toEqual([original.id]);
    ed.duplicate();
    const other = board.list().find(i => i.type === 'page' && i.id !== original.id)!;
    const drawing = board.get(objectsIn(other)[0])!;
    expect(drawing.id).not.toBe(originalInk.id);
    expect(drawing.inDoc).toBe(other.id);
    expect(drawing.docInk).toEqual(originalInk.docInk);
    ed.setSelection([other.id]);
    ed.deleteSelection(true);
    expect(board.get(drawing.id)).toBeUndefined();
    expect(ink()).toEqual(originalInk);
    board.undo();
    expect(board.get(drawing.id)?.inDoc).toBe(other.id);
  });

  it('keeps a stroke in place after a heading and preserves existing text and links', () => {
    const { board, draw, sheet, ink } = setup('Title');
    const links = [{ s: 0, e: 5, url: 'https://example.org/' }];
    board.update(sheet().id, { rs: [{ s: 5, e: 6, h: 1 }], links });
    draw(200, 256);
    tidyDocObjects(board);
    expect(ink().y + ink().docInk![0].pts[1]).toBeCloseTo(257);
    expect(sheet().links).toEqual(links);
    expect(sheet().rs?.some(r => r.h === 1)).toBe(true);
  });

  it('fits oversized strokes within the usable page without changing their aspect ratio', () => {
    const { draw, sheet, ink } = setup('');
    draw(130, 95, 1300, 1500);
    const area = textArea(sheet()), [x, y, endX, endY] = ink().docInk![0].pts;
    expect(ink().x).toBe(sheet().x);
    expect(ink().w).toBe(sheet().w);
    expect(endX).toBeLessThan(sheet().w);
    expect(endY).toBeLessThan(area.h);
    expect((endX - x) / (endY - y)).toBeCloseTo(1298 / 1498);
  });
});
