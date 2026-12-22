import type { Rect } from '../canvas/geometry';
import type { Theme } from '../canvas/renderer';
import { fitTextEnd, font } from '../canvas/text';
import { currentLocale, interfaceText as tr } from '../i18n/english';
import { DEFAULTS, STRONG_COLORS as colors } from '../model/types';
import { pieAllowed, type TableChart } from './tableChart';

export const chartColors = ['blue', 'purple', 'orange', 'teal', 'pink', 'green', 'yellow', 'red'].map(key => colors[key]);
export const chartSize = DEFAULTS.chart;

export function pieParts(chart: TableChart) {
  const parts = chart.series[0].values.flatMap((value, i) => value && value > 0 ? [{ label: chart.labels[i], value }] : []);
  // Sum proportions rather than overflowing on very large values.
  const largest = parts.reduce((max, p) => Math.max(max, p.value), 0);
  const sum = parts.reduce((n, p) => n + p.value / largest, 0);
  const slices = parts.map(p => ({ label: p.label, fraction: p.value / largest / sum }));
  if (parts.length > chartColors.length) {
    slices.sort((a, b) => b.fraction - a.fraction);
    const rest = slices.splice(chartColors.length - 1);
    slices.push({ label: tr('Остальные'), fraction: rest.reduce((n, p) => n + p.fraction, 0) });
  }
  return slices;
}

export function chartWarning(chart: TableChart) {
  if (chart.unavailable || !chart.series.length) return tr('Проверьте выбранные столбцы таблицы.');
  if (chart.kind === 'pie' && !pieAllowed(chart.series[0].values))
    return tr('Для круговой диаграммы выберите столбец без отрицательных чисел и хотя бы с одним значением больше нуля.');
}

type Palette = Pick<Theme, 'surface' | 'ink' | 'muted' | 'line'>;

