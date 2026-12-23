import { describe, expect, it } from 'vitest';
import { gridPath, gridRuns, tablePaint, withGridStyle, type GridAxis } from '../src/labs/tableGrid';
import { withInserted, withMoved, withRemoved } from '../src/labs/tableMove';
import { freshTable, withCellFormats, withCounts } from '../src/model/table';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

const table = (): Item => ({ id: 'g', type: 'table', x: 0, y: 0, z: 1, ...freshTable() } as Item);
const grid = (item: Item, cells: number[], axis: GridAxis, style: { color?: string; opacity?: number }) =>
  ({ ...item, ...withGridStyle(item, cells, axis, style) });

describe('table parameters', () => {
  it('recognises only the faint default ink, preserving explicit colour and opacity choices', () => {
    const t = table();
    expect(tablePaint([t], [], 'vertical').faintInk).toBe(true);
    expect(tablePaint([t], [0, 1], 'horizontal').faintInk).toBe(true);
    const changed = grid(t, [0], 'horizontal', {opacity:.38});
    expect(tablePaint([changed], [0], 'horizontal').faintInk).toBeUndefined();
    expect(tablePaint([changed], [], 'horizontal').faintInk).toBeUndefined();
    expect(tablePaint([changed], [], 'fill').faintInk).toBeUndefined();
  });

  it('retains the old outer stroke until a vertical colour is chosen, including tables without vc', () => {
    const t = { ...table(), sc: 'green', vc: undefined };
    expect(gridRuns(t).filter(l => l.outside).every(l => l.color === 'green' && l.opacity === .08)).toBe(true);
    const a = grid(t, [], 'horizontal', { color: 'pink', opacity: .5 });
    expect(gridRuns(a).filter(l => l.axis === 'vertical').map(l => l.color)).toEqual(Array(5).fill('green'));
    const b = grid(a, [], 'vertical', { color: 'teal', opacity: .8 });
    expect(gridRuns(b).filter(l => l.axis === 'vertical').every(l => l.color === 'teal' && l.opacity === .8)).toBe(true);
    expect(gridRuns(b).filter(l => l.axis === 'horizontal').every(l => l.color === 'pink' && l.opacity === .5)).toBe(true);
  });

  it('paints both outside and inside of just a 2x2 segment, once per shared border', () => {
    const cells = [5, 6, 9, 10];
    const t = grid(grid(table(), cells, 'vertical', {color: 'blue'}), cells, 'horizontal', {color: 'red'});
    const runs = gridRuns(t);
    expect(runs.filter(l => l.color === 'blue').map(l => [l.at, l.start, l.end])).toEqual([[120,40,120],[240,40,120],[360,40,120]]);
    expect(runs.filter(l => l.color === 'red').map(l => [l.at, l.start, l.end])).toEqual([[40,120,360],[80,120,360],[120,120,360]]);
    expect(runs.reduce((sum, l) => sum + l.end - l.start, 0)).toBe(5*200 + 6*480);
    expect(tablePaint([t], cells, 'vertical')).toEqual({color:'blue', opacity:.04});
    expect(tablePaint([t], [], 'vertical').color).toBeUndefined();
    expect(tablePaint([t], [15], 'horizontal').color).toBe('ink');
  });

  it('replaces a shared border from either side and preserves the other property', () => {
    const t = grid(table(), [0], 'vertical', {color:'#ff0080',opacity:.6});
    const next = grid(t, [1], 'vertical', {color:'none'});
    expect(gridRuns(next).find(l => l.at === 120 && l.axis === 'vertical')).toMatchObject({color:'none',opacity:.6});
    const reset = grid(next, [], 'vertical', {color:'yellow'});
    expect(tablePaint([reset], [], 'vertical')).toEqual({color:'yellow'});
    expect(tablePaint([reset], [0], 'vertical')).toEqual({color:'yellow',opacity:.6});
    expect(tablePaint([t], [0], 'vertical').color).toBe('#ff0080');
  });

  it('does not bridge holes, bleed across corners, or duplicate header borders on resize', () => {
    const t = grid(table(), [3, 19], 'vertical', { color:'orange' });
    const side = gridRuns(t).filter(l => l.at === t.w);
    expect(side.map(l => [l.start, l.end, l.color])).toEqual([[0,40,'orange'], [40,160,'ink'], [160,200,'orange']]);
    expect(gridPath(side[0], 0, 0, t.w, t.h, 8)[1]).toHaveLength(6);
    const wide = { ...t, ...withCounts(t, 6, 5) };
    expect(wide.cellFmt?.[4]).toEqual({bg:'blue',bgo:.3,fw:700});
    const inserted = { ...t, ...withInserted(t, 'col', 4) };
    expect(inserted.cellFmt?.[4]?.edges).toBeUndefined();
    const moved = { ...t, ...withMoved(t, 'row', 4, 3) };
    expect(tablePaint([moved], [15], 'vertical').color).toBe('orange');
    const cut = { ...t, ...withRemoved(t, 'row', 4) };
    expect(gridRuns(cut).filter(l => l.color === 'orange')).toHaveLength(2);
  });

  it('keeps text formatting and cell fills on undo, round trip and independent line changes', () => {
    const b = new Board();
    try {
      const t = table();
      b.add(t);
      b.update(t.id, withCellFormats(t, [0, 5], {bg:'red', bgo:.7}));
      const filled = b.get(t.id)!;
      expect(filled.cellFmt?.[0]).toEqual({bg:'red', bgo:.7, fw:700});
      expect(filled.cellFmt?.[1]?.bg).toBe('blue');
      b.beginGesture();
      b.update(t.id, withGridStyle(filled, [5], 'horizontal', {color:'purple'}));
      b.endGesture();
      const copy = JSON.parse(JSON.stringify(b.get(t.id)));
      expect(tablePaint([copy], [5], 'horizontal').color).toBe('purple');
      expect(tablePaint([copy], [5], 'fill')).toEqual({color:'red',opacity:.7});
      b.undo();
      expect(b.get(t.id)).toEqual(filled);
    } finally { b.doc.destroy(); }
  });
});
