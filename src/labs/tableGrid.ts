import { colsOf, rowsOf } from '../model/table';
import type { Item, Side } from '../model/types';

export type GridAxis = 'vertical' | 'horizontal';
type Line = { color?: string; opacity?: number };
type Edges = Partial<Record<Side, Line>>;
type Cell = NonNullable<Item['cellFmt']>[number];
const edges = (cell: Cell | undefined) => cell?.edges as Edges | undefined;
const sides = { vertical: ['left', 'right'], horizontal: ['top', 'bottom'] } as const;
const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;

function neighbour(i: number, side: Side, n: number, size: number) {
  if (side === 'left') return i % n ? i - 1 : -1;
  if (side === 'right') return (i + 1) % n ? i + 1 : -1;
  if (side === 'top') return i >= n ? i - n : -1;
  return i + n < size ? i + n : -1;
}

function base(it: Item, axis: GridAxis, outside: boolean): Required<Line> {
  // Older tables use the horizontal stroke for the entire perimeter.
  const vertical = axis === 'vertical';
  const color = vertical ? (outside ? it.tableSides?.color : it.vc) : undefined;
  const opacity = vertical ? (outside ? it.tableSides?.opacity : it.vo) : undefined;
  return { color: color ?? it.sc ?? '', opacity: opacity ?? it.so ?? 1 };
}

function visitCells(it: Item, cells: number[], axis: GridAxis, fn: (i: number, side: Side, other: number) => void) {
  const n = colsOf(it).length, size = n * rowsOf(it).length, picked = new Set(cells);
  for (const i of picked) {
    if (i < 0 || i >= size) continue;
    for (const side of sides[axis]) {
      const other = neighbour(i, side, n, size);
      if (other < i && picked.has(other)) continue;
      fn(i, side, other);
    }
  }
}

function edgeAt(fmt: Item['cellFmt'], i: number, side: Side, other: number) {
  return edges(fmt?.[i])?.[side] ?? edges(fmt?.[other])?.[opposite[side]];
}

function setEdge(fmt: NonNullable<Item['cellFmt']>, i: number, side: Side, line?: Line) {
  const cell = { ...fmt[i] }, next = { ...edges(cell) };
  if (line && Object.keys(line).length) next[side] = line;
  else delete next[side];
  if (Object.keys(next).length) cell.edges = next;
  else delete cell.edges;
  fmt[i] = Object.keys(cell).length ? cell : null;
}

/** Include shared borders even when the neighbouring cell owns the stroke. */
export function cellEdges(it: Item, i: number): Edges {
  const n = colsOf(it).length, size = n * rowsOf(it).length, result: Edges = {};
  for (const axis of ['horizontal', 'vertical'] as const) for (const side of sides[axis]) {
    const other = neighbour(i, side, n, size);
    result[side] = { ...base(it, axis, other < 0), ...edgeAt(it.cellFmt, i, side, other) };
  }
  return result;
}

/** Work on a fresh formatting array, storing shared edges only once. */
export function pasteCellEdges(it: Item, fmt: NonNullable<Item['cellFmt']>, i: number, border: Edges) {
  const n = colsOf(it).length;
  for (const axis of ['horizontal', 'vertical'] as const) for (const side of sides[axis]) {
    const other = neighbour(i, side, n, fmt.length), line = border[side];
    if (edges(fmt[other])?.[opposite[side]]) setEdge(fmt, other, opposite[side]);
    const fallback = base(it, axis, other < 0);
    if (line && (line.color !== fallback.color || line.opacity !== fallback.opacity)) {
      setEdge(fmt, i, side, { color: line.color, opacity: line.opacity });
    }
  }
}

/** A shared edge is stored once, on the side that was painted. Painting from the other
 * side replaces it, so there is no second stroke underneath a translucent or hidden line. */
export function withGridStyle(it: Item, cells: number[], axis: GridAxis, style: Line): Partial<Item> {
  const fmt = it.cellFmt?.slice() ?? [];
  const patch: Partial<Item> = {};
  if (cells.length) {
    visitCells(it, cells, axis, (i, side, other) => {
      const previous = edgeAt(fmt, i, side, other);
      if (edges(fmt[other])?.[opposite[side]]) setEdge(fmt, other, opposite[side]);
      setEdge(fmt, i, side, { ...previous, ...style });
    });
    // No sparse arrays in the shared document.
    for (let i = 0; i < fmt.length; i++) fmt[i] ??= null;
  } else {
    const vertical = axis === 'vertical', outer = { ...it.tableSides };
    if (style.color !== undefined) {
      if (!vertical) patch.sc = style.color;
      patch.vc = vertical ? style.color : it.vc ?? it.sc ?? '';
      outer.color = vertical ? style.color : outer.color ?? it.sc ?? '';
    }
    if (style.opacity !== undefined) {
      if (!vertical) patch.so = style.opacity;
      patch.vo = vertical ? style.opacity : it.vo ?? it.so ?? 1;
      outer.opacity = vertical ? style.opacity : outer.opacity ?? it.so ?? 1;
    }
    patch.tableSides = outer;
    // Changing one property preserves per-edge overrides of the other.
    fmt.forEach((cell, i) => {
      const own = edges(cell);
      if (!own) return;
      for (const side of sides[axis]) {
        if (!own[side]) continue;
        const next = { ...own[side] };
        if (style.color !== undefined) delete next.color;
        if (style.opacity !== undefined) delete next.opacity;
        setEdge(fmt, i, side, next);
      }
    });
  }
  if (cells.length || fmt.some((cell, i) => cell !== it.cellFmt?.[i])) patch.cellFmt = fmt.some(Boolean) ? fmt : undefined;
  return patch;
}

