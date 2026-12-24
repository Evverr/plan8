import { center, fromLocal, toLocal, linkShape, linkTrack, pathAt, projectPath, type Point, type Rect } from '../canvas/geometry';
import { LINE_HEIGHT, mindSize, naturalTextSize, textContentSize } from '../canvas/text';
import type { Editor } from '../editor/editor';
import { interfaceText as tr } from '../i18n/english';
import type { Board } from '../model/board';
import { tidyBranches } from '../model/mind';
import { includeFlowchartLabels, markSequence, positionLineInsert } from '../model/flowchartLabels';
import { roundTenth, textInsets, uid, type Item, type Link, type PolyShape, type Side } from '../model/types';
import { isLocked, labOn } from './labs';
import { mermaidChartDraft } from './mermaidCharts';
import { DIAGRAM_CONTENT } from './embed';

type Part = { xy: number[]; paint: 'fill' | 'line' | 'ink' | 'box' };
type Node = { id: string; kind: string; parts: Part[]; text: string; tx?: number; ty?: number; radius?: number; members?: string[];
  parent?: string; angle?: number; dashed?: boolean; bold?: boolean;
  fill?: string; stroke?: string; ink?: string; group?: string; fs?: number; weight?: number };
type Edge = { from: string; to: string; xy: number[]; stroke: string; type: string; text: string; labelAt?: number[]; color?: string };
type Layout = Rect & { chartData?: unknown; sequence?: boolean; nodes: Node[]; edges: Edge[]; heading?: Point & { text: string } };

const numeric = (n: number) => Number.isFinite(n) && Math.abs(n) < 1e7;
const string = (s: string) => typeof s === 'string' && s.length <= 50000;
const coords = (a: number[]) => Array.isArray(a) && a.length >= 4 && a.length <= 8192 && !(a.length % 2) && a.every(numeric);
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const paint = (s: unknown) => s === undefined || s === 'none' || (typeof s === 'string' && /^#[\da-f]{8}$/i.test(s));

// Only data from the sandbox. Never accept an Item, an arbitrary property bag or SVG markup.
function validate(data: unknown): asserts data is Layout {
  const g = data as Layout;
  if (!g || (g.sequence !== undefined && typeof g.sequence !== 'boolean') || ![g.x, g.y, g.w, g.h].every(numeric) || g.w <= 0 || g.h <= 0 ||
      (g.heading && (!string(g.heading.text) || !numeric(g.heading.x) || !numeric(g.heading.y))) ||
      !Array.isArray(g.nodes) || !g.nodes.length || g.nodes.length > 1000 ||
      !Array.isArray(g.edges) || g.edges.length > 2000) throw new Error();
  const ids = new Set<string>();
  let count = 0, topics = 0;
  for (const n of g.nodes) {
    if (!string(n.id) || !n.id || ids.has(n.id) || !string(n.text) || !string(n.kind) ||
        ![n.fill, n.stroke, n.ink].every(paint) || !Array.isArray(n.parts) || !n.parts.length || n.parts.length > 64 ||
        (n.group !== undefined && !string(n.group)) ||
        ![n.fs, n.weight].every(v => v === undefined || (numeric(v) && v > 0 && v <= 500)) ||
        ![n.tx, n.ty, n.radius].every(v => v === undefined || numeric(v))) throw new Error();
    if (n.kind === 'topic') {
      // Topic parents must precede their children. A malformed tree must never enter Yjs.
      if (topics ? !n.parent || !ids.has(n.parent) : n.parent !== undefined) throw new Error();
      topics++;
    }
    if ((n.angle !== undefined && (!numeric(n.angle) || Math.abs(n.angle) > 360)) ||
        [n.dashed,n.bold].some(v => v !== undefined && typeof v !== 'boolean')) throw new Error();
    ids.add(n.id);
    for (const p of n.parts) {
      if (!coords(p.xy) || !['line', 'box', 'fill', 'ink'].includes(p.paint)) throw new Error();
      count += p.xy.length;
    }
  }
  for (const n of g.nodes) {
    if (n.members && (!Array.isArray(n.members) || n.members.some(id => id === n.id || !ids.has(id)))) throw new Error();
  }
  for (const e of g.edges) {
    if (!ids.has(e.from) || !ids.has(e.to) || !string(e.type) || !string(e.stroke) || !string(e.text) ||
        !paint(e.color) || !coords(e.xy) || (e.labelAt && (!Array.isArray(e.labelAt) || e.labelAt.length !== 2 || !e.labelAt.every(numeric)))) throw new Error();
    count += e.xy.length;
  }
  if ((topics && (topics !== g.nodes.length || g.edges.length)) || count > 500000) throw new Error();
}

function bounds(parts: Part[]): Rect {
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { xy } of parts) for (let i = 0; i < xy.length; i += 2) {
    x = Math.min(x, xy[i]); y = Math.min(y, xy[i+1]);
    right = Math.max(right, xy[i]); bottom = Math.max(bottom, xy[i+1]);
  }
  if (parts.length === 1 && parts[0].paint === 'line') {
    // Horizontal and vertical strokes still need a selectable bounding box.
    if (right - x < 0.1) { x -= 0.05; right += 0.05; }
    if (bottom - y < 0.1) { y -= 0.05; bottom += 0.05; }
  }
  if (right <= x || bottom <= y) throw new Error();
  return { x, y, w: right - x, h: bottom - y };
}

