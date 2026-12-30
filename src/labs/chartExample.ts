import type { Point } from '../canvas/geometry';
import type { Editor } from '../editor/editor';
import { fittedTo, freeArea, stopFlight } from '../editor/camera';
import { currentLocale } from '../i18n/english';
import { newTable, tableLook } from '../model/table';
import { DEFAULTS, uid, type Item, type Link } from '../model/types';
import { labOn } from './labs';
import { chartColumns, makeChart, type ChartKind } from './tableChart';

function sampleRows(kind: ChartKind, english: boolean) {
  if (kind === 'funnel') {
    const stages = english ? ['Stage', 'Visitors', 'Leads', 'Meetings', 'Offers', 'Deals']
      : ['Этап', 'Посетители', 'Заявки', 'Встречи', 'Предложения', 'Сделки'];
    const values = [english ? 'Customers' : 'Клиенты', '800', '560', '360', '210', '120'];
    return stages.map((label, i) => [label, values[i]]);
  }
  if (kind === 'radar') {
    const values = [[85, 40], [75, 55], [40, 90], [50, 80], [95, 45]];
    return [
      english ? ['', 'Series 1', 'Series 2'] : ['', 'Ряд 1', 'Ряд 2'],
      ...values.map(([a, b], i) => [(english ? 'Parameter ' : 'Параметр ') + (i + 1), String(a), String(b)]),
    ];
  }
  const labels = kind === 'pie'
    ? english ? ['Category', 'Books', 'Games', 'Music', 'Art', 'Sports'] : ['Категория', 'Книги', 'Игры', 'Музыка', 'Искусство', 'Спорт']
    : english ? ['Month', 'January', 'February', 'March', 'April', 'May', 'June']
      : ['Месяц', 'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь'];
  const values = [english ? 'Orders' : 'Заказы', '48', '76', '53', '94', '68', '115'];
  return labels.map((label, i) => [label, values[i]]);
}

/** The preview and drop share the same relative positions. The frame only bounds the preview. */
export function chartExample(kind: ChartKind, locale = currentLocale()) {
  const rows = sampleRows(kind, locale === 'en'), width = rows[0].length;
  const size = DEFAULTS.chart;
  const table: Item = {
    ...DEFAULTS.table, ...newTable(width, rows.length), ...tableLook(width), cells: rows.flat(),
    id: 'sample-table', type: 'table', x: 0, y: 0, z: 1,
  };
  const [category, ...series] = chartColumns(table);
  const chart: Item = {
    ...size, type: 'chart', id: 'sample-chart', x: table.w + 80, y: 0, z: 2,
    chart: makeChart(table, kind, category, series)!,
  };
  table.y = (chart.h - table.h) / 2;
  const frame: Item = { type: 'frame', id: 'preview', x: 0, y: 0, w: chart.x + chart.w, h: chart.h, z: 0 };
  const line: Link = { id: 'sample-link', from: table.id, to: chart.id, fromSide: 'right', toSide: 'left', style: 'elbow' };
  return { frame, parts: [table, chart], links: [line] };
}

export function placeChartExample(ed: Editor, kind: ChartKind, at?: Point) {
  const canvas = ed.canvas;
  if (!canvas || ed.looking || !labOn('tableChart')) return;
  const { frame, parts: [sample, graph], links: [line] } = chartExample(kind);
  const centre = ed.toWorld(at?.x ?? canvas.clientWidth / 2, at?.y ?? canvas.clientHeight / 2);
  const x = Math.round(centre.x - frame.w / 2), y = Math.round(centre.y - frame.h / 2);
  const table = ed.newItem('table', x, y + sample.y, {
    w: sample.w, h: sample.h, cols: sample.cols, rows: sample.rows, cells: sample.cells, ...tableLook(sample.cols?.length),
  });
  const chart = ed.newItem('chart', x + graph.x, y, { chart: { ...graph.chart!, source: table.id }, z: table.z + 1 });
  const ids = [table.id, chart.id];
  ed.board.beginGesture();
  try {
    ed.board.transact(() => {
      ed.board.add(table);
      ed.board.add(chart);
      ed.board.addLink({ ...line, id: uid(), from: table.id, to: chart.id });
    });
    ed.settle(ids);
  } finally {
    ed.board.endGesture();
  }
  ed.setTool('select');
  ed.setSelection(ids);
  // Fit this single example as a pair even when either item alone would fit.
  if (ed.zoomLocked || !labOn('fitNewItem')) return;
  const free = freeArea(canvas.clientWidth, canvas.clientHeight, canvas.getBoundingClientRect(), '.bar:not(.panel)');
  if (frame.w * ed.cam.z <= free.w && frame.h * ed.cam.z <= free.h) return;
  stopFlight();
  ed.cam = fittedTo({ x, y, w: frame.w, h: frame.h }, free, Math.min(ed.minZoom(), ed.cam.z), 0.05, ed.cam.z);
  ed.camChanged();
}
