import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { docFragment, docLinkPage, selectedTextAnchor } from '../src/labs/docLinks';
import { docLines, pageCount } from '../src/labs/docPage';
import { fromMarkdown } from '../src/labs/richDoc';

const doc = (md: string): Item => ({
  id: 'toc', type: 'page', x: 0, y: 0, w: 460, h: 420, z: 0, fs: 16, ...fromMarkdown(md),
}) as Item;

describe('links within a document', () => {
  it('tracks a selected phrase after edits move its page, skipping a matching link label', () => {
    const phrase = 'Итог 20% & срок';
    const d = doc(phrase + '\n' + 'Строка\n'.repeat(38) + phrase);
    const text = d.text!, s = text.lastIndexOf(phrase);
    const anchor = selectedTextAnchor({ text, s, e: text.length });
    const target = docFragment(anchor)!;
    const prefix = 'Вставка\n'.repeat(12);
    const moved = { ...d, text: prefix + text, links: [{ s: prefix.length, e: prefix.length + phrase.length, url: anchor }] };
    expect(docLinkPage(d, target)).toBe(pageCount(d) - 1);
    expect(docLinkPage(moved, target)).toBe(pageCount(moved) - 1);
    expect(docLinkPage({ ...moved, text: moved.text.slice(0, -phrase.length) }, target)).toBeNull();
    expect(docLinkPage(moved, docFragment('#:~:text=' + encodeURIComponent(phrase))!)).toBe(pageCount(moved) - 1);
  });

  it('recognizes local fragments without hijacking addresses containing a fragment', () => {
    expect(docFragment('#' + encodeURIComponent('Мой раздел'))).toBe('Мой раздел');
    expect(docFragment('https://#итоги')).toBe('итоги');
    expect(docFragment('#100%')).toBe('100%');
    expect(docFragment('https://example.org/#итоги')).toBeNull();
    expect(docFragment('other.md#итоги')).toBeNull();
  });

  it('finds the first line of a wrapped heading and follows it after repagination', () => {
    const title = 'Итоги проекта за очень долгий период времени';
    const d = doc('[Оглавление](#итоги-проекта-за-очень-долгий-период-времени)\n' +
      'Текст\n'.repeat(36) + '## ' + title + '!');
    const target = docFragment(d.links![0].url)!;
    const first = docLinkPage(d, target);
    expect(docLines(d).filter(l => l.h).length).toBeGreaterThan(1);
    expect(first).toBe(docLines(d).find(l => l.h)?.page);
    expect(first).toBeGreaterThan(0);
    const taller = { ...d, h: 900 };
    expect(docLinkPage(taller, target)).toBeLessThan(first!);
    expect(docLinkPage(taller, target)).toBe(docLines(taller).find(l => l.h)?.page);
  });

  it('handles duplicate headings, wiki links and missing targets', () => {
    const d = doc('[[#Итоги дня|Итоги]]\n## Итоги дня\n' + 'Текст\n'.repeat(30) + '## Итоги дня');
    expect(d.links?.[0].url).toBe('#Итоги дня');
    expect(docLinkPage(d, 'Итоги дня')).toBe(0);
    expect(docLinkPage(d, 'итоги-дня-1')).toBeGreaterThan(0);
    expect(docLinkPage(d, 'текст')).toBeNull();
    expect(docLinkPage(d, 'итоги-дня-2')).toBeNull();
  });

  it('keeps page numbers one-based and rejects pages outside the document', () => {
    const d = doc('Строка\n'.repeat(30));
    expect(docLinkPage(d, '')).toBe(0);
    expect(docLinkPage(d, 'page=2')).toBe(1);
    expect(docLinkPage(d, 'page=0')).toBeNull();
    expect(docLinkPage(d, 'page=' + (pageCount(d) + 1))).toBeNull();
  });
});
