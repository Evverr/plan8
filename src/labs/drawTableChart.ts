import type { Rect } from '../canvas/geometry';
import { traceRoundedPolygon } from '../canvas/roundedPolygon';
import type { Theme } from '../canvas/renderer';
import { fitTextEnd, font } from '../canvas/text';
import { currentLocale, interfaceText as tr } from '../i18n/english';
import { DEFAULTS, STRONG_SWATCHES, STRONG_COLORS as colors } from '../model/types';
import { funnelWarning, pieAllowed, radarWarning, singleSeries, type ChartKind, type TableChart } from './tableChart';

export const chartColors = ['blue', 'purple', 'orange', 'teal', 'pink', 'green', 'yellow', 'red'].map(key => colors[key]);
const radarColors = STRONG_SWATCHES.filter(([key]) => key !== 'graphite' && key !== 'gray').map(([, color]) => color).reverse();
export const seriesColors = (kind: ChartKind) => kind === 'radar' ? radarColors : chartColors;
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
  if (chart.kind === 'radar' || chart.kind === 'funnel') {
    const message = chart.kind === 'radar' ? radarWarning(chart) : funnelWarning(chart);
    if (message) return tr(message);
  }
}

type Palette = Pick<Theme, 'surface' | 'ink' | 'muted' | 'line'>;
type Label = (s: string, x: number, y: number, width: number, size?: number, ink?: string, align?: CanvasTextAlign) => void;

