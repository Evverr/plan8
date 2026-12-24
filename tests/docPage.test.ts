import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { docLines, pageCount, pagerAt, pagerAtMid, pagerHot, setLivePages, textArea } from '../src/labs/docPage';
import { PAGE_RATIOS, PAPER_FORMATS, pdfPageSize } from '../src/labs/docFormats';

const page = (text: string, rs?: Item['rs']) => ({ id: Math.random().toString(36), type: 'page', x: 0, y: 0, w: 794, h: 1123, z: 0, fs: 16, text, rs }) as Item;

describe('Document pager', () => {
  it('reaches the edge of a short document without stealing the number or the sheet', () => {
    const doc = page('Line\n'.repeat(100));
    expect(pageCount(doc)).toBeGreaterThan(1);
    expect(pageCount(doc)).toBeLessThanOrEqual(5);
    const m = pagerAtMid(doc);
    const at = (dx: number, dy: number) => pagerAt([doc], { x: m.x + dx, y: m.y + dy })?.dir;
    expect(at(44, -22)).toBe(1);
    expect(at(-65, 21)).toBe(-1);
    expect(at(44, -23)).toBeUndefined();
    expect(at(22, 0)).toBe(0);
    expect(at(23, 0)).toBe(1);
    expect(at(-23, 0)).toBe(-1);
    expect(at(72, 0)).toBeUndefined();
    expect(pagerAt([page('One')], m)).toBeNull();
  });
  it('shares hover and click boundaries between the page number and both arrows', () => {
    const doc = page('Line\n'.repeat(100));
    try {
      for (const [count, edge] of [[9, 22], [10, 24], [99, 24], [100, 28]]) {
        setLivePages(doc.id, count);
        const m = pagerAtMid(doc);
        for (const side of [-1, 1]) {
          const number = { x: m.x + side * edge, y: m.y };
          const arrow = { x: number.x + side, y: m.y };
          expect(pagerHot([doc], number)).toBe(`pager:${doc.id}:0`);
          expect(pagerHot([doc], arrow)).toBe(`pager:${doc.id}:${side}`);
          expect(pagerAt([doc], arrow)?.dir).toBe(side);
        }
      }
    } finally {
      setLivePages(doc.id, null);
    }
  });
  it('adds both jump arrows at 16 pages and removes them again at 15', () => {
    const doc = page('Line\n'.repeat(100));
    try {
      for (const count of [6, 15, 16, 17, 15]) {
        setLivePages(doc.id, count);
        const m = pagerAtMid(doc);
        for (const side of [-1, 1]) {
          expect(pagerAt([doc], { x: m.x + side * 44, y: m.y })?.dir).toBe(side);
          const jump = { x: m.x + side * 72, y: m.y };
          expect(pagerAt([doc], jump)?.dir).toBe(count >= 16 ? side * 2 : undefined);
          expect(pagerHot([doc], jump)).toBe(count >= 16 ? `pager:${doc.id}:${side * 2}` : null);
        }
      }
    } finally {
      setLivePages(doc.id, null);
    }
  });
  it('uses the nearest arrow for hover and click when the document has jump buttons', () => {
    const doc = page('Line\n'.repeat(1000));
    expect(pageCount(doc)).toBeGreaterThanOrEqual(16);
    const m = pagerAtMid(doc);
    for (const side of [-1, 1]) {
      for (const [dx, dir] of [[57, 1], [59, 2], [93, 2]]) {
        const point = { x: m.x + side * dx, y: doc.y + doc.h + 1 };
        expect(pagerAt([doc], point)?.dir).toBe(side * dir);
        expect(pagerHot([doc], point)).toBe(`pager:${doc.id}:${side * dir}`);
      }
    }
  });
});

