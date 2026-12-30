import { fromLocal, inkNodes, linkShape, shapeLineTurns, type Point } from '../canvas/geometry';
import { paintLineHandle, strokeLineHandle } from '../canvas/renderer';
import type { Editor } from '../editor/editor';
import type { LineCorners } from '../model/types';
import { isLocked, labOn } from './labs';
import { cornerLimit, cornerSizes } from './lineCorners';

interface Corner {
  index: number;
  radius: number;
  limit: number;
  commonLimit: number;
  axis: Point;
  travel: number;
  arc: Point;
  handle: Point;
}
export interface LineCornerDrag {
  type: 'lineCorner';
  id: string;
  ink: boolean;
  corner: Corner;
  start: Point;
  together: boolean;
  last?: Point;
  beforeTogether?: LineCorners;
}

const arcTravel = Math.SQRT2 - 1;
export function cornerHandles(pts: Point[], line: LineCorners, zoom: number): Corner[] {
  const { legs, radii } = cornerSizes(pts, line);
  const handles: Corner[] = [];
  for (let i = 0; i < radii.length; i++) {
    const a = pts[i], p = pts[i+1], b = pts[i+2];
    if (!legs[i] || !legs[i+1]) continue;
    const dx = (a.x-p.x)/legs[i] + (b.x-p.x)/legs[i+1];
    const dy = (a.y-p.y)/legs[i] + (b.y-p.y)/legs[i+1];
    if (Math.abs(Math.hypot(dx, dy) - Math.SQRT2) > .01) continue;
    const axis = { x: dx * Math.SQRT1_2, y: dy * Math.SQRT1_2 };
    const at = (d: number) => ({ x: p.x + d * axis.x, y: p.y + d * axis.y });
    const radius = radii[i], short = Math.min(legs[i], legs[i+1]) * zoom;
    // Like the crop control, sit at the centre of the arc. At a U-turn the
    // centres can coincide, so instead follow the middle of each separate arc.
    const returns = (q: Point, end: Point, prev: Point) =>
      (q.x - end.x) * (p.x - prev.x) + (q.y - end.y) * (p.y - prev.y) < 0;
    const loop = (i > 0 && returns(pts[i-1], a, b)) || (i+3 < pts.length && returns(pts[i+3], b, a));
    const travel = loop || short < 64 ? arcTravel : Math.SQRT2;
    const offset = Math.max(0, 18 - short * .35);
    const handle = at(radius * travel - offset / zoom);
    handles.push({ index: i, radius, axis, travel, arc: at(radius * arcTravel), handle,
      limit: cornerLimit(legs, radii, i, false), commonLimit: cornerLimit(legs, radii, i, true) });
  }
  return handles;
}

function selectedCorners(ed: Editor) {
  if (ed.selection.size !== 1 || ed.tool !== 'select' || ed.editingId || ed.pickForLink || !labOn('lineCorners')) return;
  const id = [...ed.selection][0], item = ed.board.get(id);
  if (item) {
    if (!item.shapeLine || item.inkStyle !== 'elbow' || item.host || item.inst || isLocked(item)) return;
    const nodes = inkNodes(item);
    if (nodes.length !== 2) return;
    const pts = shapeLineTurns(nodes[0].p, nodes[1].p).map(p => fromLocal(item, p));
    return { id, ink: true, handles: cornerHandles(pts, item, ed.cam.z) };
  }
  const link = ed.board.getLink(id);
  if (link?.style !== 'elbow' || (link.mind && isLocked(ed.board.get(link.mind)))) return;
  const shape = linkShape(link, key => ed.board.get(key));
  if (shape) return { id, ink: false, handles: cornerHandles(shape.pts, link, ed.cam.z) };
}

export function drawLineCorners(ctx: CanvasRenderingContext2D, ed: Editor) {
  const selected = selectedCorners(ed);
  if (!selected?.handles.length) return;
  const theme = ed.canvasTheme;
  ctx.save();
  ctx.setLineDash([]);
  for (const corner of selected.handles) {
    const p = ed.toScreen(corner.handle), arc = ed.toScreen(corner.arc);
    const active = ed.gesture?.type === 'lineCorner' && (ed.gesture.together || ed.gesture.corner.index === corner.index);
    if (corner.travel === arcTravel && Math.hypot(p.x - arc.x, p.y - arc.y) > 6) {
      ctx.beginPath();
      ctx.moveTo(arc.x, arc.y);
      ctx.lineTo(p.x, p.y);
      ctx.lineWidth = 1;
      strokeLineHandle(ctx);
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, 2 * Math.PI);
    ctx.lineWidth = 1.5;
    paintLineHandle(ctx, theme, active);
  }
  ctx.restore();
}

export function lineCornerAt(ed: Editor, start: Point, together = false): LineCornerDrag | undefined {
  const selected = selectedCorners(ed);
  if (!selected) return;
  let nearest: Corner | undefined, distance = ed.reach(10);
  for (const corner of selected.handles) {
    const d = Math.hypot(corner.handle.x - start.x, corner.handle.y - start.y);
    if (d < distance) { nearest = corner; distance = d; }
  }
  if (nearest) return { type: 'lineCorner', id: selected.id, ink: selected.ink, corner: nearest, start, together };
}

export function moveLineCorner(ed: Editor, drag: LineCornerDrag, p: Point, together = drag.together) {
  const { id, corner, start, ink } = drag;
  drag.together = together;
  const delta = (p.x - start.x) * corner.axis.x + (p.y - start.y) * corner.axis.y;
  if (!drag.last && Math.abs(delta) * ed.cam.z < 1.5) return;
  const line = ink ? ed.board.get(id) : ed.board.getLink(id);
  if (!line) return;
  drag.last = p;
  const max = together ? corner.commonLimit : corner.limit;
  const radius = Math.min(max, Math.max(0, Math.round((corner.radius + delta / corner.travel) * 10) / 10));
  const patch: LineCorners = {};
  if (together) {
    drag.beforeTogether ??= { elbowRadius: line.elbowRadius, elbowCorners: line.elbowCorners };
    patch.elbowRadius = radius === max ? 'max' : radius;
    patch.elbowCorners = undefined;
  } else {
    // Releasing Command restores the other bends while this handle stays under the pointer.
    const local = [...((drag.beforeTogether ?? line).elbowCorners ?? [])];
    if (drag.beforeTogether) {
      patch.elbowRadius = drag.beforeTogether.elbowRadius;
      drag.beforeTogether = undefined;
    }
    while (local.length <= corner.index) local.push(null);
    local[corner.index] = radius;
    patch.elbowCorners = local;
  }
  if (ink) ed.board.update(id, patch);
  else ed.board.updateLink(id, patch);
}
