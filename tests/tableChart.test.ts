import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { copiesOf } from '../src/editor/copies';
import { drawTableChart, pieParts } from '../src/labs/drawTableChart';
import { chartColumns, chartNumber, initialColumns, makeChart, pieAllowed } from '../src/labs/tableChart';
import { Board } from '../src/model/board';
import { syncOps } from '../src/model/components';
import { DEFAULTS, type Item } from '../src/model/types';

const table: Item = {
  id: 'table', type: 'table', x: 0, y: 0, z: 1, w: 360, h: 160,
  cols: [120, 120, 120], rows: [40, 40, 40, 40],
  cells: ['Месяц', 'Продажи', 'Расходы', 'Январь', '1 100,50', '320', 'Февраль', '1750', '420', 'Март', '1250', ''],
};
const [category, sales, expenses] = chartColumns(table);
const chart = makeChart(table, 'bar', category, [sales, expenses])!;
const item: Item = { id: 'graph', type: 'chart', x: 450, y: 0, z: 2, ...DEFAULTS.chart, chart };

function linked() {
  const board = new Board();
  board.add(table);
  board.add(item);
  return board;
}

describe('table chart data', () => {
  it.each(['bar', 'line', 'pie'] as const)('draws the three month labels on a %s chart', kind => {
    const months = ['Январь', 'Февраль', 'Март'];
    const horizontal = { ...table, rows: [40, 40], cells: [...months, '10', '20', '30'] };
    const picked = initialColumns(chartColumns(horizontal))!;
    const data = makeChart(horizontal, kind, picked.category, picked.series)!;
    const labels: string[] = [];
    const ctx = new Proxy({
      measureText: (s: string) => ({ width: s.length * 7 }),
      fillText: (s: string) => labels.push(s),
    }, {
      get(target, key) {
        return Reflect.get(target, key) ?? ((...args: unknown[]) => {
          for (const arg of args) if (typeof arg === 'number') expect(Number.isFinite(arg)).toBe(true);
        });
      },
    }) as unknown as CanvasRenderingContext2D;
    drawTableChart(ctx, item, data, { surface: 'white', ink: 'black', muted: 'gray', line: 'silver' });
    expect(labels.filter(s => months.includes(s))).toEqual(months);
    if (kind === 'pie') expect(pieParts(data).map(p => p.fraction)).toEqual([1/6, 2/6, 3/6]);
  });

  it('uses the headers as labels for a single horizontal row, including its first number', () => {
    const horizontal = { ...table, cells: ['Январь', 'Февраль', 'Март', '10', '20', '30'] };
    const picked = initialColumns(chartColumns(horizontal))!;
    const pie = makeChart(horizontal, 'pie', picked.category, picked.series)!;
    expect(pie.labels).toEqual(['Январь', 'Февраль', 'Март']);
    expect(pie.series[0].values).toEqual([10, 20, 30]);
    const b = new Board();
    b.add(horizontal);
    b.add({ ...item, chart: pie });
    b.update(table.id, { cells: ['Январь', 'Февраль', 'Март', '15', '20', '30'] });
    expect(b.get(item.id)?.chart?.series[0].values).toEqual([15, 20, 30]);
  });

  it('keeps empty values as gaps on a line, not zeros or a shortened time axis', () => {
    const line = makeChart(table, 'line', category, [expenses])!;
    expect(line.series[0].values).toEqual([320, 420, null]);
    expect(line.labels).toHaveLength(3);
  });

  it('uses the table inside each instance, without writing projected data into its component', () => {
    const b = linked();
    b.add({ id: 'parent', type: 'frame', x: 0, y: 0, z: -1, w: 1020, h: 360, comp: true, members: [table.id, item.id] });
    b.add({ id: 'copy', type: 'frame', x: 1200, y: 0, z: 3, w: 1020, h: 360, inst: 'parent', members: [] });
    b.sync(syncOps(b.itemsForSync(), []));
    const copy = b.list().find(it => it.from === item.id)!;
    const source = b.list().find(it => it.from === table.id)!;
    expect(copy.chart?.source).toBe(source.id);
    b.update(source.id, { cells: table.cells!.map((v, i) => i === 4 ? '141' : v) });
    b.sync(syncOps(b.itemsForSync(), []));
    expect(b.get(copy.id)?.chart?.series[0].values[0]).toBe(141);
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(1100.5);
  });

  it('freezes the last readable values when the table is deleted during an invalid edit', () => {
    const b = linked();
    b.update(table.id, { cells: table.cells!.map((v, i) => i === 4 ? '32' : v) });
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(32);
    b.update(table.id, { cells: [] });
    expect(b.get(item.id)?.chart?.unavailable).toBe(true);
    b.remove([table.id]);
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(32);
    expect(b.get(item.id)?.chart?.unavailable).toBeUndefined();
  });

  it('keeps the last valid pie if the source is removed after entering a negative value', () => {
    const b = linked();
    b.update(item.id, { chart: makeChart(table, 'pie', category, [sales]) });
    const set = (n: string) => b.update(table.id, { cells: table.cells!.map((v, i) => i === 4 ? n : v) });
    set('35');
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(35);
    set('-1');
    expect(b.get(item.id)?.chart?.unavailable).toBe(true);
    b.remove([table.id]);
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(35);
    b.undo();
    expect(b.get(item.id)?.chart?.source).toBe(table.id);
    set('26');
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(26);
  });

  it('detects numeric columns, no calendar, embedded, empty or headerless tables', () => {
    expect(initialColumns(chartColumns(table))).toEqual({ category, series: [sales, expenses] });
    expect(chart.labels).toEqual(['Январь', 'Февраль', 'Март']);
    expect(chart.series[0].values).toEqual([1100.5, 1750, 1250]);
    expect(chart.series[1].values).toEqual([320, 420, null]);
    for (const patch of [{ calendar: '2026-12' }, { inDoc: 'doc' }, { cells: [] },
      { cells: ['', '', '', 'A', '1', '2'] }, { cells: ['A', 'B', 'C', 'D', '17.12.2026', 'код 5'] }]) {
      expect(initialColumns(chartColumns({ ...table, ...patch }))).toBeUndefined();
    }
  });

  it('accepts decimal commas, currency, grouping, percentages and signed numbers only as complete values', () => {
    expect(chartNumber(' 1 234,56 ₽')).toEqual({ value: 1234.56, unit: '₽' });
    expect(chartNumber('$1,234.50')?.value).toBe(1234.5);
    expect(chartNumber('1.200,5')?.value).toBe(1200.5);
    expect(chartNumber('−0,45%')).toEqual({ value: -0.45, unit: '%' });
    for (const cell of ['12 34', '12/01', '2px', '1.2.3', '--2', 'NaN', '']) expect(chartNumber(cell)).toBeUndefined();
  });

  it('checks pie values and preserves the total for a long legend', () => {
    expect(pieAllowed([0, null])).toBe(false);
    expect(pieAllowed([10, -1])).toBe(false);
    expect(pieAllowed([2, null, 0])).toBe(true);
    const parts = pieParts({ ...chart, labels: Array.from({length: 12}, (_, i) => String(i)),
      series: [{ ...chart.series[0], values: Array(12).fill(1) }] });
    expect(parts).toHaveLength(8);
    expect(parts.reduce((n, p) => n + p.fraction, 0)).toBeCloseTo(1);
  });

  it('keeps units apart and does not turn a malformed column into zeros', () => {
    const [label, total, percent] = chartColumns({ ...table, cells: ['Товар', 'Цена', 'Доля', 'A', '43 ₽', '17%'] });
    expect(makeChart(table, 'line', label, [total, percent])).toBeUndefined();
    const b = linked();
    b.update(table.id, { cells: table.cells!.map((v, i) => i === 4 ? 'ошибка' : v) });
    expect(b.get(item.id)?.chart?.unavailable).toBe(true);
    b.undo();
    expect(b.get(item.id)?.chart?.unavailable).toBeUndefined();
  });

  it('follows columns on reorder, freezes the latest data on deletion and relinks in one undo', () => {
    const b = linked();
    const current = () => b.get(item.id)!.chart!;
    b.update(table.id, { cells: ['Месяц', 'Расходы', 'Продажи', 'Май', '10', '456'] });
    expect(current().series.map(s => s.values[0])).toEqual([456, 10]);
    b.remove([table.id]);
    expect(current().source).toBeUndefined();
    expect(current().series[0].values[0]).toBe(456);
    b.undo();
    expect(current().source).toBe(table.id);
    b.undo();
    expect(current().series[0].values[0]).toBe(1100.5);
    b.redo();
    b.redo();
    expect(current().source).toBeUndefined();
    expect(current().labels).toEqual(['Май']);
  });

  it('reflects edits and the saved snapshot in a second Yjs document', () => {
    const first = linked(), peer = new Board();
    const sync = () => Y.applyUpdate(peer.doc, Y.encodeStateAsUpdate(first.doc));
    sync();
    first.update(table.id, { cells: table.cells!.map((v, i) => i === 4 ? '9' : v) });
    sync();
    expect(peer.get(item.id)?.chart?.series[0].values[0]).toBe(9);
    first.remove([table.id]);
    sync();
    expect(peer.get(item.id)?.chart?.series[0].values[0]).toBe(9);
    expect(peer.get(item.id)?.chart?.source).toBeUndefined();
    expect(peer.undoManager.canUndo()).toBe(false);
  });

  it('remaps the source when table and chart are copied together', () => {
    const result = copiesOf([table, item], [], 20, 3);
    expect(result.items.find(i => i.chart)?.chart?.source).toBe(result.map.get(table.id));
    expect(copiesOf([item], [], 20, 3).items[0].chart?.source).toBe(table.id);
    expect(chart.source).toBe(table.id);
  });
});