const shapes = new Map<string, PolyShape>([
  ['diamond','rhombus'], ['diam','rhombus'], ['decision','rhombus'], ['question','rhombus'],
  ['hexagon','hexagon'], ['hex','hexagon'], ['prepare','hexagon'], ['cloud','cloud'],
  ['cylinder','cylinder'], ['cyl','cylinder'], ['db','cylinder'], ['database','cylinder'],
  ['tri','triangle'], ['triangle','triangle'], ['extract','triangle'],
  ['lean_right','parallelogram'], ['lean-r','parallelogram'], ['lean-right','parallelogram'],
  ['lean_left','parallelogram'], ['lean-l','parallelogram'], ['lean-left','parallelogram'],
  ['trapezoid','trapezoid'], ['trap-b','trapezoid'], ['trapezoid-bottom','trapezoid'], ['priority','trapezoid'],
]);

function appearance(n: Node): Partial<Item> {
  const opacity = (rgba: string) => rgba === 'none' ? 0 : parseInt(rgba.slice(7), 16) / 255;
  const frame = n.kind === 'frame';
  const fill = n.fill ?? (frame ? '#f9f9fbff' : '#f0f1feff');
  const stroke = n.stroke ?? (frame ? '#bdbcccff' : '#6a6fdcff');
  return { color: fill.slice(0, 7), fo: opacity(fill), sc: stroke.slice(0, 7), so: opacity(stroke),
    ...(n.ink && { tc: n.ink === 'none' ? undefined : n.ink.slice(0, 7), to: opacity(n.ink) }) };
}

