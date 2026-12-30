import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { readTheme } from '../canvas/renderer';
import { freeArea } from '../editor/camera';
import type { Editor } from '../editor/editor';
import { interfaceText as tr } from '../i18n/english';
import type { Item } from '../model/types';
import { Modal } from '../ui/Dialogs';
import { seriesColors, chartSize, chartWarning, drawTableChart } from './drawTableChart';
import { isLocked } from './labs';
import { chartColumns, chartKinds, chartSelection, HEADER_LABELS, initialColumns, makeChart, singleSeries, type ChartKind, type TableChart } from './tableChart';
import './tableChart.css';

function Preview({ chart }: { chart: TableChart }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, chartSize.w, chartSize.h);
    drawTableChart(ctx, { x: 0, y: 0, ...chartSize }, chart, readTheme());
  }, [chart]);
  return <canvas ref={ref} width={chartSize.w * 2} height={chartSize.h * 2} aria-label={tr('Предпросмотр графика')} />;
}

function placeChart(ed: Editor, table: Item, chart: TableChart) {
  const c = ed.canvas;
  if (!c) return;
  const view = freeArea(c.clientWidth, c.clientHeight, c.getBoundingClientRect(), '.bar:not(.panel)');
  const { w, h } = chartSize, gap = 32;
  const candidates = [
    { x: table.x + table.w + gap, y: table.y },
    { x: table.x - w - gap, y: table.y },
    { x: table.x, y: table.y + table.h + gap },
    { x: table.x, y: table.y - h - gap },
  ];
  const others = ed.shown().filter(i => i.type === 'chart');
  const room = (p: {x: number; y: number}) => !others.some(i =>
    p.x < i.x + i.w && p.x + w > i.x && p.y < i.y + i.h && p.y + h > i.y);
  const shift = (at: number, size: number, start: number, space: number) => size > space
    ? start + (space - size) / 2 - at : Math.min(start + space - size, Math.max(start, at)) - at;
  const spots = candidates.map(p => {
    const screen = ed.toScreen(p);
    const dx = shift(screen.x, w * ed.cam.z, view.x + 16, view.w - 32);
    const dy = shift(screen.y, h * ed.cam.z, view.y + 16, view.h - 32);
    return { ...p, dx, dy, cost: Math.hypot(dx, dy) };
  }).sort((a, b) => a.cost - b.cost);
  const spot = spots.find(room) ?? spots[0];
  const item = ed.newItem('chart', spot.x, spot.y, { chart });
  ed.board.beginGesture();
  ed.addItem(item);
  ed.board.endGesture();
  ed.setTool('select');
  ed.setSelection([item.id]);
  if (spot.dx || spot.dy) {
    ed.cam = { ...ed.cam, x: ed.cam.x + spot.dx, y: ed.cam.y + spot.dy };
    ed.camChanged();
  }
}

export function TableChartDialog({ editor, id, close }: { editor: Editor; id: string; close: () => void }) {
  const board = editor.board;
  useSyncExternalStore(board.subscribe, board.getVersion);
  const item = board.get(id);
  const previous = item?.chart;
  const table = previous?.source ? board.get(previous.source) : item;
  const columns = table ? chartColumns(table) : [];
  const initial = previous && table ? chartSelection(table, previous, columns) : initialColumns(columns);
  const [kind, setKind] = useState<ChartKind>(previous?.kind ?? 'bar');
  const chartColors = seriesColors(kind);
  const [key, setKey] = useState(initial?.category?.index);
  const [selected, setSelected] = useState(() => initial?.series.map(c => c.index) ?? []);
  const category = columns.find(c => c.index === key);
  const measures = columns.filter(c => c.measure && c !== category);
  const chosen = measures.filter(c => selected.includes(c.index));
  const headers = category?.index === HEADER_LABELS;
  const single = singleSeries(kind) && !headers;
  const plotted = single ? chosen.slice(0, 1) : chosen;
  const chart = table && category ? makeChart(table, kind, category, plotted) : undefined;
  const blocked = previous && (isLocked(item) || isLocked(item?.host ? board.get(item.host) : undefined));
  const warning = !category || !measures.length ? tr('Проверьте выбранные столбцы таблицы.')
    : !plotted.length ? tr('Выберите столбец со значениями.')
    : chart ? chartWarning(chart) : tr('Выберите столбцы с одинаковыми единицами измерения.');
  const submit = () => {
    if (blocked || !table || !chart || warning) return;
    if (previous) board.update(id, { chart });
    else placeChart(editor, table, chart);
    close();
  };
  return <Modal title={tr(previous ? 'Изменить график' : 'Конвертация в график')} onClose={close} className="table-chart" iconClose fadeOnClose>
    <div className="labs-seg" role="group" aria-label={tr('Вид диаграммы')}>
      {chartKinds.map(([value, label]) => <button key={value} value={value} className={kind === value ? 'on' : ''} aria-pressed={kind === value}
        onClick={() => setKind(value)}>{tr(label)}</button>)}
    </div>
    <div className="chart-body">
      <div className="chart-preview">
        {warning ? <span role="status">{warning}</span> : chart && <Preview chart={chart} />}
      </div>
      <div className="chart-options">
        <label>{tr('Подписи')}
          <span className="select-field"><select value={category?.index ?? ''} onChange={e => {
            const index = Number(e.target.value);
            setKey(index);
            const keep = selected.filter(i => i !== index).slice(0, chartColors.length);
            const next = columns.find(c => c.measure && c.index !== index);
            setSelected(keep.length || !next ? keep : [next.index]);
          }}>
            {!category && <option disabled value="">—</option>}
            {columns.map(c => <option translate="no" key={c.index} value={c.index}>
              {c.name || tr(c.index === HEADER_LABELS ? 'Заголовки столбцов' : 'Первый столбец')}
            </option>)}
          </select></span>
        </label>
        <fieldset>
          <legend>{tr('Значения')}</legend>
          <div className="chart-columns">
            {measures.map(c => {
              const index = plotted.indexOf(c);
              return <label key={c.index}>
                <input type={single ? 'radio' : 'checkbox'} name="chart-series" checked={index >= 0}
                  disabled={!headers && !single && index < 0 && plotted.length >= chartColors.length}
                  onChange={() => setSelected(single ? [c.index] : index < 0
                    ? [...selected, c.index] : selected.filter(i => i !== c.index))} />
                <span translate="no">{c.name}</span>
                {index >= 0 && !headers && !single && <i style={{ background: chartColors[index] }} />}
              </label>;
            })}
          </div>
        </fieldset>
      </div>
    </div>
    <div className="modal-foot">
      <small>{tr('График обновляется вместе с таблицей.')}</small>
      <button className="btn" onClick={close}>{tr('Отмена')}</button>
      <button className="btn primary" disabled={!chart || !!warning || !!blocked} onClick={submit}>
        {tr(previous ? 'Применить' : 'Создать график')}
      </button>
    </div>
  </Modal>;
}
