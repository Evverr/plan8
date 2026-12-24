import { zoomBoxHeld } from './zoomBox';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { uid } from '../model/types';
import { center, distToSegment, fromLocal, inkPoints, polyPoints, toLocal, type Point } from '../canvas/geometry';
import { eraserStyle } from '../editor/drawingSettings';
export { ERASER_SIZES, eraserStyle, setEraserStyle, subscribeEraser, type EraserStyle } from '../editor/drawingSettings';
import { isLocked, labOn } from './labs';
import { pageShown } from './docPage';
import { placedMarks, relativePoints } from './docMarks';
import { tidyDocObjects, withoutObject } from './docObjects';

/**
 * "Ластик кружком" (src/labs): the eraser takes off only what of a drawn line is under its circle (as
 * wide as set in the drawing panel), leaving the rest of it as lines of their own; or, set so, whole
 * lines it touches, as before.
 */
const side = (a: Point, b: Point, p: Point) =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/** A fast sweep can cross an edge with all four endpoints far from the crossing. */
function touches(a: Point, b: Point, c: Point, d: Point, r: number): boolean {
  return (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0)
    || distToSegment(a, c, d) <= r || distToSegment(b, c, d) <= r
    || distToSegment(c, a, b) <= r || distToSegment(d, a, b) <= r;
}

/** Undefined delegates to the ordinary eraser. A missed smart stroke must never be split. */
export function eraseSmart(ed: Editor, it: Item, start: Point, end: Point, radius: number): boolean | undefined {
  const ink = it.type === 'ink';
  // Before smartInk, simple pen paths and recognized segments, arcs and corners shared a format.
  const legacy = it.sharp && !it.ph && (it.pts?.length === 4 || it.pts?.length === 6);
  if (!it.smartShape && !(ink && (it.smartArrow || (it.smartInk ?? legacy)))) return undefined;
  if (it.host || isLocked(it) || ed.hidden().has(it.id)) return false;
  const a = toLocal(it, start), b = toLocal(it, end);
  const scale = ink ? it.w / (it.iw || it.w || 1) : 1;
  const r = radius + (it.sw ?? 2) * scale / 2;
  if (Math.min(a.x, b.x) > it.x + it.w + r || Math.max(a.x, b.x) < it.x - r
    || Math.min(a.y, b.y) > it.y + it.h + r || Math.max(a.y, b.y) < it.y - r) return false;
  if (it.type === 'ellipse') {
    const o = center(it);
    // Keep the chord error small relative to the eraser, even when zoomed in.
    const n = Math.min(1024, Math.max(24, Math.ceil(Math.PI * Math.sqrt(4 * Math.max(it.w, it.h) / r))));
    let prev = { x: o.x + it.w / 2, y: o.y };
    for (let i = 1; i <= n; i++) {
      const angle = 2 * Math.PI * i / n;
      const next = { x: o.x + Math.cos(angle) * it.w / 2, y: o.y + Math.sin(angle) * it.h / 2 };
      if (touches(a, b, prev, next, r)) return true;
      prev = next;
    }
    return false;
  }
  const pts = ink ? inkPoints(it) : polyPoints(it);
  if (pts.length === 1) return distToSegment(pts[0], a, b) <= r;
  return pts.some((p, i) => (i > 0 || !ink) && touches(a, b, pts[i ? i - 1 : pts.length - 1], p, r));
}

/** The line's points on the board (turned as it's turned), with more between them, `step` apart at most. */
function densePoints(it: Item, step: number): Point[] {
  return densify(inkPoints(it).map((p) => (it.rot ? fromLocal(it, p) : p)), step);
}

function densify(pts: Point[], step: number) {
  const out: Point[] = [];
  pts.forEach((p, i) => {
    const q = pts[i - 1];
    if (q) {
      const n = Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / step);
      for (let k = 1; k < n; k++) out.push({ x: q.x + ((p.x - q.x) * k) / n, y: q.y + ((p.y - q.y) * k) / n });
    }
    out.push(p);
  });
  return out;
}

/** Cut in current page coordinates, then put the remaining paths back into
 * their text or cell coordinate system. Do not change the underlying content. */
export function eraseDocMarks(ed: Editor, it: Item, a: Point, b: Point, r: number, whole: boolean) {
  if (!it.docMarks?.length || !labOn('docInk') || isLocked(it) || ed.hidden().has(it.id)
    || (it.inDoc && isLocked(ed.board.get(it.inDoc)))) return;
  if (Math.min(a.x, b.x) > it.x + it.w + r || Math.max(a.x, b.x) < it.x - r
    || Math.min(a.y, b.y) > it.y + it.h + r || Math.max(a.y, b.y) < it.y - r) return;
  const visible = it.type === 'page' ? pageShown(it) : 0;
  const gone = new Set<string>(), kept: typeof it.docMarks = [];
  for (const { pts, box, mark, page } of placedMarks(it)) {
    if (page !== visible || !pts.some((p, i) => touches(a, b, pts[i - 1] ?? p, p, r + mark.sw / 2))) {
      kept.push(mark);
      continue;
    }
    gone.add(mark.id);
    if (whole) continue;
    let path: Point[] = [];
    const keep = () => {
      if (path.length > 1) kept.push({ ...mark, pts: relativePoints(path, box) });
      path = [];
    };
    for (const p of densify(pts, Math.max(.5, r / 3))) {
      if (distToSegment(p, a, b) <= r + mark.sw / 2) keep();
      else path.push(p);
    }
    keep();
  }
  if (!gone.size) return;
  if (!whole) {
    ed.board.update(it.id, { docMarks: kept.length ? kept : undefined });
    return;
  }
  // A stroke crossing a table belongs to both it and its sheet. A duplicate
  // document may have the same stroke ids, so only visit this document.
  const docId = it.inDoc ?? it.id;
  ed.board.transact(() => {
    for (const owner of ed.board.list()) {
      if (!owner.docMarks?.length || (owner.id !== docId && owner.inDoc !== docId) || isLocked(owner)) continue;
      const docMarks = owner.docMarks.filter(m => !gone.has(m.id));
      if (docMarks.length !== owner.docMarks.length)
        ed.board.update(owner.id, { docMarks: docMarks.length ? docMarks : undefined });
    }
  });
}

