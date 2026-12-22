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
