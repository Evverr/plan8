import { describe, expect, it } from 'vitest';
import { withCounts } from '../src/model/table';
import type { Item } from '../src/model/types';

const table = { type: 'table', cols: [50, 110], rows: [25, 45], cells: ['A', 'B', 'C', 'D'],
  w: 160, h: 70, cellFmt: [null, { bg: 'blue' }, null, { fi: true }] } as Item;

describe('table dimensions', () => {
  it('extends both axes and continues header formatting without copying values', () => {
    const patch = withCounts(table, 4, 3);
    expect(patch).toMatchObject({ w: 380, h: 115, cols: [50, 110, 110, 110], rows: [25, 45, 45],
      cells: ['A','B','','','C','D','','','','','',''] });
    expect(patch.cellFmt?.[3]).toEqual({ bg: 'blue' });
    expect(patch.cellFmt?.[5]).toEqual({ fi: true });
    expect(patch.cellFmt?.[6]).toBeNull();
    expect(withCounts({ ...table, ...patch }, 2, 2)).toMatchObject({ cells: table.cells, cellFmt: table.cellFmt });
  });
  it('ignores invalid dimensions and fixed calendar grids', () => {
    for (const cols of [0, -1, NaN, 1.1, Infinity]) expect(withCounts(table, cols, 4)).toEqual({});
    expect(withCounts({ ...table, calendar: '2026-01' } as Item, 3, 4)).toEqual({});
  });
});