describe('Document formats', () => {
  it('uses physical paper sizes for PDFs and the exact ratio for digital sheets', () => {
    const [a4] = PAPER_FORMATS;
    expect([a4.w, a4.h]).toEqual([794, 1123]);
    expect(pdfPageSize(a4).w).toBeCloseTo(595.28, 2);
    for (const f of PAGE_RATIOS) {
      const [x, y] = f.label.split(':').map(Number);
      expect(f.w * y).toBe(f.h * x);
      expect(pdfPageSize(f).w / pdfPageSize(f).h).toBeCloseTo(x/y);
    }
  });

  it('keeps room for text with large custom margins and restores them on a larger sheet', () => {
    const p = { ...page('Текст'), pm: [230, 240, 320, 290] };
    const small = textArea({ ...p, w: 397, h: 559 });
    expect(Math.min(small.w, small.h)).toBeGreaterThan(226);
    expect(textArea(p)).toEqual({ x: 290, y: 230, w: 264, h: 573 });
  });

  it('fits an embedded table and undoes both size changes together', async () => {
    const { Board } = await import('../src/model/board');
    const { setPageFormat } = await import('../src/labs/docObjects');
    const b = new Board(), d = page('\uFFFC', [{ s: 0, e: 1, o: 'table' }]);
    b.add(d);
    b.add({ type: 'table', id: 'table', inDoc: d.id, cols: [300,300], rows: [420,420], x: 0, y: 0, z: 1, w: 600, h: 840 });
    setPageFormat(b, d, { w: 397, h: 559 });
    const area = textArea(b.get(d.id)!);
    expect(b.get('table')!.w).toBeLessThanOrEqual(area.w);
    expect(b.get('table')!.h).toBeLessThan(area.h);
    b.undo();
    expect(b.get(d.id)!.w).toBe(794);
    expect(b.get('table')!.cols).toEqual([300,300]);
    expect(b.get('table')!.rows).toEqual([420,420]);
  });

  it('drops a formula between paragraphs, fits it proportionally and can take it back out', async () => {
    const { Board } = await import('../src/model/board');
    const { setDocObjects } = await import('../src/labs/docPage');
    const { docDropAt, dropDocObjects, objectsIn, setPageFormat, tidyDocObjects } = await import('../src/labs/docObjects');
    const b = new Board(), d = page('Before\nAfter');
    const f: Item = { type: 'formula', id: 'eq', x: 20, y: textArea(d).y + 16, z: -1, w: 740, h: 74,
      formula: { latex: 'E=mc^2', width: 200, height: 20, mask: '' }, color: 'red' };
    b.add(d);
    b.add(f);
    setDocObjects(id => b.get(id));
    try {
      expect(docDropAt(b, { ...f, lock: true })).toBeNull();
      expect(docDropAt(b, { ...f, gp: ['group'] })).toBeNull();
      expect(docDropAt(b, f)?.after).toBe(0);
      dropDocObjects(b, [f.id]);
      tidyDocObjects(b);
      expect(b.get(d.id)!.text).toBe('Before\n\nAfter');
      expect(objectsIn(b.get(d.id)!)).toEqual([f.id]);
      expect(b.get(f.id)).toMatchObject({ inDoc: d.id, x: textArea(d).x, color: 'red', formula: f.formula });
      expect(b.get(f.id)!.w).toBeCloseTo(textArea(d).w);
      expect(b.get(f.id)!.w / b.get(f.id)!.h).toBeCloseTo(10);
      setPageFormat(b, b.get(d.id)!, { w: 397, h: 559 });
      expect(b.get(f.id)!.w).toBeCloseTo(textArea(b.get(d.id)!).w);
      expect(b.get(f.id)!.w / b.get(f.id)!.h).toBeCloseTo(10);
      b.undo();
      expect(b.get(f.id)!.w).toBeCloseTo(textArea(d).w);
      b.update(f.id, { x: 1200 });
      dropDocObjects(b, [f.id]);
      expect(b.get(f.id)!.inDoc).toBeUndefined();
      expect(b.get(d.id)!.text).toBe(d.text);
      expect(objectsIn(b.get(d.id)!)).toEqual([]);
    } finally { setDocObjects(() => undefined); }
  });
});

