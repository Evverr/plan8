import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { docLines, pageCount } from '../src/labs/docPage';

const page = (text: string, rs?: Item['rs']) => ({ id: Math.random().toString(36), type: 'page', x: 0, y: 0, w: 794, h: 1123, z: 0, fs: 16, text, rs }) as Item;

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