/** Only touch the ink on the page in view. Its paragraph stays in place until
 * the last stroke is erased, so the user can rub out and redraw in one spot. */
export function eraseDocInk(ed: Editor, block: Item, a: Point, b: Point, r: number, whole: boolean) {
  const doc = block.inDoc && ed.board.get(block.inDoc);
  if (!doc || !block.docInk || !labOn('docInk') || isLocked(doc) || isLocked(block) || ed.hidden().has(block.id)) return;
  if (Math.min(a.x, b.x) > block.x + block.w + r || Math.max(a.x, b.x) < block.x - r
    || Math.min(a.y, b.y) > block.y + block.h + r || Math.max(a.y, b.y) < block.y - r) return;
  const docInk: typeof block.docInk = [];
  let changed = false;
  for (const stroke of block.docInk) {
    const item = { ...block, ...stroke }, path = inkPoints(item);
    if (!path.some((p, i) => touches(a, b, path[i - 1] ?? p, p, r + stroke.sw / 2))) {
      docInk.push(stroke);
      continue;
    }
    changed = true;
    if (whole) continue;
    let pts: number[] = [];
    const keep = () => {
      if (pts.length >= 4) docInk.push({ ...stroke, pts });
      pts = [];
    };
    for (const p of densePoints(item, Math.max(0.5, r / 3))) {
      if (distToSegment(p, a, b) <= r + stroke.sw / 2) keep();
      else pts.push(p.x - block.x, p.y - block.y);
    }
    keep();
  }
  if (!changed) return;
  if (docInk.length) {
    ed.board.update(block.id, { docInk });
    return;
  }
  ed.board.transact(() => {
    if (ed.docDrawingId === block.id) ed.docDrawingId = undefined;
    ed.board.update(doc.id, withoutObject({ text: doc.text ?? '', rs: doc.rs, links: doc.links }, block.id));
    ed.board.remove([block.id]);
  });
  // The usual document layout listener is suspended during an eraser gesture.
  if (ed.gesture) tidyDocObjects(ed.board);
}

/** The eraser moved from a to b: what of each drawn line its circle passes over goes; what's left of
 *  one is the lines between (each kept as the line was: colour, width, opacity). One undo step with
 *  the rest of the stroke (the gesture's). */
export function eraseArea(ed: Editor, a: Point, b: Point): void {
  const r = eraserStyle().size / 2 / ed.cam.z;
  const x1 = Math.min(a.x, b.x) - r, y1 = Math.min(a.y, b.y) - r, x2 = Math.max(a.x, b.x) + r, y2 = Math.max(a.y, b.y) + r;
  const gone: string[] = [], added: Item[] = [];
  for (const it of ed.board.list()) {
    if (it.docMarks) eraseDocMarks(ed, it, a, b, r, false);
    if (it.docInk) { eraseDocInk(ed, it, a, b, r, false); continue; }
    const hit = eraseSmart(ed, it, a, b, r);
    if (hit !== undefined) {
      if (hit) gone.push(it.id);
      continue;
    }
    if (it.type !== 'ink' || it.host || isLocked(it)) continue;
    const reach = Math.max(it.w, it.h);
    if (it.x - reach > x2 || it.x + it.w + reach < x1 || it.y - reach > y2 || it.y + it.h + reach < y1) continue;
    const pts = densePoints(it, Math.max(0.5, r / 3)), cut = pts.map((p) => distToSegment(p, a, b) <= r);
    if (!cut.includes(true)) continue;
    gone.push(it.id);
    const k = it.w / (it.iw || it.w || 1), sw = (it.sw ?? 2) * k;
    let run: Point[] = [];
    const keep = () => {
      if (run.length >= 2) {
        const xs = run.map((p) => p.x), ys = run.map((p) => p.y);
        const x = Math.floor(Math.min(...xs) - sw / 2), y = Math.floor(Math.min(...ys) - sw / 2);
        const w = Math.max(1, Math.ceil(Math.max(...xs) + sw / 2) - x), h = Math.max(1, Math.ceil(Math.max(...ys) + sw / 2) - y);
        const q = (v: number) => Math.round(v * 10) / 10;
        added.push({ ...it, id: uid(), x, y, w, h, iw: w, sw: q(sw), rot: undefined, rx: undefined, ph: undefined, bends: undefined, pts: run.flatMap((p) => [q(p.x - x), q(p.y - y)]) });
      }
      run = [];
    };
    pts.forEach((p, i) => { if (cut[i]) keep(); else run.push(p); });
    keep();
  }
  if (!gone.length) return;
  ed.board.transact(() => {
    ed.board.remove(gone);
    added.forEach((it) => ed.board.add(it));
  });
}

/** The eraser's circle around the pointer, while it's the tool. */
export function drawEraser(ctx: CanvasRenderingContext2D, ed: Editor): void {
  const at = ed.pointerAt;
  // (Z held, the pointer's for zooming: see zoomBox.ts.)
  const style = eraserStyle();
  if (ed.tool !== 'eraser' || !at || style.whole || zoomBoxHeld()) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(at.x, at.y, style.size / 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, .45)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, .45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}
