import { afterAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import { Board } from '../src/model/board';
import { Editor } from '../src/editor/editor';
import { endGesture } from '../src/editor/gestures';
import { chartExample } from '../src/labs/chartExample';
import { placeSlides, type SlidePart } from '../src/labs/pptx';
import { fixPptxChartRanges } from '../src/labs/pptxChartRanges';
import { slideDuration, slideLayers, slideParagraphs } from '../src/labs/slideAnimation';
import { frameAppearance, frameFillPatch, frameTitlePaint } from '../src/model/frame';
import { CANVAS_PALETTE } from '../src/model/types';
import { hasSlidePalette, SLIDE_COLORS, slideSwatch } from '../src/labs/slidePalette';
import { activePresentation, activeSlide, addSlide, moveSlide, presentationToPick, removeSlide, showSlide, slideGroups, slideStripOpen, toggleSlideStrip } from '../src/labs/presentation';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
afterAll(() => vi.unstubAllGlobals());

function setup() {
  const board = new Board(), ed = new Editor(board);
  ed.cam = { x: 0, y: 0, z: 1 };
  ed.addPresentation({ x: 400, y: 225 });
  const id = [...ed.selection][0], deck = () => board.get(id)!;
  const rect = (name: string, x = 50) => ed.addItem(ed.newItem('rect', x, 50, { id: name, w: 120, h: 60 }));
  return { board, ed, id, deck, rect, current: () => activeSlide(board, deck()) };
}

describe('presentation', () => {
  it('offers literal white, black and both sets of slide colours without changing old swatches', () => {
    expect(Object.keys(SLIDE_COLORS)).toEqual(['#FFFFFF', '#000000', ...CANVAS_PALETTE.map(c => c[1]), ...CANVAS_PALETTE.map(c => c[2])]);
    expect(slideSwatch('blue', { blue: '#c6e4fe' })).toBe('#C6E4FE');
    expect(slideSwatch('#aa55fe', {})).toBe('#AA55FE');
    expect(slideSwatch('white', {})).toBe('#FFFFFF');
    expect(slideSwatch('none', { none: 'transparent' })).toBe('none');
    const frame = { ...setup().deck(), slides: undefined };
    const exact = frameFillPatch(frame, '#000000', false, true);
    expect(frameAppearance({ ...frame, ...exact }, false).fill).toBe('#000000');
    expect(frameFillPatch(frame, '#000000').frameExactFill).toBeUndefined();
  });
  it('opens the strip locally for that deck only without folding it or changing the board', () => {
    const { board, ed, id, deck } = setup();
    const original = deck(), version = board.getVersion();
    expect(slideStripOpen(board, id)).toBe(false);
    toggleSlideStrip(ed, id);
    expect(slideStripOpen(board, id)).toBe(true);
    expect(slideStripOpen(board, 'other')).toBe(false);
    expect(slideStripOpen(new Board(), id)).toBe(false);
    expect(deck()).toEqual(original);
    toggleSlideStrip(ed, id);
    expect(slideStripOpen(board, id)).toBe(false);
    expect(board.getVersion()).toBe(version);
  });

  it('keeps the light grey frame plaque for any slide background and outline', () => {
    const slide = setup().deck();
    for (const dark of [false, true]) {
      const theme = { dark, line: '#CCCCCC', ink: '#333333' };
      const grey = frameTitlePaint({ color: 'gray', sc: 'gray' }, theme);
      for (const color of ['#FFFFFF', 'purple', 'none', '#2D64FF']) {
        expect(frameTitlePaint({ ...slide, color, sc: 'red', frameContrast: true }, theme)).toEqual(grey);
      }
    }
  });

  it('picks the deck only for its current members and their internal connectors', () => {
    const { board, ed, id, deck, rect } = setup();
    rect('a'); rect('b', 260);
    board.add(ed.newItem('rect', 440, 80, { id: 'overlay' }));
    board.addLink({ id: 'ab', from: 'a', to: 'b' });
    board.addLink({ id: 'out', from: 'a', to: 'overlay' });
    ed.setSelection([]);
    expect(presentationToPick(ed, board.get('overlay'))).toBeUndefined();
    expect(presentationToPick(ed, null, board.getLink('out'))).toBeUndefined();
    expect(presentationToPick(ed, deck(), board.getLink('ab'))?.id).toBe(id);
    ed.setSelection([id]);
    expect(presentationToPick(ed, null, board.getLink('ab'))).toBeUndefined();
    ed.setSelection(['ab']);
    expect(presentationToPick(ed, board.get('b'))).toBeUndefined();
    addSlide(ed, id);
    ed.setSelection([]);
    expect(presentationToPick(ed, board.get('a'))).toBeUndefined();
  });
  it('keeps only a selection wholly inside the current slide in presentation mode', () => {
    const { board, ed, id, rect } = setup();
    rect('a'); rect('b', 260);
    board.add(ed.newItem('rect', 440, 80, { id: 'overlay' }));
    board.addLink({ id: 'ab', from: 'a', to: 'b' });
    board.addLink({ id: 'out', from: 'a', to: 'overlay' });
    for (const ids of [[id], ['a'], ['ab'], ['a', 'b', 'ab']]) {
      ed.setSelection(ids);
      expect(activePresentation(ed)?.id).toBe(id);
      expect(hasSlidePalette(ed, ids)).toBe(!ids.includes(id));
      expect([...ed.selection]).toEqual(ids);
    }
    for (const ids of [[], ['overlay'], ['out'], ['a', 'overlay']]) {
      ed.setSelection(ids);
      expect(activePresentation(ed)).toBeUndefined();
      expect(hasSlidePalette(ed, ids)).toBe(false);
    }
    addSlide(ed, id);
    ed.setSelection(['a']);
    expect(activePresentation(ed)).toBeUndefined();
  });
  it('restores the open deck only for a drag within its slide', () => {
    const { board, ed, id, rect } = setup();
    rect('a'); rect('b', 260);
    const drop = (was: string[], x: number) => {
      ed.setSelection(['a']);
      const start = { x: board.get('a')!.x, y: 50 };
      board.beginGesture();
      board.update('a', { x });
      endGesture(ed, { type: 'drag', start, id: 'a', orig: new Map([['a', start]]), moved: true,
        fresh: true, dbl: false, was }, { type: 'pointerup' } as PointerEvent);
      return [...ed.selection];
    };
    expect(drop([id], 80)).toEqual([id]);
    expect(drop(['b'], 100)).toEqual([id]);
    expect(drop([id], 1000)).toEqual([]);
    expect(drop(['unrelated'], 100)).toEqual([]);
  });
  it('uses the same reading order and original stacking order for the player and HTML', () => {
    const { ed, deck } = setup();
    const lower = ed.newItem('rect', 0, 100, { text: 'A' });
    const right = ed.newItem('text', 100, 0, { text: 'B\nC' });
    const left = ed.newItem('text', 0, 0, { text: 'D' });
    const empty = ed.newItem('text', 0, 0, { text: ' ' });
    const scene = { items: [lower, right, left, empty], links: [] };
    const steps = slideLayers(scene, { ...deck(), slidePlayback: 'click' });
    expect(steps.map(({ layer, z }) => [layer?.id, layer?.paragraph?.start, z])).toEqual([
      [left.id, undefined, 2], [right.id, 0, 1], [right.id, 2, 1], [lower.id, undefined, 0],
    ]);
    expect(slideLayers(scene, { ...deck(), slidePlayback: 'auto' })).toEqual(steps);
    expect(slideLayers(scene, { ...deck(), slidePlayback: 'together' })).toEqual([{ layer: undefined, z: 0 }]);
  });
  it('groups wrapped text by paragraph and keeps the original list numbers', () => {
    const { ed, deck } = setup();
    const text = ed.newItem('text', 0, 0, { w: 23, text: 'Long first item\nSecond', ls: 'number' });
    expect(slideParagraphs(text)).toEqual([
      { start: 0, end: 18, textOnly: false },
      { start: 19, end: 28, textOnly: true },
    ]);
    expect(slideParagraphs({ ...text, ls: undefined, text: 'A\n\nB' }).map(p => p.start)).toEqual([0, 3]);
    expect(slideParagraphs({ ...text, type: 'table' })).toEqual([]);
    expect(slideParagraphs({ ...text, text: 'One long paragraph' })).toEqual([]);
    expect(deck().slidePlayback).toBeUndefined();
    expect(slideDuration({ ...deck(), slideSpeed: 'fast' })).toBeLessThan(slideDuration(deck()));
    expect(slideDuration({ ...deck(), slideSpeed: 'slow' })).toBeGreaterThan(slideDuration(deck()));
  });
  it('writes valid Excel ranges for every editable chart without changing labels or values', async () => {
    const ppt = new PptxGenJS();
    const labels = Array.from({ length: 30 }, (_, i) => String(i + 1));
    const series = ["Team's sales", 'B', 'C'].map((name, i) => ({ name, labels, values: labels.map(v => Number(v) + i) }));
    for (const kind of ['bar', 'line', 'doughnut', 'radar'] as const) {
      ppt.addSlide().addChart(kind, kind === 'doughnut' ? series.slice(0, 1) : series, { x: 1, y: 1, w: 6, h: 4 });
    }
    const file = await ppt.write({ outputType: 'blob', compression: true }) as Blob;
    const fixed = await fixPptxChartRanges(file);
    expect(fixed.type).toBe(file.type);
    const before = await JSZip.loadAsync(await file.arrayBuffer());
    const after = await JSZip.loadAsync(await fixed.arrayBuffer());
    const books = after.file(/\.xlsx$/);
    expect(books).toHaveLength(4);
    for (const part of books) {
      const original = await JSZip.loadAsync(await before.file(part.name)!.async('uint8array'));
      const book = await JSZip.loadAsync(await part.async('uint8array'));
      const sheet = await book.file('xl/worksheets/sheet1.xml')!.async('string');
      const range = sheet.match(/<dimension ref="([^"]+)"/)![1];
      expect(range).toMatch(/^A1:[BD]31$/);
      expect(await book.file('xl/tables/table1.xml')!.async('string')).toContain('ref="' + range + '"');
      expect(sheet).toEqual(await original.file('xl/worksheets/sheet1.xml')!.async('string'));
      expect(await book.file('xl/sharedStrings.xml')!.async('string')).toEqual(await original.file('xl/sharedStrings.xml')!.async('string'));
    }
    expect(await fixPptxChartRanges(fixed)).toBe(fixed);
  });

  it('defaults to white, including after choosing the white swatch again', () => {
    const { deck } = setup();
    for (const dark of [false, true]) {
      expect(frameAppearance(deck(), dark).fill).toBe('#FFFFFF');
      const blue = { ...deck(), ...frameFillPatch(deck(), 'blue') };
      expect(frameAppearance({ ...blue, ...frameFillPatch(blue, '#FFFFFF') }, dark).fill).toBe('#FFFFFF');
    }
  });

  it('keeps both slide palette rows and custom fills exact regardless of theme or frame previews', () => {
    const slide = setup().deck();
    for (const dark of [false, true]) {
      const fill = (key: string, strong = false) =>
        frameAppearance({ ...slide, ...frameFillPatch(slide, key, strong) }, dark, dark ? '#112233' : undefined).fill;
      for (const [key, light, strong] of CANVAS_PALETTE) {
        expect(fill(key)).toBe(light);
        expect(fill(key, true)).toBe(strong);
      }
      expect(fill('#2D64FF')).toBe('#2D64FF');
      expect(fill('none')).toBeNull();
      expect(frameAppearance({ color: 'blue' }, dark).fill).not.toBe(fill('blue'));
    }
  });

  it('imports into a blank deck, then inserts after the active slide in a single undo step', () => {
    const { ed, id, deck, current, board } = setup();
    const part: SlidePart = { type: 'text', x: 10, y: 20, w: 260, h: 40, text: 'Spring' };
    placeSlides(ed, [[part], []], 'One', deck(), id);
    expect(deck().slides).toHaveLength(2);
    const first = current(), original = deck().slides;
    placeSlides(ed, [[{ ...part, text: 'Autumn' }]], 'Two', deck(), id);
    expect(deck().slides).toEqual([first, current(), original![1]]);
    expect(ed.shown().some(i => i.text === 'Autumn')).toBe(true);
    expect(ed.shown().some(i => i.text === 'Spring')).toBe(false);
    board.undo();
    expect(deck().slides).toEqual(original);
    expect(board.list()).toHaveLength(2);
  });
  it('starts with one empty 16:9 slide without taking in older artwork', () => {
    const { ed, rect, board } = setup();
    rect('old');
    const at = { x: 420, y: 240 };
    const preview = ed.placementItem('presentation', at);
    ed.addPresentation(at);
    const deck = board.get([...ed.selection][0])!;
    expect(deck).toMatchObject({ type: 'frame', x: preview.x, y: preview.y, w: preview.w, h: preview.h, members: [] });
    expect(deck.w / deck.h).toBeCloseTo(16 / 9);
    expect(deck.slides).toHaveLength(1);
  });

  it('keeps navigation local, even between slides with overlapping objects', () => {
    const { ed, rect, board, id, deck, current } = setup();
    const first = current();
    rect('a');
    addSlide(ed, id);
    const second = current();
    rect('b');
    expect(board.get('b')?.slideId).toBe(second);
    const visible = () => ed.shown().map(i => i.id).filter(k => k !== id);
    expect(visible()).toEqual(['b']);
    const saved = new Board();
    Y.applyUpdate(saved.doc, Y.encodeStateAsUpdate(board.doc));
    expect(activeSlide(saved, saved.get(id)!)).toBe(first);
    expect(new Editor(saved).shown().map(i => i.id)).toContain('a');
    const version = board.getVersion();
    showSlide(ed, id, first);
    expect(visible()).toEqual(['a']);
    expect(board.getVersion()).toBe(version);
    expect(ed.carried([deck()]).has('b')).toBe(true);
    board.update('a', { x: 1000 });
    ed.settle(['a']);
    showSlide(ed, id, second);
    expect(visible().sort()).toEqual(['a', 'b']);
  });

  it('duplicates connected shapes with independent endpoints and removes them in one undo step', () => {
    const { ed, rect, board, id, deck, current } = setup();
    const first = current();
    rect('a'); rect('b', 340);
    board.addLink({ id: 'ab', from: 'a', to: 'b' });
    addSlide(ed, id, true);
    const second = current();
    const copies = slideGroups(board, deck()).get(second)!;
    expect(copies.size).toBe(2);
    expect(ed.shownLinks()).toHaveLength(1);
    const [link] = ed.shownLinks();
    expect(new Set([link.from, link.to])).toEqual(copies);
    expect(link.id).not.toBe('ab');
    moveSlide(ed, id, second, 0);
    expect(deck().slides).toEqual([second, first]);
    board.undoManager.stopCapturing();
    removeSlide(ed, id, second);
    expect(current()).toBe(first);
    expect(board.linkList().map(l => l.id)).toEqual(['ab']);
    expect(board.list()).toHaveLength(3);
    board.undo();
    expect(deck().slides).toEqual([second, first]);
    expect(board.linkList()).toHaveLength(2);
    board.redo();
    removeSlide(ed, id, first);
    expect(deck().slides).toEqual([first]);
  });

  it('copies an inactive slide to an insertion point, keeps the source and undoes in one step', () => {
    const { ed, rect, board, id, deck, current } = setup();
    const first = current();
    rect('original');
    addSlide(ed, id);
    const second = current();
    addSlide(ed, id, { source: first, at: 2 });
    const copy = current();
    expect(deck().slides).toEqual([first, second, copy]);
    const members = slideGroups(board, deck()).get(copy)!;
    expect(members.size).toBe(1);
    expect(members.has('original')).toBe(false);
    board.undo();
    expect(deck().slides).toEqual([first, second]);
    expect(board.get('original')).toBeDefined();
    expect(board.list()).toHaveLength(2);
    addSlide(ed, id, { source: second, at: 0 });
    expect(deck().slides).toEqual([current(), first, second]);
    expect(slideGroups(board, deck()).get(current())!.size).toBe(0);
    addSlide(ed, id, { source: 'missing', at: 0 });
    expect(deck().slides).toHaveLength(3);
  });

  it('moves a range and copies it in slide order, including empty slides and their neighbours', () => {
    const { ed, board, id, deck, rect, current } = setup();
    rect('first');
    addSlide(ed, id);
    rect('left'); rect('right', 290);
    board.addLink({ id: 'pair', from: 'left', to: 'right' });
    addSlide(ed, id);
    addSlide(ed, id);
    rect('fourth');
    const [a,b,c,d] = deck().slides!;
    showSlide(ed, id, b);
    moveSlide(ed, id, [c,b], 2);
    expect(deck().slides).toEqual([a,d,b,c]);
    expect(current()).toBe(b);
    board.undo();
    expect(deck().slides).toEqual([a,b,c,d]);
    const copies = addSlide(ed, id, { source: [d,c,b], at: 0 })!;
    expect(copies).toHaveLength(3);
    expect(deck().slides).toEqual([...copies,a,b,c,d]);
    expect(current()).toBe(copies[0]);
    const groups = slideGroups(board, deck());
    expect(groups.get(copies[0])!.size).toBe(2);
    expect(groups.get(copies[1])!.size).toBe(0);
    expect(groups.get(copies[2])!.size).toBe(1);
    const [link] = ed.shownLinks();
    expect(new Set([link.from, link.to])).toEqual(groups.get(copies[0]));
    expect(groups.get(b)).toEqual(new Set(['left','right']));
    expect(groups.get(d)).toEqual(new Set(['fourth']));
    board.undo();
    expect(deck().slides).toEqual([a,b,c,d]);
    expect(board.linkList()).toHaveLength(1);
    expect(board.list()).toHaveLength(5);
  });

  it('does not partially transfer a stale range or reassign legacy first-slide members', () => {
    const { ed, board, id, deck, rect } = setup();
    rect('legacy');
    board.update('legacy', { slideId: undefined });
    addSlide(ed, id);
    addSlide(ed, id);
    const [a,b,c] = deck().slides!;
    addSlide(ed, id, { source: [b,'missing'], at: 0 });
    moveSlide(ed, id, [c,'missing'], 0);
    expect(deck().slides).toEqual([a,b,c]);
    moveSlide(ed, id, [b,c], 0);
    expect(deck().slides).toEqual([b,c,a]);
    expect(slideGroups(board, deck()).get(a)).toEqual(new Set(['legacy']));
  });

  it('removes a range with all of its contents in one undo step and retains at least one slide', () => {
    const { ed, board, id, deck, rect, current } = setup();
    rect('keep');
    addSlide(ed, id);
    rect('first'); rect('next', 240);
    board.addLink({ id: 'pair', from: 'first', to: 'next' });
    addSlide(ed, id);
    rect('last');
    addSlide(ed, id);
    const [a,b,c,d] = deck().slides!;
    showSlide(ed, id, b);
    removeSlide(ed, id, [a,b,c,d]);
    expect(deck().slides).toEqual([a,b,c,d]);
    removeSlide(ed, id, [b,c]);
    expect(deck().slides).toEqual([a,d]);
    expect(current()).toBe(d);
    expect(deck().members).toEqual(['keep']);
    expect(board.list()).toHaveLength(2);
    expect(board.linkList()).toHaveLength(0);
    board.undo();
    expect(deck().slides).toEqual([a,b,c,d]);
    expect(board.linkList()).toHaveLength(1);
    expect(board.get('last')).toBeDefined();
  });
  it('keeps nested content with its slide and protects locked slides', () => {
    const { ed, board, id, deck, current } = setup();
    const first = current();
    ed.addItem(ed.newItem('frame', 100, 100, { id: 'group', w: 400, h: 220, members: [] }));
    ed.addItem(ed.newItem('rect', 130, 130, { id: 'child', w: 40, h: 40 }));
    expect(slideGroups(board, deck()).get(first)).toEqual(new Set(['group', 'child']));
    addSlide(ed, id);
    expect(ed.hidden().has('child')).toBe(true);
    const second = current();
    board.update(id, { lock: true });
    addSlide(ed, id);
    addSlide(ed, id, { source: first, at: 0 });
    moveSlide(ed, id, first, 1);
    removeSlide(ed, id, first);
    expect(deck().slides).toEqual([first, second]);
    showSlide(ed, id, first);
    expect(ed.hidden().has('child')).toBe(false);
  });

  it('links a copied chart to the copied table and keeps both slides together on the board', () => {
    const { ed, board, id, deck } = setup();
    const { parts: [table, chart], links } = chartExample('bar');
    ed.addItem({ ...table, x: 20, y: 90 });
    ed.addItem({ ...chart, x: 400, y: 90 });
    board.addLink(links[0]);
    addSlide(ed, id, true);
    const copy = ed.shown().find(it => it.type === 'table')!;
    expect(copy.id).not.toBe(table.id);
    expect(ed.shown().find(it => it.type === 'chart')?.chart?.source).toBe(copy.id);
    expect(board.get(chart.id)?.chart?.source).toBe(table.id);
    expect(ed.dragSet(board.list()).size).toBe(5);
    expect(deck().members).toHaveLength(4);
  });

  it('keeps cross-slide links invisible and does not hide other board objects', () => {
    const { ed, board, rect, id, current } = setup();
    rect('outside', 960);
    rect('a');
    const first = current();
    addSlide(ed, id);
    rect('b');
    board.addLink({ id: 'ab', from: 'a', to: 'b' });
    board.addLink({ id: 'external', from: 'b', to: 'outside' });
    expect(ed.shownLinks().map(l => l.id)).toEqual(['external']);
    showSlide(ed, id, first);
    expect(ed.shownLinks()).toEqual([]);
    expect(ed.shown().some(i => i.id === 'outside')).toBe(true);
  });
});
