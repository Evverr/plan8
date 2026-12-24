import PptxGenJS from 'pptxgenjs';
import { boxOf } from '../canvas/geometry';
import { drawSlide, type Scene } from '../canvas/renderer';
import { FONTS } from '../canvas/text';
import type { Editor } from '../editor/editor';
import { peekView } from '../editor/frames';
import { cellStyle, cellText, colsOf, rowsOf } from '../model/table';
import { alignOf, FILLS, STROKE_COLORS, TEXT_COLORS, textInsets, type Item } from '../model/types';
import { lightTheme } from './exportPng';
import { fixPptxChartRanges } from './pptxChartRanges';
import { chartSize, seriesColors } from './drawTableChart';
import { chartsAsImages } from './presentation';
import { cropSlide, prepareSlide, slideBackground, slideTheme, visibleSlides } from './slideScene';

const WIDTH = 40 / 3, HEIGHT = 7.5;
const EXPORT_FONT = 'Arial';
type Page = ReturnType<PptxGenJS['addSlide']>;
const transparency = (opacity = 1) => Math.round(100 - 100 * opacity);
function hex(color?: string | null, palette: Record<string, string> = {}, fallback = '333333') {
  const css = palette[color ?? ''] ?? color;
  if (!css) return fallback;
  if (/^#[a-f\d]{6}$/i.test(css)) return css.slice(1);
  if (/^#[a-f\d]{3}$/i.test(css)) return css.slice(1).split('').map(c => c + c).join('');
  const rgb = css.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  return rgb ? rgb.slice(1).map(v => Number(v).toString(16).padStart(2, '0')).join('') : fallback;
}

function addNative(page: Page, it: Item, deck: Item) {
  const k = Math.min(WIDTH / deck.w, HEIGHT / deck.h);
  const box = { x: (it.x - deck.x) * k + (WIDTH - deck.w * k) / 2, y: (it.y - deck.y) * k + (HEIGHT - deck.h * k) / 2,
    w: it.w * k, h: it.h * k, rotate: it.rot ?? 0 };
  if (it.type === 'image' && !it.imageCrop && !it.doodle && /^data:image\/(png|jpe?g|gif);base64,/i.test(it.src ?? '')) {
    page.addImage({ ...box, data: it.src, transparency: transparency(it.fo) });
    return true;
  }
  const textStyle = (item: Item) => ({
    fontSize: Math.max(1, (item.fs ?? 16) * k * 72), fontFace: FONTS[item.ff ?? '']?.label || EXPORT_FONT,
    bold: (item.fw ?? 400) >= 600, italic: !!item.fi, color: hex(item.tc, TEXT_COLORS),
    align: alignOf(item), valign: item.va ?? 'middle' as const,
  });
  if (it.type === 'chart' && it.chart?.series.length && !it.chart.unavailable && !it.rot &&
      it.chart.series.every(s => s.values.every(n => n != null))) {
    const { kind, series, labels } = it.chart;
    const type = kind === 'pie' ? 'doughnut' : kind;
    page.addChart(type, series.map(s => ({ name: s.name, labels, values: s.values as number[] })), {
      ...box, barDir: 'col', showLegend: true, legendPos: kind === 'pie' || kind === 'radar' ? 'r' : 'b', holeSize: 45,
      // A solid radar series can completely hide smaller series in Keynote.
      ...(kind === 'radar'
        ? { radarStyle: 'filled', chartColorsOpacity: 30, chartColors: seriesColors(kind).map(color => color.slice(1)) }
        : { chartColors: ['56AEFF','795EFF','F4A24C','72D3CA','EB60BD','7AD17A','F8CF57','E0572E'] }),
    });
    return true;
  }
  if (it.type === 'table' && !it.calendar && !it.rot) {
    const cols = colsOf(it), rows = rowsOf(it);
    const values = rows.map((_, y) => cols.map((_, x) => {
      const i = y * cols.length + x, cell = cellStyle(it, i);
      const bg = it.cellFmt?.[i]?.bg;
      const opacity = it.cellFmt?.[i]?.bgo;
      return { text: cellText(it, i), options: { ...textStyle(cell), fill: { color: hex(typeof bg === 'string' ? bg : undefined, FILLS, 'FFFFFF'),
        transparency: typeof opacity === 'number' ? transparency(opacity) : 0 } } };
    }));
    page.addTable(values, { ...box, autoPage: false, margin: 0.03, colW: cols.map(c => c * k), rowH: rows.map(r => r * k),
      border: { color: hex(it.sc, STROKE_COLORS, 'D3D8E1'), pt: 0.65 } });
    return true;
  }
  if (!['text', 'rect', 'ellipse'].includes(it.type) || it.webObject || it.todo || it.form || it.poll || it.opinion ||
      it.code != null || it.vectorParts || it.objectLayout || it.host || it.smartShape || it.shadow || it.rs?.length) return false;
  const plain = it.type === 'text', inset = textInsets(it);
  const line = !plain && it.sc && it.sc !== 'none' && it.so !== 0;
  const fill = !plain && it.color !== 'none' && it.fo !== 0;
  const shape = it.type === 'ellipse' ? 'ellipse' : it.rad ? 'roundRect' : 'rect';
  const opts: PptxGenJS.TextPropsOptions = {
    ...box, ...textStyle(it), shape, margin: plain ? 0 : [inset.left, inset.right, inset.bottom, inset.top].map(n => n * k * 72) as [number, number, number, number],
    fill: fill ? { color: hex(it.color, FILLS, 'FFFFFF'), transparency: transparency(it.fo) } : { type: 'none' },
    line: line ? { color: hex(it.sc, STROKE_COLORS), width: (it.sw ?? 1) * k * 72, transparency: transparency(it.so) } : { type: 'none' },
    paraSpaceAfter: 0, paraSpaceBefore: 0, valign: plain ? 'top' : it.va ?? 'middle',
    wrap: true, fit: 'shrink', transparency: transparency(it.to),
  };
  page.addText(it.text ?? '', opts);
  return true;
}

// Reuse the slideshow renderer, keeping each chart a separate high-resolution picture.
// Restrict the canvas to the visible area so even a chart larger than the slide is safe.
function addChartPicture(page: Page, scene: Scene, item: Item) {
  const box = boxOf(item), { cam } = scene;
  const pad = 1 + Math.ceil(Math.min(item.w / chartSize.w, item.h / chartSize.h) * cam.z / 2);
  const x = Math.max(0, Math.floor(cam.x + box.x * cam.z) - pad);
  const y = Math.max(0, Math.floor(cam.y + box.y * cam.z) - pad);
  const width = Math.min(scene.width, Math.ceil(cam.x + (box.x + box.w) * cam.z) + pad) - x;
  const height = Math.min(scene.height, Math.ceil(cam.y + (box.y + box.h) * cam.z) + pad) - y;
  if (width <= 0 || height <= 0) return;
  const canvas = document.createElement('canvas'), dpr = 2;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  drawSlide(canvas.getContext('2d')!, { ...scene, items: [item], links: [], width, height, dpr,
    cam: { ...cam, x: cam.x - x, y: cam.y - y } });
  const k = WIDTH / scene.width;
  page.addImage({ data: canvas.toDataURL(), x: x * k, y: y * k, w: width * k, h: height * k });
}

// Preserve the appearance and stacking order of Plan-specific graphics without including board data.
function addArtwork(page: Page, scene: Scene, items: Item[], links: Scene['links']) {
  if (!items.length && !links.length) return;
  const c = document.createElement('canvas');
  c.width = scene.width; c.height = scene.height;
  const ctx = c.getContext('2d')!;
  drawSlide(ctx, { ...scene, items, links });
  const trimmed = cropSlide(c);
  if (!trimmed) return;
  const { crop, x, y } = trimmed;
  const k = WIDTH / c.width;
  page.addImage({ data: crop.toDataURL(), x: x * k, y: y * k, w: crop.width * k, h: crop.height * k });
}

function addSlidePicture(page: Page, scene: Scene, fill: string) {
  const canvas = document.createElement('canvas'), dpr = 2;
  canvas.width = scene.width * dpr;
  canvas.height = scene.height * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawSlide(ctx, { ...scene, dpr });
  page.addImage({ data: canvas.toDataURL('image/png'), x: 0, y: 0, w: WIDTH, h: HEIGHT });
  canvas.width = canvas.height = 0;
}

export async function writePptx(ed: Editor, deck: Item): Promise<Blob> {
  const ppt = new PptxGenJS();
  ppt.layout = 'LAYOUT_WIDE';
  ppt.theme = { headFontFace: EXPORT_FONT, bodyFontFace: EXPORT_FONT };
  ppt.title = deck.text || 'Plan';
  ppt.author = 'Plan';
  const theme = deck.pptxSlidesAsImages ? slideTheme(deck) : lightTheme(), groups = visibleSlides(ed.board, deck);
  const background = slideBackground(deck, theme);
  const scenes = Array.from(groups.values(), ids => peekView(ed.board, deck.id, theme, 1600, 900, 1, 0, 0, ids));
  let hasCharts = false;
  for (const scene of scenes) {
    if (!scene) throw Error('Missing slide');
    const page = ppt.addSlide();
    page.background = { color: hex(background, {}, 'FFFFFF') };
    await prepareSlide(scene);
    if (deck.pptxSlidesAsImages) {
      addSlidePicture(page, scene, background);
      continue;
    }
    addArtwork(page, scene, [], scene.links);
    let pending: Item[] = [];
    for (const item of scene.items) {
      if (pending.length && ['text','rect','ellipse','table','image','chart'].includes(item.type)) {
        addArtwork(page, scene, pending, []);
        pending = [];
      }
      if (item.type === 'chart' && chartsAsImages(deck)) addChartPicture(page, scene, item);
      else if (!addNative(page, item, deck)) pending.push(item);
      else if (item.type === 'chart') hasCharts = true;
    }
    addArtwork(page, scene, pending, []);
  }
  const file = await ppt.write({ outputType: 'blob', compression: true }) as Blob;
  return hasCharts ? fixPptxChartRanges(file) : file;
}