function figure(n: Node, box: Rect, scale: number): Pick<Item, 'type'> & Partial<Item> {
  if (n.kind === 'topic') return { type:'mind', mrd:true, mns:true, hideMindColors:false,
    fc:n.parent ? n.fill?.slice(0,7) : undefined };
  if (n.kind === 'stroke') {
    if (!n.stroke || n.stroke === 'none' || n.parts.length !== 1 || n.parts[0].paint !== 'line') throw new Error();
    const iw = dimension(box.w * scale), height = dimension(box.h * scale);
    return { type:'ink', sharp:true, shapeLine:true, noGaps:true, contourLinks:false, iw, color:n.stroke.slice(0,7),
      fo:parseInt(n.stroke.slice(7),16)/255,
      pts:n.parts[0].xy.map((v,i) => i%2 ? (v-box.y)*height/box.h : (v-box.x)*iw/box.w) };
  }
  if (n.kind === 'phase' || n.kind === 'lifeline') return { type: 'rect', rad: 0 };
  if (n.kind === 'fragment') return { type: 'rect', rad: 0, inkDash: true, dashLength: 2, dashGap: 2 };
  if (n.kind === 'separator') {
    const w = dimension(box.w * scale), h = dimension(box.h * scale);
    return { type: 'ink', sharp: true, shapeLine: true, color: n.stroke?.slice(0, 7), fo: 1,
      pts: [0,h/2,w,h/2], iw: w, inkDash: true, dashLength: 3, dashGap: 3 };
  }
  if (n.kind === 'frame') return { type: 'frame', frameExactFill: true, hideFrameTitle: true };
  if (n.kind === 'text' || n.kind === 'textBlock') return { type: 'text' };
  const labelCenter = {
    x: n.tx == null ? 0.5 : clamp((n.tx - box.x) / box.w),
    y: n.ty == null ? 0.5 : clamp((n.ty - box.y) / box.h),
  };
  if (['square', 'rect', 'rectangle', 'proc', 'process', 'round', 'rounded', 'event', 'stadium', 'pill', 'terminal'].includes(n.kind))
    return { type: 'rect', labelCenter, rad: roundTenth((n.radius ?? 0) * scale) };
  if (['circle', 'circ', 'ellipse', 'start', 'sm-circ', 'small-circle'].includes(n.kind)) return { type: 'ellipse' };
  const shape = shapes.get(n.kind);
  if (shape === 'hexagon' && box.w > box.h && labOn('extraShapes')) return { type:'polygon', shape:'longHexagon', rad:0 };
  if (shape === 'parallelogram') {
    // Use the leftmost vertex of each horizontal edge, independent of winding.
    let top = Infinity, bottom = Infinity;
    for (const { xy, paint } of n.parts) {
      if (paint === 'box') continue;
      for (let i = 0; i < xy.length; i += 2) {
        if (Math.abs(xy[i+1] - box.y) < .01) top = Math.min(top, xy[i]);
        if (Math.abs(xy[i+1] - box.y - box.h) < .01) bottom = Math.min(bottom, xy[i]);
      }
    }
    const slope = (top - bottom) / box.h;
    if (Number.isFinite(slope)) return { type:'polygon', shape, rad:0, parallelogramSlope:slope };
  }
  if (shape) return { type: 'polygon', shape, rad: shape === 'rhombus' ? roundTenth(3 * scale) : 0 };

  const parts: NonNullable<Item['vectorParts']> = [];
  for (const part of n.parts) {
    if (part.paint === 'box') continue;
    const xy = part.xy.map((v, i) => Math.round(100000 * (i % 2 ? (v - box.y) / box.h : (v - box.x) / box.w)) / 100000);
    parts.push({ xy, paint: part.paint });
  }
  if (!parts.length) throw new Error();
  // A single outline is a regular pen polygon. Overlapping paths (e.g. stacked
  // documents) share one hit area, paint order, caption, resize handle and style.
  const solid = parts.filter(p => p.paint === 'fill');
  const vx = solid.length === 1 ? solid[0].xy : [0,0, 1,0, 1,1, 0,1];
  return { type: 'polygon', vx, labelCenter, vectorParts: parts.length > 1 || !solid.length ? parts : undefined };
}

function port(box: Rect, p: Point, next: Point): { side: Side; at: number } {
  const dx = next.x - p.x, dy = next.y - p.y;
  return Math.abs(dx) > Math.abs(dy)
    ? { side: dx > 0 ? 'right' : 'left', at: clamp((p.y - box.y) / box.h) }
    : { side: dy > 0 ? 'bottom' : 'top', at: clamp((p.x - box.x) / box.w) };
}

// Mermaid offsets paths near caps and labels by a few SVG units. Combine
// consecutive runs on the same axis before deciding where the real bend is.
function elbowPath(pts: Point[]): Point[] | undefined {
  const runs: { horizontal: boolean; start: Point; end: Point }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const start = pts[i-1], end = pts[i];
    const dx = Math.abs(end.x - start.x), dy = Math.abs(end.y - start.y);
    if (Math.max(dx, dy) < .05) continue;
    if (Math.min(dx, dy) > 6 || Math.min(dx, dy) * 1.5 > Math.max(dx, dy)) return;
    const horizontal = dx > dy, prev = runs.at(-1);
    if (prev?.horizontal === horizontal) prev.end = end;
    else runs.push({ horizontal, start, end });
  }
  if (!runs.length) return;
  const lanes = runs.map(({ horizontal, start, end }, i) => {
    const key = horizontal ? 'y' : 'x';
    return i === 0 ? start[key] : i === runs.length-1 ? end[key] : (start[key] + end[key]) / 2;
  });
  const corners = runs.slice(1).map(({ horizontal }, i) => horizontal
    ? { x:lanes[i], y:lanes[i+1] } : { x:lanes[i+1], y:lanes[i] });
  return [pts[0], ...corners, pts.at(-1)!];
}

