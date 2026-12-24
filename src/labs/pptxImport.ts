import JSZip from 'jszip';
import { type Item, type PolyShape } from '../model/types';
import type { ChartKind, TableChart } from './tableChart';
import type { ReadDeck, SlidePart } from './pptx';

type Xml = Element | undefined | null;
type Theme = Record<string, string>;
type Transform = { x: number; y: number; kx: number; ky: number };
const child = (el: Xml, name: string) => el && Array.from(el.children).find(e => e.localName === name);
const first = (el: Xml, name: string) => el?.getElementsByTagNameNS('*', name)[0];
const all = (el: Xml, name: string) => el ? Array.from(el.getElementsByTagNameNS('*', name)) : [];
const attr = (el: Xml, name: string) => el?.getAttribute(name) ?? '';
const num = (el: Xml, name: string, fallback = 0) => {
  const value = Number(attr(el, name) || fallback);
  return Number.isFinite(value) ? value : fallback;
};
const rel = (el: Xml, name = 'id') => el && Array.from(el.attributes).find(a => a.localName === name && a.namespaceURI)?.value;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
const MB = 1024 ** 2;
const shapes: Record<string, PolyShape> = {
  triangle: 'triangle', diamond: 'rhombus', hexagon: 'hexagon', pentagon: 'pentagon',
  parallelogram: 'parallelogram', trapezoid: 'trapezoid', cloud: 'cloud', can: 'cylinder', star5: 'star', rightArrow: 'arrow',
};

