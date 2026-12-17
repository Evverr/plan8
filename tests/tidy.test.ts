import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { dropSlot, existingGrid, gapLines, gridCols, gridOrder, gridPlaces } from '../src/labs/tidy';

const s = (id: string, x: number, y: number, w = 100, h = 100): Item => ({ id, type: 'sticky', x, y, w, h, z: 0 });

describe('laying out in a grid', () => {
  it.each([[2, 6], [6, 2], [3, 5]])('fits a noisy grid of %i columns by %i rows without changing reading order', (cols, rows) => {
    const items = Array.from({ length: cols * rows }, (_, i) =>
      s(String(i), i % cols * 150 + i % 7 - 3, Math.floor(i / cols) * 125 + i % 9 - 4));
    const grid = existingGrid([...items].reverse())!;
    expect(grid.cols).toBe(cols);
    expect(grid.items).toEqual(items);
    expect(Math.abs(grid.gx - 50)).toBeLessThan(5);
    expect(Math.abs(grid.gy - 25)).toBeLessThan(5);
  });

  it('keeps a missing cell through spacing changes and places handles between real tracks', () => {
    const items = [s('a', 0, 4), s('c', 300, -4), s('d', -2, 130), s('e', 150, 130), s('f', 302, 130)];
    const g = existingGrid(items)!;
    expect(g.slots).toEqual([0, 2, 3, 4, 5]);
    const places = gridPlaces(g.items, g.cols, 20, 40, { x: 0, y: 0 }, g);
    expect(places.get('c')).toEqual({ x: 240, y: 0 });
    expect(places.get('e')).toEqual({ x: 120, y: 140 });
    const moved = g.items.map(i => ({ ...i, ...places.get(i.id) }));
    expect(gapLines(moved, { ...g, ids: moved.map(i => i.id), gx: 20, gy: 40 }).map(l => l.at)).toEqual([110, 230, 120]);
  });

  it('recognises aligned centres for different sizes', () => {
    const items = [s('a', 0, 0), s('b', 180, 0), s('c', 30, 150, 40), s('d', 160, 150, 140)];
    const g = existingGrid(items)!;
    expect(g.anchor.x).toBe(.5);
    const at = gridPlaces(g.items, g.cols, g.gx, g.gy, { x: 0, y: 0 }, g);
    expect(at.get('a')!.x + 50).toBe(at.get('c')!.x + 20);
    expect(at.get('b')!.x + 50).toBe(at.get('d')!.x + 70);
  });

  it('uses the compact fallback for a stack or diagonal', () => {
    const diagonal = Array.from({ length: 6 }, (_,i) => s(String(i), i*120, i*120));
    expect(existingGrid(diagonal)).toBeNull();
    expect(existingGrid([s('a',0,0),s('b',2,3),s('c',150,0),s('d',0,150)])).toBeNull();
  });

  it('reads a heap row by row, each left to right', () => {
    const heap = [s('c', 300, 0), s('a', 0, 10), s('e', 120, 260), s('b', 150, -20), s('d', 10, 240)];
    expect(gridOrder(heap, 3).map((i) => i.id).join('')).toBe('abcde');
  });

  it('each column as wide as its widest, each row as tall as its tallest, the gaps between', () => {
    const items = [s('a', 0, 0, 100, 50), s('b', 0, 0, 150, 80), s('c', 0, 0, 120, 60)];
    const at = gridPlaces(items, 2, 10, 20, { x: 0, y: 0 });
    expect([...at.values()]).toEqual([{ x: 0, y: 0 }, { x: 130, y: 0 }, { x: 0, y: 100 }]);
  });

  it('the gap lines down the middle of each gap, as long as the grid', () => {
    const items = [s('a', 0, 0), s('b', 124, 0), s('c', 0, 124)];
    expect(gapLines(items, { ids: ['a', 'b', 'c'], cols: 2, gx: 24, gy: 24 })).toEqual([
      { axis: 'col', at: 112, from: 0, to: 224 },
      { axis: 'row', at: 112, from: 0, to: 224 },
    ]);
  });

  it('an item dragged right of the last column makes another; below the rows, a row of its own', () => {
    const a = s('a', 0, 0), b = s('b', 124, 0), c = s('c', 0, 124);
    // Two over one: C taken right of B puts all three in a row.
    const right = dropSlot([a, b], c, 2, 24, 24, { x: 0, y: 0 }, { x: 300, y: 50 });
    expect([right.order.map((i) => i.id).join(''), right.cols]).toEqual(['abc', 3]);
    // Three in a row: C taken below them starts a row, the grid two across.
    const below = dropSlot([a, b], c, 3, 24, 24, { x: 0, y: 0 }, { x: 50, y: 160 });
    expect([below.order.map((i) => i.id).join(''), below.cols]).toEqual(['abc', 2]);
    // Taken to the front.
    expect(dropSlot([a, b], c, 2, 24, 24, { x: 0, y: 0 }, { x: 10, y: 10 }).order.map((i) => i.id).join('')).toBe('cab');
  });

  it('things roughly in a row stay one row; roughly in a column, one column; a heap, near square', () => {
    expect(gridCols([s('a', 0, 0), s('b', 150, 30), s('c', 320, -20), s('d', 500, 10)])).toBe(4);
    expect(gridCols([s('a', 0, 0), s('b', 30, 150), s('c', -20, 320)])).toBe(1);
    expect(gridCols([s('a', 0, 0), s('b', 200, 40), s('c', 40, 200), s('d', 220, 180), s('e', 100, 400)])).toBe(3);
  });
});