/** The dialog, canvas and exported board share the same layout. */
export function drawTableChart(ctx: CanvasRenderingContext2D, box: Rect, chart: TableChart, theme: Palette) {
  if (!(box.w > 0 && box.h > 0)) return;
  const k = Math.min(box.w / chartSize.w, box.h / chartSize.h);
  const w = box.w / k, h = box.h / k, pad = 24;
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 16);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();
  ctx.textBaseline = 'middle';
  const text = (s: string, x: number, y: number, width: number, size = 13, ink = theme.muted, align: CanvasTextAlign = 'left', weight = 500) => {
    ctx.fillStyle = ink;
    ctx.textAlign = align;
    ctx.font = font(size, weight);
    const measure = (t: string) => ctx.measureText(t).width;
    const label = measure(s) <= width ? s : fitTextEnd(s, width - measure('…'), measure) + '…';
    ctx.fillText(label, x, y);
  };
  const dot = (x: number, y: number, color: string, r = 5) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  };
  const warning = chartWarning(chart);
  if (warning) {
    text(tr('Проверьте выбранные столбцы таблицы.'), w / 2, h / 2, w - 2 * pad, 16, theme.muted, 'center');
  } else {
    const { series, labels } = chart;
    const one = series.length === 1;
    const locale = currentLocale();
    text((one ? series[0].name : chart.category.name) || tr('Значения'), pad, 32, w - pad * 2, 19, theme.ink, 'left', 600);
    if (chart.kind === 'pie') {
      const parts = pieParts(chart);
      const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
      const cx = w * 0.27, cy = h / 2 + 16, r = Math.min(cx - pad, (h - 84) / 2);
      const gap = Math.min(36, (h - 78) / parts.length);
      let angle = -Math.PI / 2;
      parts.forEach((p, i) => {
        const next = angle + p.fraction * Math.PI * 2;
        ctx.fillStyle = chartColors[i];
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, angle, next);
        ctx.closePath();
        ctx.fill();
        if (parts.length > 1) {
          ctx.strokeStyle = theme.surface;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        angle = next;
        const x = w * 0.57, y = cy + (i - (parts.length - 1) / 2) * gap;
        dot(x, y, chartColors[i]);
        text(p.label, x + 14, y, w - x - 116, 14, theme.ink);
        text(pct.format(p.fraction), w - pad, y, 74, 14, theme.ink, 'right', 600);
      });
    } else {
      const perRow = Math.min(3, series.length);
      const col = (w - pad * 2) / perRow;
      if (!one) series.forEach((s, i) => {
        const x = pad + i % perRow * col, y = 63 + Math.floor(i / perRow) * 21;
        dot(x + 5, y, chartColors[i]);
        text(s.name, x + 16, y, col - 28, 13, theme.ink);
      });
      const top = one ? 70 : 72 + Math.ceil(series.length / perRow) * 21, bottom = h - 48;
      let min = 0, max = 0;
      for (const s of series) for (const v of s.values) if (v !== null) {
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      const raw = max === min ? 0.25 : Math.max(Number.MIN_VALUE, max / 4 - min / 4);
      const order = 10 ** Math.floor(Math.log10(raw)) || Number.MIN_VALUE;
      const step = ([1, 2, 2.5, 5, 10].find(n => n * order >= raw) ?? 10) * order;
      const low = Math.floor(min / step), high = Math.ceil(max / step) || (min === 0 ? 4 : 0);
      const y = (value: number) => bottom - (bottom - top) * (value / step - low) / (high - low);
      const format = new Intl.NumberFormat(locale, { maximumSignificantDigits: 5,
        notation: order < 0.001 || order >= 1e15 ? 'scientific' : order >= 1000 ? 'compact' : 'standard' });
      const ticks = Array.from({ length: high - low + 1 }, (_, i) => format.format((low + i) * step) + series[0].unit);
      ctx.font = font(12);
      const left = pad + Math.max(...ticks.map(s => ctx.measureText(s).width)) + 14, right = w - pad;
      ticks.forEach((label, i) => {
        const py = bottom - (bottom - top) * i / (high - low);
        text(label, left - 14, py, left - 14, 12, theme.muted, 'right');
        ctx.fillStyle = theme.line;
        ctx.fillRect(left, py, right - left, low + i === 0 ? 1.6 : 1);
      });
      const slot = (right - left) / labels.length;
      const stride = Math.max(1, Math.ceil(60 / slot));
      const x = (i: number) => left + (i + 0.5) * slot;
      for (let i = 0; i < labels.length; i += stride) {
        const width = Math.min(slot * stride - 6, 136);
        text(labels[i], Math.max(left + width / 2, Math.min(x(i), right - width / 2)), bottom + 23, width, 12, theme.muted, 'center');
      }
      series.forEach((s, j) => {
        const color = chartColors[j];
        if (chart.kind === 'line') {
          ctx.strokeStyle = color;
          ctx.lineJoin = 'round';
          ctx.lineWidth = 3;
          ctx.beginPath();
          s.values.forEach((v, i) => {
            if (v == null) return;
            if (s.values[i - 1] == null) ctx.moveTo(x(i), y(v));
            else ctx.lineTo(x(i), y(v));
          });
          ctx.stroke();
          s.values.forEach((v, i) => {
            if (v != null && (slot >= 12 || (s.values[i - 1] == null && s.values[i + 1] == null))) dot(x(i), y(v), color, 4);
          });
        } else {
          const width = Math.min(62, slot * 0.72 / series.length);
          ctx.fillStyle = color;
          s.values.forEach((v, i) => {
            if (!v) return;
            const up = v > 0, radius = Math.min(5, width / 3);
            ctx.beginPath();
            ctx.roundRect(x(i) + (j - series.length / 2) * width, Math.min(y(0), y(v)), width * 0.93,
              Math.abs(y(v) - y(0)), up ? [radius, radius, 0, 0] : [0, 0, radius, radius]);
            ctx.fill();
          });
        }
      });
    }
  }
  ctx.restore();
}