/** A missing value means that the selection contains more than one colour or opacity. */
export function tablePaint(items: Item[], cells: number[], target: GridAxis | 'fill'): Line & { faintInk?: boolean } {
  let first = true, faintInk = target !== 'fill';
  const result: Line = {};
  const collect = (color: string, opacity: number) => {
    // The initial black grid uses very low opacity. A new swatch at 4% would be almost invisible.
    if (color !== 'ink' || (opacity !== 0.04 && opacity !== 0.08)) faintInk = false;
    if (first) { result.color = color; result.opacity = opacity; first = false; }
    else {
      if (result.color !== color) delete result.color;
      if (result.opacity !== opacity) delete result.opacity;
    }
  };
  for (const it of items) {
    if (target === 'fill') {
      const size = colsOf(it).length * rowsOf(it).length;
      for (let k = 0; k < (cells.length || size); k++) {
        const cell = it.cellFmt?.[cells.length ? cells[k] : k];
        collect(typeof cell?.bg === 'string' ? cell.bg : 'none', typeof cell?.bgo === 'number' ? cell.bgo : 1);
      }
    } else if (cells.length) {
      visitCells(it, cells, target, (i, side, other) => {
        const line = edgeAt(it.cellFmt, i, side, other), fallback = base(it, target, other < 0);
        collect(line?.color ?? fallback.color, line?.opacity ?? fallback.opacity);
      });
    } else {
      for (const run of gridRuns(it)) if (run.axis === target) collect(run.color, run.opacity);
    }
  }
  return !first && faintInk ? { ...result, faintInk: true } : result;
}

export interface GridRun extends Required<Line> {
  axis: GridAxis;
  outside: boolean;
  at: number;
  start: number;
  end: number;
}

// Compute positions once per row/column. Merge matching consecutive segments so there
// are no seams at crossings. Tables without local borders take one pass per axis.
const hasBorders = new WeakMap<NonNullable<Item['cellFmt']>, boolean>();
export function gridRuns(it: Item): GridRun[] {
  const cols = colsOf(it), rows = rowsOf(it), n = cols.length, fmt = it.cellFmt;
  if (fmt && !hasBorders.has(fmt)) hasBorders.set(fmt, fmt.some(cell => !!cell?.edges));
  const split = fmt && hasBorders.get(fmt);
  const runs: GridRun[] = [];
  for (const axis of ['vertical', 'horizontal'] as const) {
    const vertical = axis === 'vertical', across = vertical ? cols : rows, along = vertical ? rows : cols;
    const [before, after] = sides[axis];
    let at = 0;
    for (let j = 0; j <= across.length; j++) {
      const last = j === across.length, outside = j === 0 || last, fallback = base(it, axis, outside);
      if (!split) runs.push({ axis, outside, at, start: 0, end: vertical ? it.h : it.w, ...fallback });
      else {
        let start = 0, run: GridRun | undefined;
        for (let k = 0; k < along.length; k++) {
          const index = vertical ? k * n + j : j * n + k, prev = index - (vertical ? 1 : n);
          const line = edgeAt(fmt, last ? prev : index, last ? after : before, outside ? -1 : prev);
          const color = line?.color ?? fallback.color, opacity = line?.opacity ?? fallback.opacity;
          const end = start + along[k];
          if (run && run.color === color && run.opacity === opacity) run.end = end;
          else { run = { axis, outside, at, start, end, color, opacity }; runs.push(run); }
          start = end;
        }
      }
      at += across[j] ?? 0;
    }
  }
  return runs;
}

// Each outer side owns half of the rounded corner. Canvas and PDF use the same path.
export function gridPath(run: GridRun, x: number, y: number, w: number, h: number, radius: number) {
  const vertical = run.axis === 'vertical', length = vertical ? h : w;
  const { at, start, end } = run, dir = at === 0 ? 1 : -1;
  const point = (u: number, v = 0) => vertical ? [x + at + dir * v, y + u] : [x + u, y + at + dir * v];
  const r = run.outside ? radius : 0, d = r * (1 - Math.SQRT1_2), k = r * (4 / 3) * Math.tan(Math.PI / 16), a = k * Math.SQRT1_2;
  const path: number[][] = [];
  if (r && start === 0) path.push(point(d, d), [...point(d + a, d - a), ...point(r - k), ...point(r)]);
  else path.push(point(start));
  if (r && end >= length - 0.001) path.push(point(length - r), [...point(length - r + k), ...point(length - d - a, d - a), ...point(length - d, d)]);
  else path.push(point(end));
  return path;
}
