import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { linkShape } from '../src/canvas/geometry';
import { copiesOf } from '../src/editor/copies';
import { chartWarning, drawTableChart, pieParts, seriesColors } from '../src/labs/drawTableChart';
import { chartExample } from '../src/labs/chartExample';
import { parameters, sharedGroups } from '../src/labs/sharedParams';
import { chartKinds, chartColumns, chartNumber, initialColumns, makeChart, pieAllowed, resolveChart } from '../src/labs/tableChart';
import { Board } from '../src/model/board';
import { syncOps } from '../src/model/components';
import { DEFAULTS, STRONG_COLORS, type Item } from '../src/model/types';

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
  it('shares the type control across linked and standalone charts, but not with their table', () => {
    const group = (it: Item) => [{ targets: [it], keys: parameters(it, () => undefined) }];
    const standalone = { ...item, id: 'standalone', chart: { ...chart, source: undefined } };
    expect(sharedGroups([group(item), group(standalone)])[0].keys).toEqual(new Set(['chartKind']));
    expect(sharedGroups([group(item), group(table)])).toEqual([]);
  });

  it('labels the displayed series and draws a centred white hole with extra space around the ring', () => {
    const labels: string[] = [];
    const arcs: Array<{ x: number; y: number; radius: number; fill: string }> = [];
    const ctx = new Proxy({
      measureText: (s: string) => ({ width: s.length * 7 }),
      fillText: (s: string) => labels.push(s),
      arc(this: CanvasRenderingContext2D, x: number, y: number, radius: number) {
        arcs.push({ x, y, radius, fill: String(this.fillStyle) });
      },
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawTableChart(ctx, item, { ...chart, kind: 'pie' }, { surface: 'white', ink: 'black', muted: 'gray', line: 'silver' });
    expect(labels[0]).toBe('Продажи');
    expect(labels).not.toContain('Расходы');
    const outer = arcs[0], hole = arcs[arcs.length - 1];
    expect(outer.x - outer.radius).toBeCloseTo(30);
    expect(item.h - outer.y - outer.radius).toBeGreaterThanOrEqual(32.5);
    expect(hole).toMatchObject({ x: outer.x, y: outer.y, fill: '#fff' });
    expect(hole.radius / outer.radius).toBeCloseTo(0.45);
  });

  it('draws two translucent radar polygons with a shared origin, scale and matching legend', () => {
    const data = chartExample('radar', 'ru').parts[1].chart!;
    const squares: number[] = [];
    const paths: { color: string; alpha: number; points: number[][] }[] = [];
    const opacity: number[] = [];
    const labels: string[] = [];
    let points: number[][] = [];
    const add = (x: number, y: number) => { points.push([x, y]); };
    const ctx = new Proxy({
      globalAlpha: 1, fillStyle: '',
      save() { opacity.push(this.globalAlpha); },
      restore() { this.globalAlpha = opacity.pop()!; },
      measureText: (s: string) => ({ width: s.length * 7 }),
      fillText: (s: string) => labels.push(s),
      roundRect(x: number, _y: number, w: number, h: number) { if (w === 12 && h === 12) squares.push(x); },
      beginPath() { points = []; },
      moveTo: add, lineTo: add,
      fill() { paths.push({color: this.fillStyle, alpha: this.globalAlpha, points}); },
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawTableChart(ctx, item, data, { surface: 'white', ink: 'black', muted: 'gray', line: 'silver' });
    const polygons = paths.filter(p => p.points.length === 5);
    expect(squares[0]).toBe(24);
    const palette = ['pink', 'purple', 'blue', 'teal', 'green', 'yellow', 'orange', 'red'].map(key => STRONG_COLORS[key]);
    expect(seriesColors('radar')).toEqual(palette);
    const colors = palette.slice(0, 2);
    expect(paths.slice(1, 3).map(p => p.color)).toEqual(colors);
    expect(paths.slice(1, 3).map(p => p.alpha)).toEqual([1, 1]);
    expect(polygons.map(p => p.color)).toEqual(colors);
    expect(polygons.map(p => p.alpha)).toEqual([.3, .3]);
    expect(labels).toEqual(['Ряд 1', 'Ряд 2', ...data.labels]);
    const [a, b] = polygons.map(p => p.points);
    expect(a[0][0]).toBeCloseTo(item.w / 2);
    expect(a[0][1]).toBeLessThan(b[0][1]);
    expect((a[1][0] - item.w / 2) / (b[1][0] - item.w / 2))
      .toBeCloseTo(data.series[0].values[1]! / data.series[1].values[1]!);
  });

  it('rejects incomplete radar data and preserves the last drawable values on unlink', () => {
    const data = makeChart(table, 'radar', category, [sales])!;
    expect(chartWarning(data)).toBeUndefined();
    expect(chartWarning({ ...data, labels: data.labels.slice(0, 2) })).toBeTruthy();
    expect(chartWarning({ ...data, series: [{ ...data.series[0], values: [0, 0, 0] }] })).toBeTruthy();
    expect(chartWarning({ ...chart, kind: 'radar' })).toBeTruthy();
    const b = linked();
    b.update(item.id, { chart: data });
    const set = (n: string) => b.update(table.id, { cells: table.cells!.map((v, i) => i === 4 ? n : v) });
    set('37');
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(37);
    set('-4');
    expect(b.get(item.id)?.chart?.unavailable).toBe(true);
    b.remove([table.id]);
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(37);
    b.undo();
    set('42');
    expect(b.get(item.id)?.chart?.series[0].values[0]).toBe(42);
    b.doc.destroy();
  });

  it.each(['bar', 'line', 'pie', 'radar', 'funnel'] as const)('draws the three month labels on a %s chart', kind => {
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

  it('draws funnel stages to scale in source order, including increases and zero', () => {
    const data = makeChart(table, 'funnel', category, [sales])!;
    data.series[0].values = [50, 100, 0];
    const corners: number[][] = [], labels: string[] = [];
    const ctx = new Proxy({
      measureText: (s: string) => ({ width: s.length * 7 }),
      fillText: (s: string) => labels.push(s),
      arcTo: (...args: number[]) => corners.push(args),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawTableChart(ctx, item, data, { surface: 'white', ink: 'black', muted: 'gray', line: 'silver' });
    expect(labels.map(s => s.replace(/\s/g, ''))).toEqual([
      'Продажи', 'Январь', '50', '100%', 'Февраль', '100', '200%', 'Март', '0', '0%',
    ]);
    expect(corners).toHaveLength(7); // One trapezoid and one triangle tapering to zero.
    expect(corners.every(c => c[4] === 4)).toBe(true);
    expect(corners[1][0] - corners[0][0]).toBeCloseTo((corners[5][0] - corners[4][0]) / 2);

    labels.length = corners.length = 0;
    data.series[0].values = [0, 60, 30];
    drawTableChart(ctx, item, data, { surface: 'white', ink: 'black', muted: 'gray', line: 'silver' });
    expect(labels).toEqual(['Продажи', 'Январь', '0', '—', 'Февраль', '60', '—', 'Март', '30', '—']);
    expect(corners).toHaveLength(8);
    const top = corners[5][0] - corners[4][0], bottom = corners[6][0] - corners[7][0];
    expect(bottom).toBeLessThan(top);
    expect(bottom).toBeGreaterThan(top / 2);
  });

  it.each([['-1'], [''], ['0']])('preserves the last valid funnel when a stage becomes "%s"', value => {
    const data = makeChart(table, 'funnel', category, [sales])!;
    const invalid = { ...table, cells: table.cells!.map((s, i) => i > 2 && i % 3 === 1 ? i === 4 ? value : '0' : s) };
    expect(resolveChart(invalid, data)).toBeUndefined();
    expect(chartWarning(makeChart(invalid, 'funnel', category, [chartColumns(invalid)[1]])!)).toBeTruthy();
    expect(resolveChart(table, data)?.series).toEqual(data.series);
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

describe('charts in the Objects menu', () => {
  for (const [kind] of chartKinds) for (const locale of ['ru', 'en'] as const) {
    it(kind + ' opens with an editable ' + locale + ' data set and a connector', () => {
      const { parts: [source, graph], links: [line], frame } = chartExample(kind, locale);
      if (kind === 'radar') {
        expect(source.cells?.slice(0, 3)).toEqual(locale === 'ru'
          ? ['', 'Ряд 1', 'Ряд 2'] : ['', 'Series 1', 'Series 2']);
        expect(graph.chart?.series).toHaveLength(2);
        expect(graph.chart?.labels).toHaveLength(5);
      } else if (kind === 'funnel') {
        expect(source.cells?.slice(0, 2)).toEqual(locale === 'ru' ? ['Этап', 'Клиенты'] : ['Stage', 'Customers']);
        expect(graph.chart?.series[0].values).toEqual([800, 560, 360, 210, 120]);
      } else expect(source.cells?.[1]).toBe(locale === 'ru' ? 'Заказы' : 'Orders');
      expect(graph.chart).toMatchObject({ kind, source: source.id });
      expect(line).toMatchObject({from: source.id, to: graph.id, fromSide: 'right', toSide: 'left', style: 'elbow'});
      const y = graph.y + graph.h / 2;
      const route = (dy: number) => linkShape(line, id => id === source.id ? { ...source, y: source.y + dy } : graph)?.pts;
      expect(route(0)).toEqual([{ x: source.x + source.w, y }, { x: graph.x, y }]);
      const moved = route(60)!;
      expect(moved.map(p => p.y)).toEqual([y + 60, y + 60, y, y]);
      expect(moved[1].x).toBe(moved[2].x);
      expect(source.x + source.w).toBeLessThan(graph.x);
      expect(graph.x + graph.w).toBe(frame.w);
      const b = new Board();
      try {
        b.add(source);
        b.add(graph);
        b.addLink(line);
        const cells = source.cells!.slice();
        cells[source.cols!.length + 1] = '129';
        b.update(source.id, {cells});
        expect(b.get(graph.id)?.chart?.series[0].values[0]).toBe(129);
      } finally { b.doc.destroy(); }
    });
  }
});

describe('live chart columns', () => {
  const { parts: [source, graph] } = chartExample('radar', 'ru');
  const append = (column: string[]) => ({
    ...source, cols: [...source.cols!, 120],
    cells: column.flatMap((value, r) => [...source.cells!.slice(3 * r, 3 * r + 3), value]),
  });
  const wider = append(['34', '43', '34', '43', '43', '43']);

  it.each(['bar', 'line', 'radar'] as const)('extends all compatible %s series, but respects explicit choices', kind => {
    const [captions, a, b] = chartColumns(source);
    const all = makeChart(source, kind, captions, [a, b])!;
    const onlyB = makeChart(source, kind, captions, [b])!;
    const result = resolveChart(wider, all)!;
    expect(result.series.map(s => s.name)).toEqual(['Ряд 1', 'Ряд 2', '34']);
    expect(result.series[2].values).toEqual([43, 34, 43, 43, 43]);
    expect(resolveChart(wider, onlyB)?.series.map(s => s.name)).toEqual(['Ряд 2']);
    const otherUnits = append(['Доля', '1%', '2%', '3%', '4%', '5%']);
    expect(resolveChart(otherUnits, all)?.series).toEqual(all.series);
    expect(resolveChart(append(['Текст', 'а', 'б', 'в', 'г', 'д']), all)?.series).toEqual(all.series);
  });

  it('follows an older radar with a named corner and waits for the last value of the new series', () => {
    const b = new Board();
    b.add(source);
    b.add({ ...graph, chart: { ...graph.chart!, followColumns: undefined, category: { index: 0, name: 'Параметр' } } });
    const current = () => b.get(graph.id)!.chart!;
    b.update(source.id, append(['34', '43', '34', '43', '43', '']));
    expect(current().unavailable).toBeUndefined();
    expect(current().series).toHaveLength(2);
    b.update(source.id, { cells: wider.cells });
    expect(current().series[2].name).toBe('34');
    b.undo();
    expect(current().series).toHaveLength(2);
    b.redo();
    b.remove([source.id]);
    expect(current().source).toBeUndefined();
    expect(current().series[2].values[0]).toBe(43);
    b.doc.destroy();
  });

  it.each(['pie', 'funnel'] as const)('keeps the %s on its chosen series', kind => {
    const [captions, a] = chartColumns(source);
    const single = makeChart(source, kind, captions, [a])!;
    expect(resolveChart(wider, { ...single, followColumns: true })?.series).toEqual(single.series);
  });

  it.each(chartKinds.map(([kind]) => kind))('adds a new horizontal category to %s', kind => {
    const row = { ...table, rows: [40, 40], cells: ['A', 'B', 'C', '1', '2', '3'] };
    const [headers, a, b, c] = chartColumns(row);
    const data = makeChart(row, kind, headers, [a,b,c])!;
    const next = resolveChart({ ...row, cols: wider.cols, cells: ['A', 'B', 'C', 'D', '1', '2', '3', '4'] }, data)!;
    expect(next.labels).toEqual(['A', 'B', 'C', 'D']);
    expect(next.series[0].values).toEqual([1, 2, 3, 4]);
  });
});
