import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../src/model/board';
import { layoutCsv, parseBoardCsv, readBoardCsv } from '../src/labs/csvImport';

describe('board CSV', () => {
  it('reads Bitrix24 records with quoted separators, quotes, line breaks and duplicate entries', () => {
    const row = 'STICKER;"Задача; ""тест""\r\nвторая";2026-10-27 15:20:57';
    const rows = parseBoardCsv('\uFEFFType;Text;Created At\r\n' + row + '\r\n' + row + '\r\nTEXT;;\r\n');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ type: 'STICKER', text: 'Задача; "тест"\nвторая', created: '2026-10-27 15:20:57' });
  });
  it('keeps Miro card text, description, URL and tags, with and without a header', () => {
    const body = '"A, B",https://example.org,"one, two"\n,"Notes\nmore",\n';
    const entries = parseBoardCsv('Text,Description/URL,Tags\n' + body);
    expect(entries).toEqual(parseBoardCsv(body));
    expect(entries).toEqual(parseBoardCsv('Text,Card description / URL,Sticky note / card tags\n' + body));
    expect(entries[0]).toMatchObject({ type: 'STICKER', text: 'A, B\nhttps://example.org\none, two', url: 'https://example.org' });
    expect(entries[1].text).toBe('Notes\nmore');
    expect(parseBoardCsv('Text\nПривет\nМир').map(e => e.text)).toEqual(['Привет', 'Мир']);
    expect(parseBoardCsv('Text,Description,Tags\n=1+1,javascript:alert(1),')[0].url).toBeUndefined();
  });
  it('reads Excel delimiters, Russian headings and Windows-1251', async () => {
    expect(parseBoardCsv('sep=;\nТекст;Тип\nA;FRAME')[0].type).toBe('FRAME');
    const bytes = new Uint8Array([84,101,120,116,10,207,240,232,226,229,242]);
    expect((await readBoardCsv(new File([bytes], 'test.CSV')))[0].text).toBe('Привет');
  });
  it('rejects empty, malformed or oversized input before editing the board', () => {
    for (const csv of ['', 'Type;Text;Created At\nSTICKER;;', 'Type,Date\nfoo,bar', 'Text\n"open',
      'Text\n"abc"rest', 'Text\n\x00', 'Text\n' + 'a\n'.repeat(10001)]) expect(() => parseBoardCsv(csv)).toThrow();
  });
  it('creates a grid of editable objects on a fresh board and syncs them across clients', () => {
    const b = new Board(), other = new Board();
    const sync = () => Y.applyUpdate(other.doc, Y.encodeStateAsUpdate(b.doc));
    const items = layoutCsv(parseBoardCsv('Type;Text;Created At\nSTICKER;Test;2025\nFRAME;Sprint;\nRECTANGLE;A;\nCIRCLE;B;\nDIAMOND;C;\nIMAGE;photo.jpg;\nCODE_BLOCK;let x = 2;'));
    expect(items.map(i => i.type)).toEqual(['sticky', 'frame', 'rect', 'ellipse', 'polygon', 'text', 'rect']);
    expect(items[4].shape).toBe('rhombus');
    expect(items[6].code).toBe('plain');
    items.forEach((a, i) => {
      for (const next of items.slice(i+1)) expect(next.x >= a.x+a.w || next.y >= a.y+a.h).toBe(true);
    });
    b.addImported(items);
    sync();
    expect(other.list()).toHaveLength(7);
    expect(other.get(items[0].id)).toMatchObject({ csvCreatedAt: '2025', x: 0, y: 0 });
    b.undo();
    sync();
    expect(other.list()).toHaveLength(0);
    b.redo();
    expect(b.list()).toHaveLength(7);
  });
});