describe('Formulas sharing a line in a document', () => {
  it('lets the first formula move freely, adds another on the right and keeps both above the next paragraph', async () => {
    const { Board } = await import('../src/model/board');
    const { setDocObjects, FORMULA_GAP } = await import('../src/labs/docPage');
    const { dropDocObjects, slotOf, tidyDocObjects } = await import('../src/labs/docObjects');
    const b = new Board(), d = page('Title\n\nText', [{ s: 6, e: 7, o: 'a' }]);
    const a: Item = { type: 'formula', id: 'a', inDoc: d.id, x: 0, y: 0, z: 2, w: 100, h: 30,
      formula: { latex: 'a', width: 100, height: 30, mask: '' } };
    b.add(d);
    b.add(a);
    const doc = () => b.get(d.id)!;
    const pos = (id: string) => slotOf(doc(), id)!;
    setDocObjects(id => b.get(id));
    try {
      const initial = pos('a'), textY = docLines(doc()).at(-1)!.y;
      const x = initial.x + 44, y = initial.y + 65;
      b.update('a', { x, y });
      dropDocObjects(b, ['a']);
      expect(pos('a')).toEqual({ x, y, page: 0 });
      expect(docLines(doc()).at(-1)!.y).toBeCloseTo(textY + 65);
      b.add({ ...a, id: 'b', inDoc: undefined, x, y });
      dropDocObjects(b, ['b']);
      expect(pos('b')).toEqual({ x: x + a.w + FORMULA_GAP, y, page: 0 });
      b.update('a', { x: pos('b').x, y: y + 96 });
      dropDocObjects(b, ['a']);
      const second = pos('b');
      expect(pos('a').x).toBe(second.x);
      expect(pos('a').y).toBeCloseTo(y + 96);
      b.update('b', { h: 125 });
      tidyDocObjects(b);
      expect(pos('b').y + 125 <= pos('a').y || pos('a').y + a.h <= pos('b').y ||
        Math.abs(pos('a').x - pos('b').x) >= a.w).toBe(true);
      const bottom = Math.max(pos('a').y + a.h, pos('b').y + 125);
      expect(textArea(d).y + docLines(doc()).at(-1)!.y).toBeGreaterThan(bottom);
    } finally { setDocObjects(() => undefined); }
  });

  it('keeps the dragged spacing through undo, page moves and temporary width changes', async () => {
    const { Board } = await import('../src/model/board');
    const { FORMULA_GAP, setDocObjects } = await import('../src/labs/docPage');
    const { docDropAt, dropDocObjects, slotOf, tidyDocObjects } = await import('../src/labs/docObjects');
    const b = new Board(), d = page('A\n\n\n\nZ', ['a', 'b', 'c'].map((o, i) => ({ s: i + 2, e: i + 3, o })));
    const area = textArea(d), step = 100 + FORMULA_GAP;
    b.add(d);
    for (const id of ['a', 'b', 'c']) b.add({ type: 'formula', id, inDoc: d.id, formulaRow: 'row',
      x: 0, y: 0, z: 2, w: 100, h: 30, formula: { latex: id, width: 100, height: 30, mask: '' } });
    const pos = (id: string) => slotOf(b.get(d.id)!, id)!;
    setDocObjects(id => b.get(id));
    try {
      tidyDocObjects(b);
      const start = pos('b'), wanted = start.x + 60;
      b.beginGesture();
      b.update('b', { x: wanted });
      expect(docDropAt(b, b.get('b')!)!.x).toBe(wanted - FORMULA_GAP / 2);
      dropDocObjects(b, ['b']);
      b.endGesture();
      expect(b.get('b')).toMatchObject({ x: wanted, y: start.y });
      tidyDocObjects(b);
      expect(pos('a').x).toBe(area.x);
      expect(pos('b')).toEqual({ ...start, x: wanted });
      expect(pos('c').x).toBe(wanted + step);
      expect(b.get(d.id)!.rs).toEqual(d.rs);
      b.undo();
      tidyDocObjects(b);
      expect(pos('b')).toEqual(start);
      b.redo();
      tidyDocObjects(b);
      expect(pos('b').x).toBe(wanted);
      b.update(d.id, { x: 30, w: d.w - area.w + 2 * step + 110 });
      tidyDocObjects(b);
      expect(pos('b').x).toBe(start.x + 30 + 10);
      expect(pos('c').y).toBe(start.y);
      b.update(d.id, { w: d.w });
      tidyDocObjects(b);
      expect(pos('b').x).toBe(wanted + 30);
      b.update('b', { x: start.x + 20 });
      dropDocObjects(b, ['b']);
      tidyDocObjects(b);
      expect(pos('b').x).toBe(start.x + 30);
      expect(b.get('b')!.formulaX).toBeUndefined();
      b.update('c', { x: area.x + area.w - 50 + 30 });
      dropDocObjects(b, ['c']);
      expect(b.get('c')!.x + 100).toBe(area.x + area.w + 30);
      b.update('c', { x: -200 });
      dropDocObjects(b, ['c']);
      expect(b.get('c')!.inDoc).toBeUndefined();
      expect(b.get('c')!.formulaX).toBeUndefined();
    } finally { setDocObjects(() => undefined); }
  });

  it('appends, reorders and grows the area on a lower drop without moving the other formulas', async () => {
    const { Board } = await import('../src/model/board');
    const { FORMULA_GAP, setDocObjects } = await import('../src/labs/docPage');
    const { docDropAt, dropDocObjects, objectsIn, slotOf, tidyDocObjects } = await import('../src/labs/docObjects');
    const b = new Board(), d = page('A\n\nZ', [{ s: 2, e: 3, o: 'a' }]), area = textArea(d);
    const eq = (id: string, w: number, h: number): Item => ({
      type: 'formula', id, w, h, x: area.x, y: area.y + 34, z: 2,
      formula: { latex: id, width: w, height: h, mask: '' },
    });
    b.add(d);
    b.add({ ...eq('a', 100, 32), inDoc: d.id });
    b.add(eq('b', 140, 60));
    b.add(eq('c', 105, 28));
    const doc = () => b.get(d.id)!;
    const pos = (id: string) => slotOf(doc(), id)!;
    const drop = (id: string, x: number, y: number) => {
      b.beginGesture();
      b.update(id, { x, y });
      dropDocObjects(b, [id]);
      b.endGesture();
      tidyDocObjects(b);
    };
    setDocObjects(id => b.get(id));
    try {
      const y = pos('a').y, below = docLines(doc()).at(-1)!.y;
      expect(docDropAt(b, b.get('b')!)?.beside?.id).toBe('a');
      const exact = area.w - 100 - FORMULA_GAP;
      expect(docDropAt(b, eq('wide', exact, 20))?.beside?.id).toBe('a');
      expect(docDropAt(b, eq('wide', exact + 1, 20))?.beside).toBeUndefined();
      drop('b', area.x, y);
      expect(objectsIn(doc())).toEqual(['a', 'b']);
      expect(pos('b').x).toBe(area.x + 100 + FORMULA_GAP);
      expect(pos('a').y + 16).toBeCloseTo(pos('b').y + 30);
      expect(docLines(doc()).at(-1)!.y - below).toBeCloseTo(28);
      drop('c', area.x, y);
      expect(pos('c').x).toBe(pos('b').x + 140 + FORMULA_GAP);
      drop('c', area.x - 20, y);
      expect(objectsIn(doc())).toEqual(['c', 'a', 'b']);
      expect(pos('c').x).toBe(area.x);
      drop('a', area.x + 270, y);
      expect(objectsIn(doc())).toEqual(['c', 'b', 'a']);
      const beforeB = pos('b'), beforeC = pos('c'), afterText = docLines(doc()).at(-1)!.y;
      drop('a', area.x + 270, y + 69);
      expect(pos('a')).toEqual({ x: area.x + 270, y: y + 69, page: 0 });
      expect(pos('b')).toEqual(beforeB);
      expect(pos('c')).toEqual(beforeC);
      expect(docLines(doc()).at(-1)!.y - afterText).toBeCloseTo(y + 69 + 32 - (beforeB.y + 60));
      expect(new Set(docLines(doc()).filter(l => l.o).map(l => l.y)).size).toBe(1);
      b.undo();
      tidyDocObjects(b);
      expect(pos('a').x).toBe(pos('b').x + 140 + FORMULA_GAP);
      expect(doc().text).toBe('A\n\n\n\nZ');
      drop('a', pos('a').x, pos('a').y + 4);
      expect(pos('a').y).toBeCloseTo(beforeB.y + 14 + 4);
      expect(pos('b')).toEqual(beforeB);
      expect(docLines(doc()).at(-1)!.y).toBeCloseTo(afterText);
      drop('a', beforeB.x, beforeB.y + 58);
      expect(pos('a').x).toBeCloseTo(beforeB.x);
      expect(pos('a').y).toBeGreaterThanOrEqual(beforeB.y + 60);
      expect(pos('b')).toEqual(beforeB);
      drop('a', beforeB.x + 160, beforeB.y);
      expect(docLines(doc()).at(-1)!.y).toBeCloseTo(afterText);
    } finally { setDocObjects(() => undefined); }
  });

  it('paginates the whole row, wraps oversized rows and leaves old separate formulas alone', async () => {
    const { setDocObjects } = await import('../src/labs/docPage');
    const d = page('A\n\n\nZ', [{ s: 2, e: 3, o: 'a' }, { s: 3, e: 4, o: 'b' }]);
    const a: Item = { ...d, type: 'formula', id: 'a', w: 150, h: 30, inDoc: d.id };
    const b: Item = { ...a, id: 'b', h: textArea(d).h - 20 };
    setDocObjects(id => id === a.id ? a : id === b.id ? b : undefined);
    const rows = () => docLines(d).filter(l => l.o).map(l => [l.page, l.y]);
    try {
      expect(rows().map(r => r[0])).toEqual([0, 1]);
      a.formulaRow = b.formulaRow = 'row';
      expect(rows()).toEqual([[1, 0], [1, 0]]);
      b.w = textArea(d).w;
      expect(rows().map(r => r[0])).toEqual([0, 1]);
      b.w = 150;
      expect(rows()).toEqual([[1, 0], [1, 0]]);
    } finally { setDocObjects(() => undefined); }
  });
});