function drawRadar(ctx: CanvasRenderingContext2D, w: number, h: number, { labels, series }: TableChart, theme: Palette, text: Label) {
  const pad = 24, gap = 20, perRow = 4;
  const legendTop = h - 28 - (Math.ceil(series.length / perRow) - 1) * 22;
  ctx.font = font(13, 500);
  for (let first = 0; first < series.length; first += perRow) {
    const row = series.slice(first, first + perRow);
    const maxWidth = (w - 2 * pad - gap * (row.length - 1)) / row.length;
    const widths = row.map(s => Math.min(maxWidth, 18 + ctx.measureText(s.name || tr('Значения')).width));
    let x = pad;
    const y = legendTop + first / perRow * 22;
    row.forEach((s, j) => {
      ctx.beginPath();
      ctx.roundRect(x, y - 6, 12, 12, 3);
      ctx.fillStyle = radarColors[first + j];
      ctx.fill();
      text(s.name || tr('Значения'), x + 18, y, widths[j] - 18);
      x += widths[j] + gap;
    });
  }

  // For an odd number of spokes the two lowest labels sit above the bottom of the circle.
  const n = labels.length, bottom = n % 2 ? Math.cos(Math.PI / n) : 1;
  const labelRadius = Math.min(w * .29, (legendTop - 42 - pad) / (1 + bottom));
  const cx = w / 2, cy = (pad + legendTop - 42 + labelRadius * (1 - bottom)) / 2;
  const radius = labelRadius - 19;
  const axes = labels.map((_, i) => {
    const a = i * 2 * Math.PI / n;
    return { x: Math.sin(a), y: -Math.cos(a) };
  });
  ctx.save();
  ctx.strokeStyle = theme.line;
  ctx.globalAlpha *= .325;
  ctx.beginPath();
  for (const { x, y } of axes) {
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + x * radius, cy + y * radius);
  }
  ctx.stroke();
  ctx.restore();

  // Use one scale for all series. Divide before multiplying to handle very large values.
  let peak = 0;
  for (const s of series) for (const v of s.values) peak = Math.max(peak, v!);
  series.forEach((s, j) => {
    ctx.save();
    ctx.beginPath();
    axes.forEach(({ x, y }, i) => {
      const r = s.values[i]! / peak * radius * .92;
      if (i === 0) ctx.moveTo(cx + x * r, cy + y * r);
      else ctx.lineTo(cx + x * r, cy + y * r);
    });
    ctx.closePath();
    ctx.fillStyle = radarColors[j];
    ctx.globalAlpha *= .3;
    ctx.fill();
    // Isolated non-zero measurements have no polygon area.
    if (!s.values.some((v, i) => v && s.values[(i + 1) % n])) {
      ctx.strokeStyle = radarColors[j];
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  });

  // On dense tables thin out only the captions, never the measurements.
  const count = Math.min(n, Math.floor(2 * Math.PI * labelRadius / 44));
  for (let j = 0; j < count; j++) {
    const i = Math.round(j * n / count), { x, y } = axes[i];
    const dx = x * labelRadius, space = cx - Math.abs(dx) - pad;
    const center = Math.abs(x) < .01 || (n <= 7 && Math.abs(x) < .7);
    const centeredWidth = Math.abs(x) < .01 ? (n > 7 ? labelRadius * .6 : labelRadius) : 2 * Math.abs(dx) - 10;
    const width = center ? Math.min(space * 2, centeredWidth) : space;
    text(labels[i], cx + dx, cy + y * labelRadius, width, 13, theme.muted, center ? 'center' : x < 0 ? 'right' : 'left');
  }
}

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
  } else if (chart.kind === 'radar') {
    drawRadar(ctx, w, h, chart, theme, text);
  } else {
    const { series, labels } = chart;
    const one = singleSeries(chart.kind) || series.length === 1;
    const locale = currentLocale();
    text((one ? series[0].name : chart.category.name) || tr('Значения'), pad, 32, w - pad * 2, 19, theme.ink, 'left', 600);
    if (chart.kind === 'funnel') {
      const { values, unit } = series[0];
      const max = values.reduce<number>((n, v) => Math.max(n, v ?? 0), 0);
      const cx = w * 0.27, labelX = w * 0.54, right = w - pad;
      const first = values[0], percentWidth = 64, valueX = right - percentWidth - 12;
      const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
      const step = (h - 64 - pad) / values.length, gap = Math.min(4, step * 0.15);
      const stride = Math.max(1, Math.ceil(18 / step));
      const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 6,
        notation: max >= 1e9 || max < 0.001 ? 'scientific' : 'standard' });
      // The top edge measures this stage. Taper towards the next one without reordering rows.
      const halfWidth = (v: number) => (cx - pad * 1.25) * (v / max);
      values.forEach((value, i) => {
        if (value == null) return;
        const top = 64 + i * step, bottom = top + step - gap;
        const a = halfWidth(value), next = values[i + 1];
        // Give the final stage a slight taper while keeping its top edge to scale.
        const b = next == null ? a - Math.min(a * 0.3, (bottom - top) * 0.15) : halfWidth(next);
        const color = chartColors[i % chartColors.length];
        if (value > 0) {
          ctx.fillStyle = color;
          ctx.beginPath();
          const corners = [{ x: cx - a, y: top }, { x: cx + a, y: top }, { x: cx + b, y: bottom }];
          if (b > 0) corners.push({ x: cx - b, y: bottom });
          traceRoundedPolygon(ctx, corners, 4);
          ctx.fill();
        }
        if (i % stride) return;
        const y = (top + bottom) / 2;
        const caption = number.format(value) + unit;
        const share = first ? value / first : NaN;
        ctx.font = font(14, 600);
        const valueWidth = Math.min(104, Math.ceil(ctx.measureText(caption).width));
        dot(labelX, y, color);
        text(labels[i], labelX + 14, y, valueX - labelX - 26 - valueWidth, 14, theme.ink);
        text(caption, valueX, y, valueWidth, 14, theme.ink, 'right', 600);
        text(Number.isFinite(share) ? percent.format(share) : '—', right, y, percentWidth, 14, theme.muted, 'right');
      });
    } else if (chart.kind === 'pie') {
      const parts = pieParts(chart);
      const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
      const cx = w * 0.27, cy = h / 2 + 16;
      // Keep the centre aligned with the legend. Allow extra space at the sides and below the title.
      const insetScale = 1.25;
      const r = Math.min(cx - pad * insetScale, h - cy - 26 * insetScale);
      const gap = Math.min(36, (h - 78) / parts.length);
      const percentX = w - pad * 1.5, percentWidth = 74;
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
        const labelX = x + 14;
        text(p.label, labelX, y, percentX - percentWidth - 4 - labelX, 14, theme.ink);
        text(pct.format(p.fraction), percentX, y, percentWidth, 14, theme.ink, 'right', 600);
      });
      dot(cx, cy, '#fff', r * 0.45);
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
