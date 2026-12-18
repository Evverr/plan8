import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { copiesOf } from '../src/editor/copies';
import { boardRows, encodeCsv, tableRows } from '../src/labs/exportCsv';
import { parseBoardCsv } from '../src/labs/csvImport';
import { Board } from '../src/model/board';
import { cardLayout } from '../src/model/card';
import type { Item } from '../src/model/types';

const note: Item = { type: 'sticky', id: 'a', text: 'Раз', x: 0, y: 0, w: 120, h: 120, z: 1 };

describe('CSV export', () => {
  it('writes UTF-8 BOM, localized delimiters, CRLF records, quotes and multiline text', () => {
    const body = 'Кофе; "чай", ☕\nВторая строка';
    for (const lang of ['ru', 'en'] as const) {
      const csv = encodeCsv([['Type', 'Text'], ['STICKER', body]], lang);
      const sep = lang === 'ru' ? ';' : ',';
      expect(csv).toBe('\uFEFF"Type"' + sep + '"Text"\r\n"STICKER"' + sep + '"Кофе; ""чай"", ☕\nВторая строка"\r\n');
      expect(parseBoardCsv(csv)[0].text).toBe(body);
    }
  });

  it('keeps blank cells, leading zeros, empty rows and the dimensions of a table', () => {
    const table: Item = { ...note, type: 'table', cols: [20, 30, 40], rows: [10, 20, 30],
      cells: ['Имя', '', 'Код', '', 'Евгений', '0003'] };
    expect(tableRows(table)).toEqual([['Имя', '', 'Код'], ['', 'Евгений', '0003'], ['', '', '']]);
    expect(encodeCsv(tableRows(table), 'ru')).toContain('"0003"\r\n"";"";""\r\n');
  });

  it('protects spreadsheet cells from evaluating formulas without escaping negative numbers', () => {
    const values = ['=1+2', ' +test', '-A1', '@test', '\t=1', '\r=1', '＝1'];
    expect(encodeCsv([values], 'en')).toEqual('\uFEFF' + values.map(v => '"\'' + v + '"').join(',') + '\r\n');
    expect(encodeCsv([['-1', '-1,25', '1+2']], 'ru')).toBe('\uFEFF"-1";"-1,25";"1+2"\r\n');
  });

  it('preserves unknown and imported creation dates, stamps new objects once and syncs the date', () => {
    const b = new Board(), peer = new Board();
    const imported = { ...note, id: 'b', csvCreatedAt: '2024-12-04 10:53:22 +02:00' };
    b.replaceAll([note, imported], []);
    expect(b.get('a')?.csvCreatedAt).toBeUndefined();
    expect(b.get('b')?.csvCreatedAt).toBe(imported.csvCreatedAt);
    const copy = copiesOf([imported], [], 10, 1).items[0];
    b.add(copy);
    const stamp = b.get(copy.id)?.csvCreatedAt;
    expect(stamp).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(stamp).not.toBe(imported.csvCreatedAt);
    b.update(copy.id, { text: 'Два' });
    Y.applyUpdate(peer.doc, Y.encodeStateAsUpdate(b.doc));
    expect(peer.get(copy.id)?.csvCreatedAt).toBe(stamp);
    expect(peer.get('a')?.csvCreatedAt).toBeUndefined();
  });

  it('groups card parts, keeps descriptions and links, and omits binary data and other objects from a selected frame', async () => {
    vi.stubGlobal('location', { search: '' });
    try {
      const { Editor } = await import('../src/editor/editor');
      const b = new Board(), e = new Editor(b);
      b.replaceAll([
        { ...note, id: 'f', type: 'frame', text: 'План', members: ['a'], w: 500, h: 500 },
        { ...note, x: 40, y: 40, type: 'task', text: 'Задача', desc: 'Подробности', csvCreatedAt: '2024',
          url: 'https://one.test/', links: [{ s: 0, e: 2, url: 'https://two.test/' }] },
        { ...note, type: 'image', id: 'pic', text: 'Фото', x: 600, src: 'data:image/png;base64,AA' },
        { ...note, type: 'frame', id: 'c', x: 800, text: 'Карточка', inst: '@object', objectLayout: cardLayout(), members: ['shape', 'label'] },
        { ...note, type: 'rect', id: 'shape', x: 800, host: 'c', text: '' },
        { ...note, type: 'text', id: 'label', x: 810, host: 'c', text: 'Текст карточки' },
      ], []);
      const all = boardRows(e, 'all');
      expect(all).toHaveLength(5);
      expect(all).toContainEqual(['Карточка', 'Текст карточки', '', '', '']);
      expect(JSON.stringify(all)).not.toContain('base64');
      e.setSelection(['f']);
      expect(boardRows(e, 'selection').slice(1)).toEqual([
        ['Фрейм', 'План', '', '', ''],
        ['Задача', 'Задача', 'Подробности', 'https://one.test/\nhttps://two.test/', '2024'],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
