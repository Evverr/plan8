import { afterAll, describe, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import { Editor } from '../src/editor/editor';
import type { Item } from '../src/model/types';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
afterAll(() => vi.unstubAllGlobals());

const frame: Item = { id: 'frame', type: 'frame', x: 0, y: 0, w: 400, h: 300, z: 0, members: ['inside'], lock: true };
const note: Item = { id: 'inside', type: 'sticky', x: 40, y: 40, w: 80, h: 80, z: 1 };

function setup(container = frame) {
  const board = new Board();
  board.add(container);
  board.add(note);
  return new Editor(board);
}

describe('locked frames', () => {
  it('keeps new objects independent and accepts them again on a drop after unlocking', () => {
    const ed = setup();
    ed.addItem({ ...note, id: 'new', x: 180 });
    expect(ed.board.get(frame.id)?.members).toEqual(['inside']);
    const movable = ed.dragSet(ed.board.list(), new Set(['inside', 'new']));
    expect([...movable.keys()]).toEqual(['new']);
    ed.board.update(frame.id, { lock: undefined });
    expect(ed.board.get(frame.id)?.members).toEqual(['inside']);
    ed.settle(['new']);
    expect(ed.board.get(frame.id)?.members).toEqual(['inside', 'new']);
  });

  it('releases a dragged item from its old frame without attaching it to the locked one', () => {
    const ed = setup();
    ed.board.add({ ...frame, id: 'other', lock: undefined, x: 500, members: ['moving'] });
    ed.board.add({ ...note, id: 'moving', x: 540 });
    ed.board.update('moving', { x: 170 });
    ed.settle(['moving']);
    expect(ed.board.get('other')?.members).toEqual([]);
    expect(ed.board.get(frame.id)?.members).toEqual(['inside']);
  });

  it('does not attach new items to a container inside the locked frame', () => {
    const ed = setup({ ...frame, members: ['inner'] });
    ed.board.add({ ...frame, id: 'inner', lock: undefined, w: 300, h: 220, comp: true });
    ed.addItem({ ...note, id: 'new', x: 160 });
    expect(ed.board.get('inner')?.members).toEqual(['inside']);
    expect(ed.board.get(frame.id)?.members).toEqual(['inner']);
  });

  it('keeps existing contents on older boards without an explicit member list', () => {
    const ed = setup({ ...frame, members: undefined });
    ed.addItem({ ...note, id: 'new', x: 180 });
    expect(ed.board.get(frame.id)?.members).toEqual(['inside']);
  });
});
