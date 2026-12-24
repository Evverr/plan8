import { DEFAULTS, uid, type Item, type Link } from '../model/types';
import { newTable, tableLook } from '../model/table';
import { currentLocale } from '../i18n/english';
import { chartColumns, makeChart, resolveChart, type ChartKind } from './tableChart';

type Series = { kind: ChartKind; values: number[]; name: string };
type Data = { title: string; x?: string; y?: string; labels: string[]; series: Series[] };
const label = (s: unknown): s is string => typeof s === 'string' && s.length <= 500;
const validNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && !/[eE]/.test(String(v));

function supported(raw: unknown): raw is Data {
  const d = raw as Data;
  if (!d || !label(d.title) || (d.x !== undefined && !label(d.x)) || (d.y !== undefined && !label(d.y)) ||
      !Array.isArray(d.labels) || !d.labels.length || d.labels.length > 200 ||
      !d.labels.every(s => label(s) && !!s.trim()) ||
      !Array.isArray(d.series) || !d.series.length || d.series.length > 8) return false;
  const first = d.series[0]?.kind;
  const allowed = first === 'bar' || first === 'line' ? ['bar','line'] :
    first === 'radar' ? ['radar'] : first === 'pie' && d.series.length === 1 ? ['pie'] : [];
  return d.series.every(s => s && label(s.name) && allowed.includes(s.kind) &&
    Array.isArray(s.values) && s.values.length === d.labels.length && s.values.every(validNumber));
}

// Build the same linked table/chart objects as the board's chart tool. A mixed
// XY plot gets one chart per kind, each bound to its own source columns.
export function mermaidChartDraft(source: Item, raw: unknown): {items: Item[]; links: Link[]} | undefined {
  if (source.rot || !supported(raw)) return;
  const {title,labels,series} = raw;
  const en = currentLocale() === 'en';
  const category = raw.x || (series[0].kind === 'radar' ? (en ? 'Metric' : 'Критерий') : (en ? 'Category' : 'Категория'));
  const header = [category, ...series.map((s,i) =>
    s.name || raw.y || (series.length === 1 ? title || (en ? 'Value' : 'Значение') : (en ? 'Series ' : 'Ряд ') + (i+1)))];
  // Header names are used for following columns after a move. Disambiguate duplicates.
  const used = new Set<string>();
  for (const [i,value] of header.entries()) {
    let name = value.trim(), n = 2;
    if (!name) return;
    while (used.has(name)) name = value.trim() + ' (' + n++ + ')';
    used.add(name);
    header[i] = name;
  }
  const rows = [header,...labels.map((name,i) => [name,...series.map(s => String(s.values[i]))])];
  const cols = header.map((_,c) => Math.min(320,Math.max(c ? 88 : 112,...rows.map(row => 32 + row[c].length * 9))));
  const heights = rows.map(row => Math.max(36, ...row.map((s,c) => 16 + 20 * Math.ceil(s.length * 9 / (cols[c]-30)))));
  const common = {ly:source.ly,gp:source.gp};
  const table: Item = {
    ...DEFAULTS.table, ...newTable(cols.length,rows.length), ...tableLook(cols.length), ...common,
    type:'table', id:uid(), cells:rows.flat(), cols, rows:heights, z:source.z, x:0,y:0,
    w:cols.reduce((a,b) => a+b), h:heights.reduce((a,b) => a+b),
  };
  const columns = chartColumns(table);
  const key = columns.find(c => c.index === 0);
  if (!key) return;
  const kinds = [...new Set(series.map(s => s.kind))];
  // drawTableChart reserves about 100px for axes and needs 60px per
  // category to show every caption. Keep a full year legible on one plot.
  const xy = kinds.includes('line') || kinds.includes('bar');
  const graphW = xy ? Math.max(DEFAULTS.chart.w, Math.min(880,112 + labels.length * 60)) : DEFAULTS.chart.w;
  const graphH = DEFAULTS.chart.h;
  const totalH = kinds.length * graphH + (kinds.length - 1)*24;
  const cx = source.x + source.w/2, cy = source.y + source.h/2;
  table.x = cx - (table.w + 64 + graphW)/2;
  table.y = cy - table.h/2;
  const items: Item[] = [table], links: Link[] = [];
  for (const [i,kind] of kinds.entries()) {
    const selected = columns.filter(c => c.index > 0 && series[c.index-1].kind === kind);
    if (selected.length !== series.filter(s => s.kind === kind).length || selected.some(c => !c.measure)) return;
    const chart = makeChart(table,kind,key,selected,kinds.length === 1);
    if (!chart || !resolveChart(table,chart)) return;
    const graph: Item = { ...common, type:'chart', id:uid(), chart, w:graphW, h:graphH,
      x:table.x+table.w+64, y:cy-totalH/2+i*(graphH+24), z:source.z+.25+i*.2 };
    items.push(graph);
    links.push({id:uid(),from:table.id,to:graph.id,fromSide:'right',toSide:'left',style:'elbow',
      ...(kinds.length > 1 && {fromAt:i ? .75 : .25})});
  }
  if (title && (series[0].kind === 'radar' || (series.length > 1 ? header[0] : header[1]) !== title)) {
    items.push({...common,type:'text',id:uid(),text:title,x:table.x,y:cy-Math.max(totalH,table.h)/2-50,
      z:source.z+.75,w:table.w+64+graphW,h:36,fs:23,fw:700,ta:'left',autoWidth:true});
  }
  return {items,links};
}