// Only read package parts referenced by the presentation. Stop inflating as soon as the budget is exhausted.
function reader(zip: JSZip) {
  let left = 96 * MB;
  const xmlCache = new Map<string, Element>();
  const imageCache = new Map<string, string>();
  async function bytes(path: string, limit: number) {
    const file = zip.file(path);
    if (!file) throw Error('Missing part');
    const stream = (file as JSZip.JSZipObject & {
      internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
    }).internalStream('uint8array');
    return new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let total = 0;
      stream.on('data', data => {
        left -= data.length;
        total += data.length;
        if (left < 0 || total > limit) {
          stream.pause();
          reject(Error('Part too large'));
          return;
        }
        chunks.push(data);
      }).on('error', reject).on('end', () => {
        const result = new Uint8Array(total);
        let offset = 0;
        for (const block of chunks) { result.set(block, offset); offset += block.length; }
        resolve(result);
      }).resume();
    });
  }
  async function xml(path?: string): Promise<Element | undefined> {
    if (!path || !zip.file(path)) return;
    const cached = xmlCache.get(path);
    if (cached) return cached;
    const source = new TextDecoder().decode(await bytes(path, 6 * MB));
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('Invalid XML');
    const doc = new DOMParser().parseFromString(source, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('Invalid XML');
    if (!/^ppt\/slides\//.test(path)) xmlCache.set(path, doc.documentElement);
    return doc.documentElement;
  }
  async function relations(path?: string) {
    const targets = new Map<string, string>();
    if (!path) return targets;
    const folder = path.slice(0, path.lastIndexOf('/') + 1);
    const root = await xml(folder + '_rels/' + path.slice(folder.length) + '.rels');
    for (const r of all(root, 'Relationship')) {
      const target = attr(r, 'Target');
      if (!target || attr(r, 'TargetMode') === 'External' || /^(?:\w+:|\/\/)/.test(target)) continue;
      const file = new URL(target, 'https://ppt.invalid/' + path).pathname.slice(1);
      const key = zip.file(file) ? file : decodeURIComponent(file);
      targets.set(attr(r, 'Id'), key);
      targets.set(attr(r, 'Type').split('/').pop()!, key);
    }
    return targets;
  }
  async function picture(path: string) {
    if (imageCache.has(path)) return imageCache.get(path);
    const ext = path.toLowerCase().match(/\.(jpe?g|png|gif|webp)$/)?.[1];
    if (!ext || !zip.file(path)) return;
    const data = await bytes(path, 24 * MB);
    let url = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,';
    for (let i = 0; i < data.length; i += 24576)
      url += btoa(String.fromCharCode(...data.subarray(i, i + 24576)));
    imageCache.set(path, url);
    return url;
  }
  return { xml, relations, picture };
}

function color(parent: Xml, theme: Theme): string | undefined {
  if (!parent || child(parent, 'noFill')) return;
  const fill = child(parent, 'solidFill') ?? parent;
  const node = child(fill, 'srgbClr') || child(fill, 'schemeClr') || child(fill, 'sysClr');
  if (!node) return;
  const value = attr(node, 'lastClr') || attr(node, 'val');
  const base = node.localName === 'schemeClr' ? theme[value] : value;
  if (!base || !/^[0-9a-f]{6}$/i.test(base)) return;
  const k = num(child(node, 'lumMod'), 'val', 100000) / 100000;
  const offset = num(child(node, 'lumOff'), 'val') / 100000;
  return '#' + base.match(/../g)!.map(pair =>
    clamp(Math.round(parseInt(pair, 16) * k + offset * 255), 0, 255).toString(16).padStart(2, '0')).join('');
}
function opacity(parent: Xml) {
  return clamp(num(first(child(parent, 'solidFill'), 'alpha'), 'val', 100000) / 100000, 0, 1);
}

function box(xfrm: Xml, t: Transform) {
  const pos = child(xfrm, 'off'), size = child(xfrm, 'ext');
  const x = t.x + num(pos, 'x') * t.kx, y = t.y + num(pos, 'y') * t.ky;
  const w = num(size, 'cx') * t.kx, h = num(size, 'cy') * t.ky;
  if (![x, y, w, h].every(v => Number.isFinite(v) && Math.abs(v) < 100000)) throw Error('Invalid size');
  return { x, y, w: Math.max(1, w), h: Math.max(1, h), rot: num(xfrm, 'rot') / 60000 || undefined };
}

function textOf(body: Xml, theme: Theme, k: number, placeholder = '', inherited?: Xml) {
  const paragraphs = all(body, 'p');
  const text = paragraphs.map(p => Array.from(p.children).map(r =>
    r.localName === 'br' ? '\n' : child(r, 't')?.textContent ?? '').join('')).join('\n');
  const para = first(body, 'pPr') || first(inherited, 'pPr');
  const props = first(body, 'rPr') || first(body, 'defRPr') || first(inherited, 'defRPr');
  const title = /title/i.test(placeholder);
  const fallback = title ? 3400 : placeholder === 'body' ? 2200 : 1800;
  const fs = clamp(num(props, 'sz', num(first(body, 'defRPr'), 'sz', fallback)) * 127 * k, 3, 640);
  const align = attr(para, 'algn'), anchor = attr(child(body, 'bodyPr'), 'anchor');
  const ta: Item['ta'] = align === 'ctr' ? 'center' : align === 'r' ? 'right' : 'left';
  const va: Item['va'] = anchor === 'ctr' ? undefined : anchor === 'b' ? 'bottom' : 'top';
  return { text, fs, ta, va, tc: color(props, theme) ?? color(first(inherited, 'defRPr'), theme) ?? '#' + theme.tx1,
    fw: ['1','true'].includes(attr(props, 'b')) ? 700 : 400, fi: attr(props, 'i') === '1',
    fu: !!attr(props, 'u') && attr(props, 'u') !== 'none' };
}

function tableOf(table: Element, rect: ReturnType<typeof box>, theme: Theme, t: Transform): SlidePart {
  const columns = all(table, 'gridCol'), lines = all(table, 'tr');
  if (!lines.length || !columns.length || columns.length * lines.length > 20000) throw Error('Bad table');
  const cells: string[] = [], cellFmt: Item['cellFmt'] = [];
  const cols = columns.map(c => Math.max(1, num(c, 'w') * t.kx));
  const rows = lines.map(r => Math.max(1, num(r, 'h') * t.ky));
  const props = child(table, 'tblPr');
  const medium = child(props, 'tableStyleId')?.textContent?.toUpperCase() === '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';
  for (const [index, row] of lines.entries()) {
    const header = medium && row === lines[0] && attr(props, 'firstRow') === '1';
    const band = medium && attr(props, 'bandRow') === '1';
    const data = all(row, 'tc');
    for (let i = 0; i < cols.length; i++) {
      const body = child(data[i], 'txBody'), { text, ...style } = textOf(body, theme, t.ky);
      const bg = color(child(data[i], 'tcPr'), theme);
      if (header && !color(first(body, 'rPr'), theme)) style.tc = '#FFFFFF';
      cells.push(text);
      cellFmt.push({ ...style, bg: bg ?? (header || band ? '#' + theme.accent1 : undefined),
        bgo: bg || header || !band ? 1 : index % 2 ? .25 : .14 });
    }
  }
  return { type: 'table', ...rect, cols, rows, cells, cellFmt, w: cols.reduce((a,b) => a+b), h: rows.reduce((a,b) => a+b) };
}

// Use the data cached in the chart itself. Linked spreadsheets stay outside the import.
function chartOf(xml: Xml): TableChart | undefined {
  const types: Record<string, ChartKind> = { barChart: 'bar', lineChart: 'line', pieChart: 'pie', doughnutChart: 'pie', radarChart: 'radar' };
  const plot = Array.from(first(xml, 'plotArea')?.children ?? []).find(el => Object.hasOwn(types, el.localName));
  if (!plot) return;
  const rows = all(plot, 'ser').slice(0, 8);
  const read = (root: Xml) => {
    const values: string[] = [];
    for (const pt of all(root, 'pt')) {
      const index = num(pt, 'idx');
      if (Number.isInteger(index) && index >= 0 && index < 10000) values[index] = child(pt, 'v')?.textContent ?? '';
    }
    return values;
  };
  const categories = read(child(rows[0], 'cat'));
  const raw = rows.map(row => read(child(row, 'val')));
  const n = Math.max(0, ...raw.map(col => col.length));
  if (!n) return;
  const labels = Array.from({ length: n }, (_, i) => categories[i] ?? String(i + 1));
  const series = rows.map((row, i) => ({
    name: first(child(row, 'tx'), 'v')?.textContent || String(i + 1), index: i + 1, unit: '',
    values: labels.map((_, j) => raw[i][j]?.trim() && Number.isFinite(+raw[i][j]) ? +raw[i][j] : null),
  }));
  return { kind: types[plot.localName], width: series.length + 1, category: { name: '', index: 0 }, labels, series };
}

export async function readPptx(file: Blob): Promise<ReadDeck> {
  if (!file.size || file.size > 48 * MB) throw Error('Bad file size');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const { xml, relations, picture } = reader(zip);
  const root = 'ppt/presentation.xml', pres = await xml(root), links = await relations(root);
  const size = child(pres, 'sldSz'), width = num(size, 'cx', 12192000), height = num(size, 'cy', 6858000);
  const ids = all(child(pres, 'sldIdLst'), 'sldId');
  if (!ids.length || ids.length > 300 || width <= 0 || height <= 0) throw Error('Bad deck');
  const k = Math.min(800 / width, 450 / height);
  const page = { x: (800 - k * width) / 2, y: (450 - k * height) / 2, kx: k, ky: k };
  const pages: SlidePart[][] = [];
  let partial = false, count = 0, media = 0;
  for (const id of ids) {
    const path = links.get(rel(id) ?? '');
    const slide = await xml(path);
    if (!slide || slide.localName !== 'sld') throw Error('Missing slide');
    const refs = await relations(path), layoutPath = refs.get('slideLayout');
    const layout = await xml(layoutPath), layoutRefs = await relations(layoutPath);
    const masterPath = layoutRefs.get('slideMaster'), master = await xml(masterPath);
    const masterRefs = await relations(masterPath);
    const colors = first(await xml(masterRefs.get('theme') ?? links.get('theme') ?? 'ppt/theme/theme1.xml'), 'clrScheme');
    const theme: Theme = { dk1: '000000', lt1: 'FFFFFF', dk2: '333333', lt2: 'EEECE1', accent1: '4472C4' };
    for (const entry of Array.from(colors?.children ?? [])) {
      const value = color(entry, theme);
      if (value) theme[entry.localName] = value.slice(1);
    }
    const mapping = first(slide, 'overrideClrMapping') || first(master, 'clrMap');
    for (const [key, fallback] of Object.entries({ tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' }))
      theme[key] = theme[attr(mapping, key)] || theme[fallback];

    const parts: SlidePart[] = [];
    const bg = first(slide, 'bgPr') ?? first(layout, 'bgPr') ?? first(master, 'bgPr');
    const fill = color(bg, theme);
    if (fill && fill.toUpperCase() !== '#FFFFFF')
      parts.push({ type: 'rect', x: page.x, y: page.y, w: width*k, h: height*k, color: fill, sc: 'none', rad: 0 });
    if (first(slide, 'timing') || first(bg, 'gradFill') || first(bg, 'blipFill')) partial = true;
    const placeholders = [...all(layout, 'sp'), ...all(master, 'sp')].filter(sp => first(sp, 'ph'));
    async function walk(tree: Xml, t: Transform, depth: number) {
      if (depth > 18) throw Error('Excessive nesting');
      for (const node of Array.from(tree?.children ?? [])) {
        const kind = node.localName;
        if (kind === 'nvGrpSpPr' || kind === 'grpSpPr' || kind === 'extLst') continue;
        if (++count > 15000) throw Error('Too many objects');
        if (attr(first(node, 'cNvPr'), 'hidden') === '1') continue;
        if (kind === 'AlternateContent') { await walk(child(node, 'Fallback') ?? child(node, 'Choice'), t, depth + 1); continue; }
        const ph = first(node, 'ph'), role = attr(ph, 'type'), idx = attr(ph, 'idx');
        const base = ph && placeholders.find(sp => {
          const p = first(sp, 'ph');
          return idx ? attr(p, 'idx') === idx : attr(p, 'type') === role;
        });
        const props = child(node, 'spPr') ?? child(node, 'grpSpPr');
        const transform = child(node, 'xfrm') || child(props, 'xfrm') || first(base, 'xfrm');
        if (kind === 'grpSp') {
          if (!transform) { await walk(node, t, depth + 1); continue; }
          const box0 = box(transform, t), origin = child(transform, 'chOff'), ext = child(transform, 'chExt');
          const kx = box0.w / num(ext, 'cx') || t.kx, ky = box0.h / num(ext, 'cy') || t.ky;
          if (box0.rot) partial = true;
          await walk(node, Number.isFinite(kx + ky) ? {
            x: box0.x - num(origin, 'x') * kx, y: box0.y - num(origin, 'y') * ky, kx, ky,
          } : t, depth + 1);
          continue;
        }
        const rect = transform ? box(transform, t) : {
          x: 42, y: /title/i.test(role) ? 30 : 110, w: 716, h: /title/i.test(role) ? 65 : 298, rot: undefined,
        };
        if (kind === 'pic') {
          const key = rel(first(node, 'blip'), 'embed');
          const src = key && await picture(refs.get(key) ?? '');
          if (!src) { partial = true; continue; }
          if ((media += src.length) > 80 * MB) throw Error('Too much embedded media');
          const crop = first(node, 'srcRect');
          const x = num(crop, 'l') / 100000, y = num(crop, 't') / 100000;
          const w = 1 - x - num(crop, 'r') / 100000, h = 1 - y - num(crop, 'b') / 100000;
          const imageCrop = crop && x >= 0 && y >= 0 && w > 0 && h > 0 && w + x <= 1 && h + y <= 1 ? { x, y, w, h } : undefined;
          parts.push({ type: 'image', ...rect, src, imageCrop, sc: 'none', rad: 0 });
          continue;
        }
        if (kind === 'graphicFrame') {
          const table = first(node, 'tbl');
          const chartId = rel(first(node, 'chart'));
          const chart = chartId ? chartOf(await xml(refs.get(chartId))) : undefined;
          if (table) parts.push(tableOf(table, rect, theme, t));
          else if (chart) parts.push({ type: 'chart', ...rect, chart });
          else partial = true;
          continue;
        }
        if (kind !== 'sp' && kind !== 'cxnSp') { partial = true; continue; }
        const preset = attr(first(props, 'prstGeom'), 'prst');
        const ln = child(props, 'ln');
        const stroke = color(ln, theme);
        const sw = clamp(num(ln, 'w', 12700) * t.kx, 0.25, 64);
        if (kind === 'cxnSp' || preset === 'line' || preset === 'straightConnector1') {
          const left = attr(transform, 'flipH') === '1', top = attr(transform, 'flipV') === '1';
          parts.push({ type: 'ink', ...rect, iw: rect.w, sw, shapeLine: true, sharp: true,
            pts: [left ? rect.w : 0, top ? rect.h : 0, left ? 0 : rect.w, top ? 0 : rect.h],
            color: stroke ?? '#555555', fo: opacity(ln) });
          continue;
        }
        const body = child(node, 'txBody'), style = child(body, 'bodyPr');
        const text = textOf(body, theme, k, role, base);
        const fill = color(props, theme) ?? (!child(props, 'noFill') ? color(first(node, 'fillRef'), theme) : undefined);
        const sc = stroke ?? (!child(ln, 'noFill') ? color(first(node, 'lnRef'), theme) : undefined);
        const shape = Object.hasOwn(shapes, preset) ? shapes[preset] : undefined;
        if (child(props, 'gradFill') || child(props, 'custGeom') || (preset && !shape && !['rect','roundRect','ellipse'].includes(preset))) partial = true;
        if (!text.text && !fill && !sc && !shape && !child(props, 'gradFill')) continue;
        const plain = !shape && !fill && !sc && (!preset || preset === 'rect');
        const px = Math.max(0, (num(style, 'lIns', 91440) + num(style, 'rIns', 91440)) * t.kx / 2);
        const py = Math.max(0, (num(style, 'tIns', 45720) + num(style, 'bIns', 45720)) * t.ky / 2);
        if (plain) {
          const lines = text.text.split('\n').length, unused = Math.max(0, rect.h - text.fs * 1.28 * lines);
          const top = text.va === 'bottom' ? Math.max(0, unused - py) : text.va === 'top' ? py : unused / 2;
          parts.push({ type: 'text', ...rect, ...text, tb: true, x: rect.x + px, y: rect.y + top,
            w: Math.max(1, rect.w - px * 2), h: Math.max(1, rect.h - top), va: 'top' });
        } else {
          parts.push({ type: shape ? 'polygon' : preset === 'ellipse' ? 'ellipse' : 'rect', shape, ...rect, ...text,
            color: fill || 'none', fo: opacity(props), sc: sc || 'none', so: opacity(ln), sw,
            rad: preset === 'roundRect' ? Math.min(rect.w, rect.h) * .12 : 0, textPaddingX: px, textPaddingY: py });
        }
      }
    }
    await walk(first(slide, 'spTree'), page, 0);
    pages.push(parts);
  }
  return { pages, partial };
}