// Even a currently straight run needs to bend when the user moves a block.
// Keep off-centre lanes and detours, but let Plan centre ordinary elbows.
function connectorRoute(pts: Point[], rotated: boolean, world: (x: number, y: number) => Point) {
  const elbow = !rotated && elbowPath(pts);
  if (elbow) pts = elbow;
  const first = pts[0], last = pts.at(-1)!;
  const axis = Math.abs(pts[1].y - first.y) < 0.05 ? 'x' : 'y';
  // The path ends just shy of the tip, so allow a few units of rounding.
  const centered = pts.length === 4 &&
    Math.abs(pts[1][axis] - (first[axis] + last[axis]) / 2) <= 6 &&
    (pts[1][axis] - first[axis]) * (last[axis] - pts[2][axis]) > 0;
  const keep = pts.length > 2 && !(elbow && (pts.length === 3 || centered));
  return { style: elbow ? 'elbow' as const : 'straight' as const,
    via: keep ? pts.slice(1, -1).map(p => world(p.x, p.y)) : undefined };
}

// Measure before scaling. A free-text item's usual 24-unit minimum can
// otherwise hide an entire connector on a dense diagram.
const DESIGN_FS = 14;
const dimension = (v: number) => Math.max(0.1, roundTenth(v));
const fitDimension = (v: number) => Math.max(0.1, Math.ceil(v * 10) / 10);
function labelSize(it: Item) {
  return textContentSize({ ...it, autoWidth: true, fs: DESIGN_FS,
    w: (it.text?.length ?? 0) * DESIGN_FS, h: DESIGN_FS * LINE_HEIGHT });
}

// Mermaid has already broken the text into lines. Keep each line intact
// even when the resulting diagram is below Plan's usual font-size minimum.
function fitCaption(it: Item) {
  if (!it.text || !it.fs || it.type === 'frame' || it.type === 'text' || typeof document === 'undefined') return;
  const pad = textInsets(it), size = labelSize(it);
  const w = it.w - pad.left - pad.right;
  const h = it.h - pad.top - pad.bottom;
  if (w > 0 && h > 0 && size.w > 0 && size.h > 0) {
    // Rounding up at the fit limit could push the last word onto another line.
    const limit = Math.min(DESIGN_FS * w / size.w, DESIGN_FS * h / size.h);
    it.fs = Math.min(it.fs, Math.max(0.1, Math.floor(limit * 10) / 10));
  }
}

