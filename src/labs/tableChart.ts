import { cellText, colsOf, rowsOf } from '../model/table';
import type { Item } from '../model/types';

export type ChartKind = 'bar' | 'line' | 'pie';
export const HEADER_LABELS = -1;
interface ColumnRef { index: number; name: string }
interface Series extends ColumnRef { values: (number | null)[]; unit: string }
export interface TableChart {
  kind: ChartKind;
  source?: string;
  unavailable?: boolean;
  width: number;
  category: ColumnRef;
  headers?: ColumnRef[];
  labels: string[];
  series: Series[];
}
export interface ChartColumn extends ColumnRef {
  labels: string[];
  measure?: Series;
}

/** A blank is a gap. Never read the numeric prefix of a date, code or other text. */
export function chartNumber(raw: string) {
  const s = raw.trim().replace(/\u2212/g, '-').replace(/[\u00a0\u202f]/g, ' ');
  const m = /^([+$€₽£¥-]?)\s*([+-]?)(\d{1,3}(?: \d{3})+|\d{1,3}(?:,\d{3})+(?=\.)|\d{1,3}(?:\.\d{3})+(?=,)|\d+)([.,]\d+)?\s*([%$€₽£¥]?)$/.exec(s);
  if (!m) return;
  const sign = /^[+-]$/.test(m[1]) ? m[1] : '';
  const prefix = sign ? '' : m[1];
  if ((sign && m[2]) || (prefix && m[5])) return;
  const value = Number((sign || m[2]) + m[3].replace(/[., ]/g, '') + (m[4] ?? '').replace(',', '.'));
  if (Number.isFinite(value)) return { value, unit: prefix || m[5] };
}

function measure(ref: ColumnRef, cells: string[]): Series | undefined {
  const values: Series['values'] = [];
  let unit: string | undefined;
  for (const cell of cells) {
    if (!cell) { values.push(null); continue; }
    const parsed = chartNumber(cell);
    if (!parsed || (unit !== undefined && parsed.unit !== unit)) return;
    unit = parsed.unit;
    values.push(parsed.value);
  }
  if (unit !== undefined) return { ...ref, values, unit };
}

// Cells are replaced as a single Yjs field. Reuse the parsed numbers while the board moves.
const cache = new WeakMap<string[], { w: number; h: number; columns: ChartColumn[] }>();
export function chartColumns(it: Item): ChartColumn[] {
  if (it.type !== 'table' || it.calendar || it.inDoc || !it.cells?.length) return [];
  const w = colsOf(it).length, h = rowsOf(it).length;
  if (w < 2 || h < 2) return [];
  const cached = cache.get(it.cells);
  if (cached?.w === w && cached.h === h) return cached.columns;
  const columns: ChartColumn[] = [];
  for (let index = 0; index < w; index++) {
    const name = cellText(it, index).trim();
    if (!name) continue;
    const labels = Array.from({length: h - 1}, (_, r) => cellText(it, (r + 1) * w + index).trim());
    if (!labels.some(Boolean)) continue;
    const ref = { index, name };
    columns.push({ ...ref, labels, measure: measure(ref, labels) });
  }
  // One row of numbers under e.g. January, February, March. The first
  // number is a value too, not a label for the rest of the row.
  if (columns.length >= 2 && columns.every(c => c.measure)) {
    const populated = new Set<number>();
    for (const c of columns) c.labels.forEach((label, i) => { if (label) populated.add(i); });
    if (populated.size === 1) columns.unshift({ index: HEADER_LABELS, name: '', labels: [] });
  }
  cache.set(it.cells, { w, h, columns });
  return columns;
}

export function initialColumns(columns: ChartColumn[]) {
  const values = columns.filter(c => c.measure);
  const category = columns.find(c => !c.measure) ?? columns[0];
  if (!category) return;
  const series = values.filter(c => c !== category);
  if (!series.length) return;
  return { category, series: series.filter(c => c.measure!.unit === series[0].measure!.unit)
    .slice(0, category.index === HEADER_LABELS ? series.length : 8) };
}

export function makeChart(table: Item, kind: ChartKind, category: ChartColumn, selected: ChartColumn[]): TableChart | undefined {
  const series = selected.flatMap(c => c.measure && c !== category ? [c.measure] : []);
  if (!series.length || series.some(s => s.unit !== series[0].unit)) return;
  if (category.index === HEADER_LABELS) {
    const headers = series.map(({ index, name }) => ({ index, name }));
    return {
      source: table.id, kind, width: colsOf(table).length, headers,
      category: { index: HEADER_LABELS, name: '' }, labels: headers.map(h => h.name),
      series: [{ index: HEADER_LABELS, name: '', unit: series[0].unit,
        values: series.map(s => s.values.find(v => v !== null) ?? null) }],
    };
  }
  const rows = category.labels.flatMap((label, r) => label || series.some(s => s.values[r] != null) ? [r] : []);
  if (!rows.length) return;
  return {
    source: table.id, kind, width: colsOf(table).length,
    category: { index: category.index, name: category.name },
    labels: rows.map(r => category.labels[r] || String(r + 1)),
    series: series.map(s => ({ ...s, values: rows.map(r => s.values[r]) })),
  };
}

export const pieAllowed = (values: Series['values']) =>
  values.every(v => v === null || v >= 0) && values.some(v => v !== null && v > 0);

/** Follow a moved column by name. On a header rename keep its position, but never
 * silently substitute a neighbouring column when one is removed. */
export function chartSelection(table: Item, chart: TableChart, columns: ChartColumn[]) {
  const find = (ref: ColumnRef) => {
    const named = columns.filter(c => c.name === ref.name);
    return named.find(c => c.index === ref.index) ?? (named.length === 1 ? named[0]
      : chart.width === colsOf(table).length ? columns.find(c => c.index === ref.index) : undefined);
  };
  const category = find(chart.category);
  const series = (chart.headers ?? chart.series).map(find).filter((c): c is ChartColumn => !!c?.measure && c !== category);
  return { category, series };
}

export function resolveChart(table: Item, chart: TableChart): TableChart | undefined {
  const { category, series } = chartSelection(table, chart, chartColumns(table));
  if (!category || series.length !== (chart.headers ?? chart.series).length || new Set(series).size !== series.length) return;
  const next = makeChart(table, chart.kind, category, series);
  // A temporary negative or all-zero series cannot replace the last drawable pie.
  if (next?.kind === 'pie' && !pieAllowed(next.series[0].values)) return;
  return next;
}