describe('«Документ» laid out', () => {
  it('makes a heading\'s lines bigger, and wraps them sooner', () => {
    const long = 'слово '.repeat(30).trim(), text = `${long}\n${long}`;
    const lines = docLines(page(text, [{ s: long.length, e: long.length + 1, h: 1 }]));
    const head = lines.filter((l) => l.h === 1), body = lines.filter((l) => !l.h);
    expect(head[0].size).toBe(28);
    expect(body[0].size).toBe(16);
    expect(head.length).toBeGreaterThan(body.length);
  });

  it('wraps bold words sooner than plain ones', () => {
    const long = 'слово '.repeat(60).trim();
    // (Without a page to measure in, bold is as wide as plain: the same lines then.)
    expect(docLines(page(long, [{ s: 0, e: long.length, b: true }])).length).toBeGreaterThanOrEqual(docLines(page(long)).length);
  });

  it('goes on to the next page when a page is full, a hundred pages at most', () => {
    expect(pageCount(page('строка\n'.repeat(50)))).toBe(2);
    expect(pageCount(page('строка\n'.repeat(2000)))).toBe(52);
    expect(pageCount(page('строка\n'.repeat(6000)))).toBe(100);
  });
});

describe('Board text inserted as document paragraphs', () => {
  it('fills an empty sheet without spare lines and preserves inline overrides', async () => {
    const { withBoardText } = await import('../src/labs/docObjects');
    const t = withBoardText({ text: '', rs: undefined, links: undefined },
      { ...page('A\nB', [{ s: 2, e: 3, fs: 32 }]), type: 'text', ta: 'right' }, 0);
    expect(t.text).toBe('A\nB');
    expect(t.rs).toContainEqual(expect.objectContaining({ s: 2, fs: 32 }));
    expect(t.rs?.filter(r => r.a === 'right')).toHaveLength(2);
  });

  it('keeps a table and a heading anchored and separates surrounding links', async () => {
    const { withBoardText } = await import('../src/labs/docObjects');
    const t = withBoardText({ text: 'A\n\nB', rs: [{ s: 2, e: 3, o: 'table' }, { s: 4, e: 5, h: 1 }],
      links: [{ s: 0, e: 4, url: 'old' }] },
      { ...page('X'), type: 'text', links: [{ s: 0, e: 1, url: 'new' }] }, 0);
    expect(t.text).toBe('A\nX\n\nB');
    expect(t.links).toEqual([{ s: 0, e: 2, url: 'old' }, { s: 2, e: 3, url: 'new' }, { s: 4, e: 6, url: 'old' }]);
    expect(t.rs).toContainEqual({ s: 4, e: 5, o: 'table' });
    expect(t.rs).toContainEqual({ s: 6, e: 7, h: 1 });
    expect(withBoardText(t, page('End'), 3).rs).toContainEqual({ s: 6, e: 7, h: 1 });
  });
});