export function flowchartDraft(source: Item, data: unknown) {
  validate(data);
  if (data.chartData && labOn('tableChart')) {
    const native = mermaidChartDraft(source,data.chartData);
    if (native) return native;
  }
  const scale = Math.min(source.w / data.w, source.h / data.h) * DIAGRAM_CONTENT;
  if (!numeric(scale) || scale <= 0) throw new Error();
  const c = center(source), d = center(data);
  const world = (x: number, y: number) => fromLocal(source, { x: c.x + (x - d.x) * scale, y: c.y + (y - d.y) * scale });
  const fs = Math.max(1, roundTenth(DESIGN_FS * scale));
  const weight = Math.min(8, Math.max(0.5, 2 * scale));
  // Shape outlines scale with the board. Plan's connector widths are screen pixels.
  const lineWidth = Math.max(1.4, weight);
  const tipScale = Math.max(50, Math.min(100, Math.round(scale * 250)));
  const ids = new Map(data.nodes.map(n => [n.id, uid()]));
  const groups = new Map<string, string>();
  const items = new Map<string, Item>(), boxes = new Map<string, Rect>();
  const links: Link[] = [];
  const common = { ly: source.ly, gp: source.gp, rot: source.rot, ta: 'center' as const, fs };
  const frames = data.nodes.filter(n => n.kind === 'frame' && n.text);
  const layer = () => source.z + items.size / (data.nodes.length + frames.length + data.edges.length + 2);
  if (data.sequence) {
    // Keep Mermaid's white paper behind the columns, including in dark mode.
    const paper: Item = { id: uid(), type: 'rect', x: source.x, y: source.y, w: source.w, h: source.h,
      ly: source.ly, gp: source.gp, rot: source.rot, z: layer(), color: '#ffffff', sc: 'none', rad: source.rad ?? 0 };
    items.set(paper.id, paper);
  }
  function caption(text: string, p: Point, kind: 'title' | 'label'): Item {
    const it: Item = { ...common, id: uid(), type: 'text', text, z: layer(), x: 0, y: 0, w: 0, h: 0 };
    const measured = labelSize(it);
    const unit = fs / DESIGN_FS;
    // On long labels allow for the normal rectangle's text insets, so a
    // caption such as «Отмена брони» stays on its original line.
    const textWidth = measured.w * unit;
    const w = fitDimension(kind === 'title' ? textWidth + 4 * unit :
      Math.max(textWidth + 12 * unit, Math.min(textWidth / 0.88, textWidth + 24)));
    const h = fitDimension((measured.h + (kind === 'title' ? 0 : 7)) * unit);
    const box = { ...it, x: p.x - w/2, y: p.y - h/2, w, h };
    if (kind === 'title') return { ...box, autoWidth: true };
    // Three units above, four below. Keep the box centred on the connector.
    return { ...box, type: 'rect', joint: true, color: '#ffffff', sc: 'ink', sw: dimension(unit),
      rad: roundTenth(fs / 3), labelCenter: { x: 0.5, y: 0.5 - unit / (2 * h) } };
  }
  for (const n of data.nodes) {
    const box = bounds(n.parts), mid = center(box), p = world(mid.x, mid.y);
    const w = dimension(box.w * scale), h = dimension(box.h * scale), id = ids.get(n.id)!;
    const item: Item = { ...common, id, x: p.x - w/2, y: p.y - h/2, w, h, z: layer(), text: n.text,
      ...appearance(n), sw: roundTenth(weight), contourLinks: true, ...figure(n, box, scale) };
    if (n.group) {
      if (!groups.has(n.group)) groups.set(n.group, uid());
      item.gp = [...(source.gp ?? []), groups.get(n.group)!];
    }
    if (n.kind === 'topic' && n.parent) item.parent = ids.get(n.parent);
    if (n.bold) item.fw = 700;
    if (n.dashed) item.inkDash = true;
    if (n.angle) item.rot = (source.rot ?? 0) + n.angle;
    if (n.weight) item.sw = dimension(n.weight * scale);
    if (n.fs) item.fs = dimension(n.fs * scale);
    if (item.type === 'frame') item.members = n.members?.map(key => ids.get(key)!) ?? [];
    if (item.type === 'text') {
      item.color = item.tc ?? 'ink';
      item.fo = item.to;
      if (data.sequence || n.angle !== undefined) {
        item.autoWidth = true;
        item.w = fitDimension(naturalTextSize(item).w);
        item.x = p.x - item.w / 2;
      }
      item.h = fitDimension(naturalTextSize(item).h);
      item.y = p.y - item.h / 2;
    }
    if (item.type === 'mind') {
      item.fs = dimension(Math.max(12,Math.min(32,(n.parent ? 14 : 18) * scale)));
      Object.assign(item,mindSize(item));
      item.x = p.x - item.w/2;
      item.y = p.y - item.h/2;
    } else {
      fitCaption(item);
    }
    items.set(id, item);
    boxes.set(n.id, box);
  }
  // Retain the name for folded frames. The open frame carries editable text
  // at Mermaid's own position, which leaves room for incoming connectors.
  for (const n of frames) {
    const frame = items.get(ids.get(n.id)!)!, box = boxes.get(n.id)!;
    const title = caption(n.text, world(n.tx ?? center(box).x, n.ty ?? box.y + 16), 'title');
    if (frame.tc) { title.tc = frame.tc; title.to = frame.to; }
    frame.members!.push(title.id);
    items.set(title.id, title);
  }
  for (const e of data.edges) {
    const pts: Point[] = [];
    for (let i = 0; i < e.xy.length; i += 2) pts.push({ x: e.xy[i], y: e.xy[i + 1] });
    const a = port(boxes.get(e.from)!, pts[0], pts[1]);
    const b = port(boxes.get(e.to)!, pts.at(-1)!, pts.at(-2)!);
    const both = e.type.startsWith('double_');
    const tip = e.type.endsWith('circle') ? 'ring' : e.type.endsWith('cross') ? 'bar' : 'triangle';
    const link: Link = { id: uid(), from: ids.get(e.from)!, to: ids.get(e.to)!,
      fromSide: a.side, fromAt: a.at, toSide: b.side, toAt: b.at,
      ...connectorRoute(pts, !!source.rot, world), color: 'ink',
      lw: roundTenth(e.stroke === 'thick' ? Math.min(8, lineWidth * 2) : lineWidth),
      tipScale, scaleWithZoom: true, endGap: 1,
      dash: e.stroke === 'dotted', heads: both ? 'both' : e.type === 'arrow_open' ? 'none' : undefined,
      startTip: both ? tip : undefined, endTip: tip };
    if (e.type === 'start_point') { link.heads = 'start'; link.startTip = 'triangle'; }
    if (data.sequence) {
      link.color = e.color?.slice(0, 7) || 'ink';
      link.noGaps = true;
      // The return leg of a self-message stays semicircular when the rows spread apart.
      if (e.from === e.to && link.style === 'elbow') link.elbowRadius = 'max';
      link.lw = dimension(1.5 * scale);
      if (link.dash) { link.dashLength = 3; link.dashGap = 3; }
      if (e.type === 'arrow_point_open') link.endTip = undefined;
    }
    if (e.text) {
      const route = linkShape(link, key => items.get(key));
      if (!route?.pts.length) throw new Error();
      const track = linkTrack(link, route.pts);
      const t = data.sequence && e.from === e.to ? 0 : e.labelAt ? projectPath(track, world(e.labelAt[0], e.labelAt[1])) : 0.5;
      const { p } = pathAt(track, t);
      const it = caption(e.text, p, data.sequence ? 'title' : 'label');
      if (data.sequence) {
        it.joint = it.lineLabel = it.aboveLine = true;
        it.tc = it.color = link.color;
        positionLineInsert(it, p, link.from === link.to);
      }
      items.set(it.id, it);
      link.inserts = [{ id: it.id, t }];
    }
    links.push(link);
  }
  if (data.sequence) {
    // Mask lifelines behind the words, retaining the colour of the phase.
    const lanes = data.nodes.filter(n => n.kind === 'lifeline').map(n => boxes.get(n.id)!);
    const phases = data.nodes.filter(n => n.kind === 'phase').reverse();
    for (const it of items.values()) {
      if (it.type !== 'text') continue;
      const mid = toLocal(source, center(it));
      const x = (mid.x - c.x) / scale + d.x, y = (mid.y - c.y) / scale + d.y;
      if (!lanes.some(l => y >= l.y && y <= l.y+l.h && Math.abs(x-l.x-l.w/2) <= it.w/(2*scale)+2)) continue;
      const bg = phases.find(n => {
        const b = boxes.get(n.id)!;
        return x >= b.x && x <= b.x+b.w && y >= b.y && y <= b.y+b.h && n.fill && n.fill !== 'none';
      });
      it.mk = bg?.fill?.slice(0,7) ?? '#ffffff';
      it.mo = 1;
    }
  }
  includeFlowchartLabels(items, links);
  if (data.heading?.text) {
    const { x, y, text } = data.heading, p = world(x, y);
    const title: Item = { ...common, id: uid(), type: 'text', text, fs: dimension(18 * scale), fw: 700,
      x: 0, y: 0, w: source.w, h: fs * 1.6, z: layer(), autoWidth: true };
    const measured = naturalTextSize(title);
    const w = fitDimension(measured.w), h = fitDimension(measured.h);
    items.set(title.id, { ...title, w, h, x: p.x - w/2, y: p.y - h/2 });
  }
  const parts = [...items.values()];
  if (parts[0].type === 'mind') {
    // Board measures mind nodes again on editing. Use its own branch spacing now.
    const positions = tidyBranches(parts[0].id,parts);
    for (const it of parts) Object.assign(it,positions.get(it.id));
  }
  if (data.sequence) markSequence(parts, new Set(data.nodes.filter(n => n.kind === 'lifeline').map(n => ids.get(n.id)!)));
  return { items: parts, links };
}

