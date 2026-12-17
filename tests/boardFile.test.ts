import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../src/model/board';
import { boardFileTitle, decodeBoardFile, encodeBoardFile } from '../src/collab/boardFile';
import { DiscussionFeed } from '../src/labs/wishes';

describe('a board file (.plnt)', () => {
  const doc = new Y.Doc(), board = new Board(doc);
  board.add({ id: 's', type: 'sticky', x: 10, y: 20, w: 160, h: 160, z: 1, text: 'Привет' });
  board.setTitle('Моя доска');
  const bytes = encodeBoardFile(doc);

  it('takes the filename without the last Plan extension, preserving dots and long names', () => {
    expect(boardFileTitle(' Проект. Новое название длиннее тридцати знаков.PLNT')).toBe('Проект. Новое название длиннее тридцати знаков');
    expect(boardFileTitle('А.plnt.plnt')).toBe('А.plnt');
    expect(boardFileTitle('.plnt')).toBe('');
  });

  it('writes the chosen name into the file without changing the original document', () => {
    const got = decodeBoardFile(encodeBoardFile(doc, 'Новая версия'));
    if ('error' in got) throw new Error(got.error);
    const saved = new Board();
    Y.applyUpdate(saved.doc, got.update);
    expect(saved.title).toBe('Новая версия');
    expect(saved.get('s')?.text).toBe('Привет');
    expect(board.title).toBe('Моя доска');
  });

  it('begins with PLANPLNT, the version and the length of the board in it', () => {
    expect(new TextDecoder().decode(bytes.subarray(0, 8))).toBe('PLANPLNT');
    expect(bytes[8]).toBe(1);
    expect(new DataView(bytes.buffer).getUint32(10, true)).toBe(bytes.length - 14);
  });

  it('read back, it is the board as it was', () => {
    const got = decodeBoardFile(bytes);
    if ('error' in got) throw new Error(got.error);
    const copy = new Y.Doc();
    Y.applyUpdate(copy, got.update);
    const b = new Board(copy);
    expect(b.title).toBe('Моя доска');
    expect(b.get('s')).toMatchObject({ text: 'Привет', x: 10, y: 20 });
  });

  it('keeps this board\'s discussion in the file without giving it to another board', () => {
    const sourceDoc = new Y.Doc(), source = new Board(sourceDoc);
    new DiscussionFeed(source).add('Вместе с доской');
    const got = decodeBoardFile(encodeBoardFile(sourceDoc));
    if ('error' in got) throw new Error(got.error);
    const copyDoc = new Y.Doc();
    Y.applyUpdate(copyDoc, got.update);
    expect(new DiscussionFeed(new Board(copyDoc)).list('new')).toMatchObject([{ text: 'Вместе с доской' }]);
    expect(new DiscussionFeed(new Board(new Y.Doc())).list('new')).toEqual([]);
  });

  it('says what is wrong with what is not one', () => {
    expect(decodeBoardFile(new TextEncoder().encode('hello world, not a board'))).toEqual({ error: 'Это не файл доски' });
    const newer = bytes.slice(); newer[8] = 9;
    expect(decodeBoardFile(newer)).toEqual({ error: 'Файл из более новой версии Plan' });
    expect(decodeBoardFile(bytes.slice(0, 40))).toEqual({ error: 'Файл повреждён: он короче, чем должен быть' });
  });
});
