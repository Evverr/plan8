import { afterAll, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';
import { Editor } from '../src/editor/editor';
import { moveGesture } from '../src/editor/gestures';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
afterAll(() => vi.unstubAllGlobals());

const frame: Item = { id: 'f', type: 'frame', x: 0, y: 0, w: 400, h: 300, z: 0, members: ['a', 'b'] };
const a: Item = { id: 'a', type: 'sticky', x: 50, y: 50, w: 90, h: 90, z: 1, color: 'green' };
const b = { ...a, id: 'b', x: 230 };

function select(items: Item[], x = 420, y = 330, base: string[] = []) {
  const board = new Board();
  for (const item of items) board.add(item);
  const editor = new Editor(board);
  moveGesture(editor, { type: 'marquee', start: { x: -20, y: -20 }, base: new Set(base), rect: null },
    {} as PointerEvent, { x, y }, { x, y });
  return [...editor.selection].sort();
}

it('selects an enclosed frame and all its items, also on older boards without explicit membership', () => {
  expect(select([frame, a, b])).toEqual(['a', 'b', 'f']);
  expect(select([{ ...frame, members: undefined }, a, b])).toEqual(['a', 'b', 'f']);
});

it('keeps an edge hit on the frame alone and picks only intersected contents on partial overlap', () => {
  expect(select([frame, a, b], 15, 15)).toEqual(['f']);
  expect(select([frame, a, b], 420, 15)).toEqual(['f']);
  expect(select([frame, a, b], 160, 160)).toEqual(['a']);
  expect(select([frame, a, b], 399, 300)).toEqual(['a', 'b']);
  expect(select([frame, a, b], 400, 300)).toEqual(['a', 'b', 'f']);
});

it('keeps locked and fully transparent members out and leaves folded frames closed', () => {
  expect(select([frame, { ...a, lock: true }, { ...b, fo: 0 }])).toEqual(['f']);
  expect(select([frame, { ...a, lock: true }, { ...b, fo: 0 }], 15, 15)).toEqual(['f']);
  expect(select([{ ...frame, fold: { w: 400, h: 300 } }, a, b])).toEqual(['f']);
  expect(select([{ ...frame, hid: true }, a, b])).toEqual(['f']);
});

it('retains the board rule that a manually hidden object can still be selected to reveal it', () => {
  expect(select([frame, a, { ...b, hid: true }])).toEqual(['a', 'b', 'f']);
});

it('includes nested frames on older boards without splitting a component into parts', () => {
  const nested = { ...frame, id: 'nested', x: 30, y: 30, w: 300, h: 160 };
  const outer = { ...frame, members: ['nested'] };
  expect(select([outer, nested, a, b], 15, 15)).toEqual(['f']);
  expect(select([outer, nested, a, b])).toEqual(['a', 'b', 'f', 'nested']);
  expect(select([outer, { ...nested, comp: true }, a, b])).toEqual(['f', 'nested']);
});

it('toggles each hit once against the Shift selection', () => {
  expect(select([frame, a, b], 420, 330, ['a', 'other'])).toEqual(['b', 'f', 'other']);
});