// Stage everything before the first Yjs write. A missing endpoint must never leave half a diagram.
export function replaceFlowchart(board: Board, source: Item, data: unknown) {
  const { items, links } = flowchartDraft(source, data);
  // Every replacement becomes a frame member. An unassigned member would appear on slide one.
  if (source.slideId) for (const it of items) it.slideId = source.slideId;
  const objects = items.filter(it => it.contourLinks && !it.joint && !it.autoWidth);
  if (!objects.length) objects.push(...items.filter(it => it.type === 'chart' || it.type === 'table'));
  if (!objects.length) objects.push(items[0]);
  const choose = (id: string) => {
    const peer = board.get(id);
    if (!peer) return objects[0].id;
    const p = center(peer);
    const distance = (it: Item) => Math.hypot(center(it).x - p.x, center(it).y - p.y);
    return objects.reduce((a, b) => distance(a) <= distance(b) ? a : b).id;
  };
  const outside = board.linkList().filter(l => l.from === source.id || l.to === source.id);
  const frames = board.list().filter(it => it.members?.includes(source.id));
  board.transact(() => {
    for (const l of outside) board.relink(l.id, {
      from: l.from === source.id ? choose(l.to) : l.from, to: l.to === source.id ? choose(l.from) : l.to,
    });
    for (const f of frames) board.update(f.id, { members: f.members!.flatMap(id => id === source.id ? items.map(i => i.id) : [id]) });
    board.remove([source.id]);
    for (const it of items) board.add(it);
    for (const l of links) board.addLink(l);
  });
  return [...items, ...links].map(i => i.id);
}

