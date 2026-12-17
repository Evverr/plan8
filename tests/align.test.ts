import { afterAll, describe, expect, it, vi } from 'vitest';
import { Editor } from '../src/editor/editor';
import { alignItems } from '../src/labs/align';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
afterAll(() => vi.unstubAllGlobals());

const note = (id: string, x: number, y: number, gp?: string[]): Item =>
  ({ id, type: 'sticky', x, y, w: 40, h: 40, z: 1, gp });

function setup(...items: Item[]) {
  const board = new Board();
  for (const it of items) board.add(it);
  const editor = new Editor(board);
  editor.setSelection(items.map(it => it.id), false);
  const point = (id: string) => {
    const { x, y } = board.get(id)!;
    return [x, y];
  };
  return { editor, point };
}

describe('alignment of grouped items', () => {
  it.each([
    ['left', 0, 120], ['center', 100, 120], ['right', 200, 120],
    ['top', 200, 0], ['middle', 200, 60], ['bottom', 200, 120],
  ] as const)('aligns the group by its %s, preserving offsets and undo', (side, x, y) => {
    const { editor, point } = setup(note('a', 200, 120, ['g']), note('b', 260.5, 200, ['g']), note('c', 0, 0));
    alignItems(editor, side);
    expect(point('a')).toEqual([x, y]);
    expect(point('b')).toEqual([x + 60.5, y + 80]);
    expect(point('c')).toEqual([side === 'right' ? 260.5 : side === 'center' ? 130.25 : 0,
      side === 'bottom' ? 200 : side === 'middle' ? 100 : 0]);
    editor.board.undo();
    expect(point('a')).toEqual([200, 120]);
    expect(point('b')).toEqual([260.5, 200]);
    expect(point('c')).toEqual([0, 0]);
  });

  it.each([true, false])('moves a grouped frame once with its contents (child selected: %s)', selected => {
    const { editor, point } = setup(
      { ...note('frame', 300, 60, ['a']), type: 'frame', w: 180, h: 180, members: ['child'] },
      note('child', 350, 110), note('sibling', 550, 65, ['a']),
      note('left', 40, 0, ['b']), note('other', 90, 80, ['b']));
    if (!selected) editor.setSelection(['frame', 'sibling', 'left', 'other'], false);
    alignItems(editor, 'left');
    expect(point('frame')).toEqual([40, 60]);
    expect(point('child')).toEqual([90, 110]);
    expect(point('sibling')).toEqual([290, 65]);
    expect(point('other')).toEqual([90, 80]);
  });

  it('keeps a single group intact and allows alignment inside an outer group', () => {
    const { editor, point } = setup(note('a', 100, 0, ['outer', 'inner']), note('b', 180, 60, ['outer', 'inner']),
      note('c', 20, 0, ['outer']), note('d', 0, 0, ['outer']));
    alignItems(editor, 'left');
    expect(point('b')).toEqual([180, 60]);
    editor.setSelection(['a', 'b', 'c'], false);
    alignItems(editor, 'left');
    expect(point('a')).toEqual([20, 0]);
    expect(point('b')).toEqual([100, 60]);
    expect(point('d')).toEqual([0, 0]);
  });

  it('keeps a group containing a locked item in place', () => {
    const { editor, point } = setup(note('a', 100, 0, ['g']), { ...note('b', 150, 40, ['g']), lock: true }, note('c', 0, 0));
    alignItems(editor, 'left');
    expect(point('a')).toEqual([100, 0]);
    expect(point('b')).toEqual([150, 40]);
  });
});