export function canConvertFlowchart(it: Item) {
  if (it.webObject?.kind !== 'mermaid' || !string(it.webObject.code) || !labOn('mermaid') || !labOn('flowchartObjects') || isLocked(it) ||
      it.host || it.joint || it.inDoc) return false;
  const header = it.webObject.code.trim().replace(/^---\s*\n[\s\S]*?\n---\s*\n/, '')
    .replace(/^(?:\s*%%[^\n]*\n)*/, '').trimStart();
  return /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gitGraph|gantt|pie|journey|c4-beta|C4(?:Context|Container|Component|Dynamic|Deployment)|mindmap|timeline|kanban|quadrantChart|xychart|radar|sankey|treemap|venn|ishikawa|block|architecture|requirementDiagram|packet|treeView|agentflow|swimlane|eventmodeling|usecase|cynefin|wardley|railroad|json|yaml|zenuml)\b/i.test(header);
}

const converting = new WeakSet<Editor>();
export async function convertFlowchart(editor: Editor, source: Item) {
  if (editor.looking || converting.has(editor) || !canConvertFlowchart(source) || source.webObject?.kind !== 'mermaid') return;
  converting.add(editor);
  const { board, canvas } = editor;
  const { code } = source.webObject;
  try {
    const { readFlowchart } = await import('./mermaidEngine');
    const data = await readFlowchart(code);
    const now = board.get(source.id);
    if (!canvas || editor.canvas !== canvas || editor.looking || editor.board !== board ||
        !now || !canConvertFlowchart(now) || now.webObject?.kind !== 'mermaid' || now.webObject.code !== code) return;
    const ids = replaceFlowchart(board, now, data);
    editor.setSelection(ids, false);
  } catch {
    window.dispatchEvent(new CustomEvent('planx:toast', { detail: {
      text: tr('Не удалось преобразовать диаграмму. Исходная диаграмма сохранена.'), bottom: true,
    } }));
  } finally { converting.delete(editor); }
}
