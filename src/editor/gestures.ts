import { contourAt, contourFromSide, contourPort, fixedContourPins, nearContour, pinBeforeMove, usesContour } from '../labs/contourLinks';
import { clampCardGrowth } from '../model/components';
import { selectableComments } from '../labs/comments';
import { lassoPreview } from '../labs/lasso';
import { puffAt } from '../labs/tableMove';
import { explainColumnMove, sequenceColumns } from '../labs/sequence';
import { requestWebObject } from '../labs/embed';
import { editOpinion, releaseOpinion, type OpinionDrag } from '../labs/opinion';
import { todoLayout, todoHeight, todoBase, trackTodo, stopTodoPeek, releaseTodo, type TodoDrag } from '../labs/todo';
import { cardEndpoint, draggedLink } from './cardLinks';
import type { Item, Link, Side } from '../model/types';
import { specialShapeSize, DEFAULTS, isOrdinaryFrame, isShape, kanbanOf, ROTATABLE, uid } from '../model/types';
import type { PathNode, Point, Rect } from '../canvas/geometry';
import { smartFrame, resizeSmartEllipse, fromLocal, frameMemberIds, arrowPoints, inkNodes, inkPoints, anchorAt, angleOf, boxOf, center, hitItem, instanceBounds, linkBox, linkShape, linkTrack, movedStretch, pathCrosses, nearestSide, nearInk, normRect, pointInPolygon, pointInRect, rectContains, rectsIntersect, resizedFrom, toLocal, turn } from '../canvas/geometry';
import { FREE_TEXT, itemTextHeight, mindSize } from '../canvas/text';
import { setSubDrag, subDropAt, TASK_MIN_W, taskPartAt, taskSize } from '../canvas/task';
import { freshTask, moveSub, toggleSub } from '../model/task';
import { pressTask, taskFieldAt } from './tasks';
import { cellAt, MIN_COL, MIN_ROW, movedLines, freshTable, withScale, type TableLine } from '../model/table';
import { snapToGuides, type Guide } from '../canvas/guides';
import { shapeStyle } from './shapeStyle';
import { activePresentation } from '../labs/presentation';
import { canMoveTo, foldedWays, folding, mindWay, mindRoot, mindLevelGap, mindWays, moveBranch, nearestFamily, type Way } from '../model/mind';
import { pinchZoom } from './camera';
import { zoomToBox } from '../labs/zoomBox';
import { copiedByBall, tabAnchor } from '../labs/sideTabs';
import { showGrips } from '../labs/tableMove';
import { pullOut, slideInsert } from '../labs/linkJoint';
import { moveLineCorner, type LineCornerDrag } from '../labs/lineCornerHandles';
import { relinkTips } from '../labs/lineTips';
import { noteMindMoved } from '../labs/tidyMind';
import { rotateCursor } from './cursors';
import { MIND_TOPIC, type PenTool } from './tools';
import { clickTypes, isStraightShapeLine, onMindText, textExpansionAt, updateCursor } from './hover';
import type { Editor } from './editor';
import { offlineApp } from '../offline';
import { type NativePen, nativePenPoints, releaseNativePen, samePenView } from '../labs/nativePen';
import { appendStylusPoint } from './stylusInk';
import { heldInPlace, isLocked, labOn } from '../labs/labs';
import { moveInkSpace, finishInkSpace, type InkSpace } from '../labs/docInkSpace';
import { appendDocInk, resumeDrawingAt } from '../labs/docInk';
import { dropDocObjects, fitFormula, roomFor } from '../labs/docObjects';
import { addPad, padStart, tearOff } from '../labs/stickyPad';
import { aboveText, belowText } from '../labs/docPage';
import { marginClick, marginDouble, marginSide } from '../labs/pageSwipe';
import { columnAt, dropTarget, moveStage, tidyKanbans } from '../labs/kanban';
import { HEADER_MIN_W, headerHeight, headerPartAt, pickedTies } from '../labs/header';
import { POLL_MIN_W, pollLayout } from '../labs/poll';
import { addCodeAt } from '../labs/codeBlock';
import { onCodeText } from '../labs/codeBlock';
import { toggleHits } from '../model/selection';
import { levelIn, withGroups } from '../labs/groups';
import { eraseArea, eraseDocMarks, eraseDocInk, eraserStyle, eraseSmart } from '../labs/eraseArea';
import { moveFeedback, placeFeedback, tapFeedbackCard, type FeedbackDrag } from '../labs/feedbackArrow';
import { cancelNib, nibDrag, nibRelease } from '../labs/nib';
import type { InkStroke } from '../canvas/renderer';
import { gridKind } from '../labs/boardGrid';
import { headWings, matchesHead, recognizeLoop, recognizeStroke, snapSides, type SmartShape } from './smartDraw';
import { nodesOf, editablePath, moveNode, penWidth, resizePenPath, stretchSegment, shapedBy, startNodeEdit } from '../labs/paths';
import { openDoc } from '../labs/docx';
import { openSwap, swapKind } from '../labs/swap';
import { openUrl } from '../labs/itemLink';
import { pushedBelow } from '../labs/textPush';
import { dayKey, dayOf, halfDay, TL_LEAST, TL_MOST, TL_PAD, TL_PULL, TL_STEPS, tlDays, tlStart } from '../canvas/timeline';
import { under } from '../labs/clickThrough';
import { clampFrameResize, overlapsFrame } from './frames';

/** What a press on the board has started, followed till it's let go. */
export type Gesture =
  | { type: 'pan'; sx: number; sy: number; cx: number; cy: number; tap?: boolean; moved?: boolean; lockOnClick?: string; deferredMenu?: () => void;
      ring?: { id: string; way: Way; key: string; fold: boolean } }
  | { type: 'pinch'; d0: number; z0: number; anchor: Point }
  | { type: 'drag'; smartClick?: Point; headTrace?: Point[]; start: Point; orig: Map<string, Point>; moved: boolean; id: string; dbl: boolean; fresh?: boolean; was?: string[]; sub?: number; subTo?: number; pulled?: boolean; guides?: Guide[]; cell?: boolean; pickChild?: boolean; again?: boolean; vias?: Map<string, Point[]>; url?: string; tap?: Point; mindTo?: string | null; mindWay?: Way; ringFold?: Way; torn?: string;
      switchCard?: boolean;
      /** A link inside a component owns a click. Only a drag selects the object under it. */
      linkSource?: string;
      columns?: boolean;
      blockedVertical?: boolean;
      /** The stationary drop zones at the start of this drag, before any children move. */
      componentBoxes?: Map<string, Rect>;
      componentPreview?: Map<string, Rect>;
      memberOf?: Map<string, string>;
      /** A table in a document's text, not picked, dragged: the whole document going with it (see press.ts). */
      whole?: boolean; parentPress?: boolean; frameTitle?: boolean; pageMargin?: -1 | 0 | 1; pageDouble?: number }
  /** (`scale`: a timeline stretched by its right side or corner with Cmd, its step as it goes: what was on it as it was.) */
  | { type: 'expandText'; id: string }
  | { type: 'resize'; id: string; start: Point; orig: Item; box?: Rect; only?: 'w' | 'h' | 'l' | 't' | 'tl' | 'tr' | 'bl'; scale?: Item[] }
  | { type: 'rotate'; smart?: boolean; id: string; c: Point; a0: number; rot0: number; held: Array<{ id: string; c: Point; rot0: number }> }
  | { type: 'create'; id: string; origin: Point; last?: Point }
  | { type: 'tab'; id: string; side: Side; start: Point; fromContour?: Link['fromContour']; expandOnly?: boolean }
  | { type: 'padTear'; id: string; start: Point; moved: boolean }
  | { type: 'place'; at: Point; tool: 'sticky' | 'pad' | 'text' | 'task' | 'table' | 'mind' | 'timeline' | 'form' | 'poll' | 'embed' | 'presentation' | 'mermaid' | 'opinion' | 'todo' | 'kanban' | 'calendar' | 'header' | 'page' | 'code'; to?: Point }
  /** «Канбан»: a stage's pill pressed (`i` where its column is now), dragged along the header. */
  | OpinionDrag
  | TodoDrag
  | { type: 'stageDrag'; id: string; i: number; start: Point; moved: boolean }
  | { type: 'newCard'; id: string; column?: number }
  | { type: 'tableLine'; id: string; start: Point; lines: TableLine[]; cols0: number[]; rows0: number[] }
  | { type: 'link'; box?: boolean; from: string; fromSide: Side | null; fromContour?: Link['fromContour']; to: Point; target: string | null; free?: boolean }
  | { type: 'relink'; box?: boolean; id: string; from: Point; to: Point; target: string | null; free?: boolean; away?: boolean; body?: boolean; going?: boolean; fixed?: Point;
      /** Its start's taken, not its end: let go on another item, it turns round, its arrow going there. */
      start?: boolean }
  | { type: 'linkNode'; id: string; node: number; via: Point[]; add?: boolean }
  | LineCornerDrag
  | { type: 'linkStretch'; id: string; k: number; pts: Point[]; start: Point; moved?: boolean }
  | { type: 'mindMove'; id: string; from: Point; to: Point; target: string | null }
  | { type: 'lasso'; points: Point[]; tip?: Point; addOnly: boolean }
  | { type: 'marquee'; start: Point; base: Set<string>; basePins?: Set<string>; rect: Rect | null; zoom?: boolean; preview?: boolean; transitionStart?: number;
      component?: string; within?: ReadonlySet<string>; lockOnClick?: string }
  | InkSpace
  | { type: 'draw'; tool: PenTool; highlightDoc?: string; smart?: boolean; head?: boolean; shaft?: string; filtered?: Point; previousSample?: Point; native?: NativePen; pts: Point[]; end?: Point; line?: Point[] }
  | { type: 'erase'; last: Point; pendingTouch?: boolean }
  // "Перо" (src/labs): a corner being pressed (its handles dragged out); a node of a path being changed.
  | FeedbackDrag
  | { type: 'nib' }
  | { type: 'pathNode'; smartClick?: Point; id: string; index: number; part: 'p' | 'i' | 'o' | 'bend' | 'edge'; start: Point; nodes: PathNode[]; original?: Item; guides?: Guide[];
      /** Last endpoint reached while scaling the whole arrow, in board coordinates. */
      lastScaledEnd?: Point };

/** How near (in screen pixels) an edge or middle has to come to another's to line up with it. */
const GUIDE_SNAP = 6;
/** «Направляющие по близким объектам» (src/labs): how near another must be (the gap between them, in
 *  screen pixels) for what's dragged to line up with it. */
const NEAR_GUIDES = 200;
/** How close to a square angle (in degrees) a turn sticks to it. */
const ROTATE_SNAP = 3;
/** What's resized to whole and half days on a timeline. */
const SNAPS_TO_DAYS = new Set(['task', 'sticky', 'rect', 'ellipse', 'polygon']);
/** «Угловые линии на таймлайне» (src/labs): moved, the right-angled lines between what's on a timeline
 *  (out of the right side, as they're made there) go into the other's left side if it starts after this
 *  one does, else round into its right side. (Not those with bends of their own, or led to a place on a side.) */
function timelineSides(ed: Editor, moved: string[]): void {
  if (!labOn('tlLinks')) return;
  const board = ed.board, ids = new Set(moved);
  for (const l of board.linkList()) {
    if ((!ids.has(l.from) && !ids.has(l.to)) || l.style !== 'elbow' || l.fromSide !== 'right' || (l.toSide !== 'left' && l.toSide !== 'right') || l.via?.length || l.toAt !== undefined) continue;
    const a = board.get(l.from), b = board.get(l.to);
    if (!a || !b || !timelineOf(ed, a) || !timelineOf(ed, b)) continue;
    const side = b.x >= a.x ? 'left' : 'right';
    if (side !== l.toSide) board.updateLink(l.id, { toSide: side });
  }
}

// In a frame or on a background rectangle, compare the two edges in board units.
// Timelines, kanbans and calendars keep their 40 screen-pixel reach.
function heldNear(ed: Editor, t: Item | null | undefined, w: Point, from?: string): Item | null | undefined {
  t = cardEndpoint(ed.board, t);
  if (!t) return t;
  const background = t.type === 'rect' && isShape(t) && !t.host;
  if (!background && !t.calendar && t.type !== 'frame') return t;
  const nearest = background || isOrdinaryFrame(t);
  const items = ed.shown(), p = nearest ? toLocal(t, w) : w;
  let distance = nearest ? Math.min(p.x - t.x, t.x + t.w - p.x, p.y - t.y, t.y + t.h - p.y) : 40 / ed.cam.z;
  if (distance <= 0) return t;
  // A rectangle has no members. Only objects drawn above it can compete with its edges.
  const above = background || t.calendar;
  const start = above ? items.findIndex(o => o.id === t.id) + 1 : 0;
  const members = above ? null : new Set(frameMemberIds(t, items));
  const bounds = boxOf(t);
  let best: Item | undefined;
  for (let i = items.length - 1; i >= start; i--) {
    const o = items[i];
    if (o.host || o.calendar || (members && !members.has(o.id))) continue;
    if (!background && o.id === from) continue;
    if ((nearest || t.calendar) && (o.tie || o.pt || !rectsIntersect(bounds, boxOf(o)))) continue;
    const b = nearest ? o : boxOf(o), q = nearest ? toLocal(o, w) : w;
    const dx = Math.max(b.x - q.x, 0, q.x - b.x - b.w), dy = Math.max(b.y - q.y, 0, q.y - b.y - b.h);
    const d = Math.hypot(dx, dy);
    if (d < distance) { distance = d; best = o; }
  }
  // Leaving the source, keep the end free until the background is actually nearer.
  if (best && best.id === from) return null;
  return best ?? (t.calendar ? null : t);
}

/** What holds the item `id`: a kanban («Канбан», src/labs) it's a card of, a timeline it's on, a frame it's
 *  in, the document it's put in the text of («Таблица в документе»). No line from it goes to its edge (one
 *  from anything else does, as to what's on it). */
const ownKanban = (t: Item, id: string | undefined, get?: (id: string) => Item | undefined): boolean =>
  !!id && ((!!(t.kb || t.tl || t.type === 'frame') && !!t.members?.includes(id)) || (!!get && get(id)?.inDoc === t.id));

function timelineOf(ed: Editor, it: Item): Item | undefined {
  const all = ed.shown(), c = { x: it.x + it.w / 2, y: it.y + it.h / 2 };
  return all.find((t) => t.tl && t.members?.includes(it.id)) ?? all.find((t) => t.tl && pointInRect(c, t));
}

function includeContent(frame: Rect, c: Rect): Rect {
  const x = Math.min(frame.x, c.x), y = Math.min(frame.y, c.y);
  return { x, y, w: Math.max(frame.x + frame.w, c.x + c.w) - x, h: Math.max(frame.y + frame.h, c.y + c.h) - y };
}

/** Normally the frame hugs its moving children. Freeze its original drop zone only
 *  while Command/Ctrl is held. Manually sized frames keep their existing margins. */
export function previewComponentDrag(ed: Editor, g: Extract<Gesture, {type:'drag'}>, detach: boolean): void {
  if (!g.memberOf || !g.componentBoxes) return;
  g.componentPreview = detach ? g.componentBoxes : undefined;
  if (detach) return;
  for (const id of new Set(g.memberOf.values())) {
    const f = ed.board.get(id);
    if (!f?.air) continue;
    const box = g.componentBoxes.get(id)!;
    const next = includeContent(box, instanceBounds({ ...f, air: undefined }, ed.board.list()));
    if (next.w > box.w || next.h > box.h) (g.componentPreview ??= new Map()).set(id, next);
  }
}
export function updateMindTarget(ed: Editor, g: Extract<Gesture, {type:'drag'}>, enabled: boolean): void {
  const board = ed.board, lead = board.get(g.id);
  if (!g.moved || lead?.type !== 'mind' || !lead.parent) return;
  let target: string | null = null;
  if ((enabled || g.ringFold) && ed.selection.size === 1) {
    const up = board.get(lead.parent), origin = g.orig.get(g.id), root = mindRoot(lead, k => board.get(k));
    if (up && origin) g.mindWay ??= mindWay({ ...lead, ...origin }, up);
    const way = g.mindWay === 'up' || g.mindWay === 'down' ? g.mindWay : lead.x + lead.w / 2 < root.x + root.w / 2 ? 'left' : 'right';
    target = nearestFamily(g.id, board.list(), way);
  }
  if (target !== g.mindTo) { g.mindTo = target; ed.requestRender(); }
}

/** Movement, modifier changes at rest and release must agree on the same attachment. */
export function updateLineTarget(ed: Editor, g: Extract<Gesture, { type: 'link' | 'relink' }>, mod: boolean, to?: Point, box = !!g.box): void {
  const free = !!mod && labOn('lineEnd');
  if (!to && free === !!g.free && box === !!g.box) return;
  g.box = box;
  if (to) g.to = to;
  g.free = free;
  g.target = null;
  if (free) return;
  const board = ed.board, w = g.to;
  const link = g.type === 'relink' ? draggedLink(board, g.id) : undefined;
  const other = g.type === 'link' ? g.from : g.start ? link?.to : link?.from;
  const items = ed.shown();
  const under = nearContour(items, hitItem(items, w, ed.cam.z), w, ed.cam.z, box, other);
  const hit = heldNear(ed, under, w, other);
  // New lines attach to the instance. Moving an existing line back to its source removes it.
  const t = g.type === 'link' && hit?.host ? board.get(hit.host) : hit;
  if (g.type === 'relink') {
    const held = g.start ? link?.from : link?.to;
    const far = Math.hypot(w.x - g.from.x, w.y - g.from.y) * ed.cam.z > 12;
    if (t?.id !== held && far) g.away = true;
    // A small movement along a shape is enough to adjust the pin. Keep the release
    // tolerance for empty space and objects without a draggable contour.
    if (!g.away && !far && !(t && t.id === held && usesContour(t))) return;
    if (t?.id === other && t?.id === held) return;
  } else if (t?.id === other) return;
  if (t && !t.tie && !ownKanban(t, other, k => board.get(k))) g.target = t.id;
}

// Project onto the nearest of the four axes, keeping the freehand path for Shift release.
export function inkLine(start: Point, end: Point): Point[] {
  const dx = end.x - start.x, dy = end.y - start.y;
  const threshold = Math.SQRT2 - 1;
  if (Math.abs(dy) <= Math.abs(dx) * threshold) return [start, { x: end.x, y: start.y }];
  if (Math.abs(dx) <= Math.abs(dy) * threshold) return [start, { x: start.x, y: end.y }];
  const d = (Math.abs(dx) + Math.abs(dy)) / 2;
  return [start, { x: start.x + Math.sign(dx) * d, y: start.y + Math.sign(dy) * d }];
}

/** The pointer moved to `sp` on screen (`w` on the board) with the gesture going on. */
export function moveGesture(ed: Editor, g: Gesture, e: PointerEvent, sp: Point, w: Point): void {
  const board = ed.board;
  if ((g.type === 'drag' || g.type === 'pathNode') && g.smartClick) {
    if (Math.hypot(w.x - g.smartClick.x, w.y - g.smartClick.y) * ed.cam.z < 3) return;
    g.smartClick = undefined;
  }
  switch (g.type) {
    case 'feedback':
      moveFeedback(ed, g, w);
      return;
    case 'nib':
      nibDrag(ed, w, sp);
      return;
    case 'pathNode':
      moveNode(ed, g, w, e);
      ed.requestRender();
      return;
    case 'pinch': {
      const [p, q] = [...ed.pointers.values()];
      if (!q) return;
      const z = pinchZoom(ed, g.z0 * Math.hypot(p.x - q.x, p.y - q.y) / g.d0);
      const cx = (p.x + q.x) / 2, cy = (p.y + q.y) / 2;
      ed.cam = { z, x: cx - g.anchor.x * z, y: cy - g.anchor.y * z };
      ed.camChanged();
      return;
    }
    case 'pan':
      if ((g.ring || g.tap) && !g.moved && Math.hypot(sp.x - g.sx, sp.y - g.sy) <= ed.touch.dragThreshold) return;
      if (Math.hypot(sp.x - g.sx, sp.y - g.sy) > 4) {
        g.moved = true;
        if (g.tap) ed.touch.cancelHold();
      }
      ed.cam = { ...ed.cam, x: g.cx + sp.x - g.sx, y: g.cy + sp.y - g.sy };
      ed.camChanged();
      return;
    case 'drag': {
      if (g.headTrace) {
        if (g.headTrace.length > 512) g.headTrace = undefined;
        else g.headTrace.push(w);
      }
      const dx = w.x - g.start.x;
      let dy = w.y - g.start.y;
      // A subtask dragged ("Перетаскивание подзадач", src/labs): up or down among the others, the task
      // staying where it is.
      if (g.sub !== undefined) {
        const it = board.get(g.id);
        if (!it || (!g.moved && Math.abs(dy) * ed.cam.z < 3)) return;
        g.moved = true;
        g.subTo = subDropAt(it, g.sub, w.y - it.y);
        setSubDrag({ id: it.id, from: g.sub, to: g.subTo, dy });
        ed.requestRender();
        return;
      }
      if (!g.moved) {
        if (Math.hypot(dx, dy) * ed.cam.z < (g.ringFold ? ed.touch.dragThreshold : 3)) return;
        // Defer until the drag threshold so ordinary clicks and double-clicks still edit cards.
        const single = ed.selection.size === 1 && !e.altKey;
        const line = single && ed.feedbackView().cards.get(g.id);
        const feedbackCard = line && board.get(g.id);
        if (line && feedbackCard) {
          if (heldInPlace(line, board.list())) return;
          const drag: FeedbackDrag = { type: 'feedback', start: g.start, card: feedbackCard, line, moved: false, part: 'card', switchCard: g.switchCard };
          ed.gesture = drag;
          moveFeedback(ed, drag, w);
          return;
        }
        if (single && board.get(g.id)?.feedbackCard) {
          ed.lastTap = { id: '', t: 0 };
          ed.setNudged(true);
        }
        if (g.linkSource) {
          if (!ed.selection.has(g.id)) {
            g.fresh = true;
            g.was = [...ed.selection];
            ed.setSelection([g.id]);
          }
          g.orig = ed.dragSet(board.list());
        }
        if (g.ringFold) ed.setSelection([g.id]);
        g.moved = true;
        ed.setMoving(true);
        board.beginGesture();
        const items = board.list();
        g.columns = sequenceColumns(items, g.orig);
        for (const f of items) {
          if (!f.comp || f.stowed || f.fold || g.orig.has(f.id)) continue;
          const { x, y, w, h } = instanceBounds(f, items);
          (g.componentBoxes ??= new Map()).set(f.id, { x, y, w, h });
        }
        if (!g.columns && !g.ringFold && ed.tool !== 'smart' && e.altKey) g.orig = ed.dragCopies(g.orig);
        // («Кучки», src/labs: a frame, kanban or timeline with what's in it dragged goes over the rest, all its
        // pile, so it's seen whole over another it's taken across.)
        else if (labOn('piles') && ed.selectedItems().some((i) => i.type === 'frame' && (i.tl || i.kb || i.members?.length))) ed.bringToFront(false);
        board.transact(() => pinBeforeMove(board, g.orig));
        if (g.componentBoxes) for (const id of g.componentBoxes.keys()) {
          for (const member of board.get(id)?.members ?? []) {
            if (g.orig.has(member)) (g.memberOf ??= new Map()).set(member, id);
          }
        }
      }
      const horizontal = g.columns && !e.altKey;
      if (g.columns) {
        // Ignore a slight wobble during a horizontal drag. Show the explanation only on release.
        g.blockedVertical = horizontal && Math.abs(dy) * ed.cam.z >= 10 && Math.abs(dy) > Math.abs(dx) / 2;
        if (horizontal) dy = 0;
      }
      // ("Узел на линии", src/labs: Cmd or Ctrl held, from the start or on the way, what's in a line comes out of it.)
      if (!g.pulled && !e.altKey && (e.metaKey || e.ctrlKey) && labOn('linkJoint')) {
        g.pulled = true;
        pullOut(ed, g.orig.keys());
      }
      // With Shift held as it's dragged, what's dragged lines up with what's on screen around it when near.
      // With «Направляющие по близким объектам» (src/labs), without Shift too, but only with what's near it
      // (see NEAR_GUIDES); Shift then as ever. (Not a mind map's node: its map places it.) With Cmd (Ctrl)
      // held, none: put where it's let go.
      let sx = 0, sy = 0;
      g.guides = undefined;
      // (Nor a card in a kanban or over one, «Канбан»: its column places it.)
      const card = board.get(g.id), o0 = g.orig.get(g.id), all = board.list();
      if (!g.pulled && card?.joint && o0 && g.orig.size === 1 &&
        slideInsert(ed, card, { x: o0.x + dx + card.w / 2, y: o0.y + dy + card.h / 2 })) return;
      const carded = labOn('kanban') && !!card && (!!kanbanOf(all, card.id) || (!!o0 && !!dropTarget(all, { ...card, x: o0.x + dx, y: o0.y + dy })));
      const sheet = card?.type === 'formula' && card.inDoc && !g.orig.has(card.inDoc) && board.get(card.inDoc);
      const free = !!g.ringFold || ed.tool === 'smart' || e.metaKey || e.ctrlKey || carded;
      const near = !e.shiftKey && labOn('nearGuides') && card?.type !== 'mind' && !(sheet && pointInRect(w, sheet));
      if (!free && (e.shiftKey || near)) {
        const moving = [...g.orig].map(([id, o]) => { const it = board.get(id); return it && { ...it, x: o.x + dx, y: o.y + dy }; }).filter((i): i is Item => !!i);
        const bs = moving.map(boxOf), view = ed.viewRect();
        const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
        const box = bs.length ? { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y } : null;
        const reach = NEAR_GUIDES / ed.cam.z, gap = (r: Rect, b: Rect) => Math.hypot(Math.max(0, r.x - b.x - b.w, b.x - r.x - r.w), Math.max(0, r.y - b.y - b.h, b.y - r.y - r.h));
        const others = ed.shown().filter((i) => !g.orig.has(i.id) && i.type !== 'ink').map(boxOf).filter((r) => rectsIntersect(r, view) && (!near || (!!box && gap(r, box) <= reach)));
        if (box) ({ dx: sx, dy: sy, guides: g.guides } = snapToGuides(box, others, GUIDE_SNAP / ed.cam.z));
        if (horizontal) {
          sy = 0;
          g.guides = g.guides?.filter(line => line.x1 === line.x2);
        }
      }
      // On a timeline ("Объекты", src/labs), what's dragged keeps its left side to whole and half days.
      const lead = board.get(g.id), from = g.orig.get(g.id);
      let halves = false;
      if (!e.shiftKey && lead && from && !lead.tl) {
        const c = { x: from.x + dx + lead.w / 2, y: from.y + dy + lead.h / 2 };
        const tl = ed.shown().find((t) => t.tl && !g.orig.has(t.id) && c.x >= t.x && c.x <= t.x + t.w && c.y >= t.y && c.y <= t.y + t.h);
        if (tl) { sx = halfDay(tl, from.x + dx) - (from.x + dx); halves = true; }
      }
      // The ring and Cmd/Ctrl both let a branch leave its current parent.
      if (lead?.type === 'mind' && !g.ringFold && !e.metaKey && !e.ctrlKey) {
        for (const [id, start] of g.orig) {
          const child = board.get(id);
          if (child?.type !== 'mind' || !child.parent || g.orig.has(child.parent)) continue;
          const parent = board.get(child.parent);
          if (!parent) continue;
          const gap = mindLevelGap(parent);
          const way = mindWay({ ...child, x: start.x + dx }, parent);
          if (way === 'left') sx = Math.min(sx, parent.x - gap - child.w - start.x - dx);
          if (way === 'right') sx = Math.max(sx, parent.x + parent.w + gap - start.x - dx);
          if (way === 'up') sy = Math.min(sy, parent.y - gap - child.h - start.y - dy);
          if (way === 'down') sy = Math.max(sy, parent.y + parent.h + gap - start.y - dy);
        }
      }
      const round = (v: number) => (halves ? Math.round(v * 2) / 2 : Math.round(v));
      // Links with both ends moved take their nodes along.
      g.vias ??= new Map(board.linkList().filter((l) => l.via?.length && g.orig.has(l.from) && g.orig.has(l.to)).map((l) => [l.id, l.via!]));
      // Keep fractional offsets between the column, number badges and self-call bends.
      const deltaX = horizontal && Math.abs(dx) * ed.cam.z < 3 ? 0 : round(dx + sx);
      const moveColumn = (p: Point) => ({ x: p.x + deltaX, y: p.y + Math.round(dy + sy) });
      board.transact(() => {
        for (const [id, o] of g.orig) board.update(id, g.columns ? moveColumn(o) : { x: round(o.x + dx + sx), y: Math.round(o.y + dy + sy) });
        for (const [id, via] of g.vias!) {
          const next = g.columns ? via.map(moveColumn) : via.map(p => ({ x: Math.round(p.x + dx + sx), y: Math.round(p.y + dy + sy) }));
          if (g.columns) {
            const current = board.getLink(id)?.via;
            if (current?.length === next.length && current.every((p, i) => p.x === next[i].x && p.y === next[i].y)) continue;
          }
          board.updateLink(id, { via: next });
        }
      });
      previewComponentDrag(ed, g, e.metaKey || e.ctrlKey);
      updateMindTarget(ed, g, e.metaKey || e.ctrlKey);
      if (g.guides) ed.requestRender();
      return;
    }
    case 'resize': {
      const it = board.get(g.id);
      if (!it) return;
      // An instance stretches what's in it (see stretched in model/components.ts), from its contents' corner.
      if (it.inst && g.box) {
        const g0 = g.orig.grow ?? { w: 0, h: 0 }, b = g.box;
        const line = ed.feedbackView().cards.get(g.id);
        const z = line ? ed.feedbackView().zoom : 1;
        const dx = (w.x - g.start.x) * z, dy = (g.only === 'tr' ? -1 : 1) * (w.y - g.start.y) * z;
        let nw = g.only === 'h' ? b.w : Math.max(20, Math.round(b.w + dx));
        let nh = g.only === 'w' ? b.h : Math.max(20, Math.round(b.h + dy));
        // Scale the visible bounds at pointer-down, including any previous stretch.
        const proportional = e.shiftKey && b.w > 0 && b.h > 0;
        if (proportional) {
          const vertical = g.only === 'h' || (g.only !== 'w' && Math.abs(dy) > Math.abs(dx));
          const k = Math.max(20 / Math.min(b.w, b.h), vertical ? nh / b.h : nw / b.w);
          nw = b.w * k;
          nh = b.h * k;
        }
        const grow = { w: g0.w + nw - b.w, h: g0.h + nh - b.h };
        const layout = g.orig.objectLayout;
        if (layout?.frame.cardTemplate) {
          clampCardGrowth(grow, layout.parts);
          if (proportional) {
            const k = Math.max((grow.w - g0.w) / b.w, (grow.h - g0.h) / b.h);
            grow.w = g0.w + k * b.w;
            grow.h = g0.h + k * b.h;
          }
        }
        if (line) {
          placeFeedback(ed, line, g.orig, { x: g.orig.x, y: g.orig.y + (g.only === 'tr' ? g0.h - grow.h : 0) },
            ed.feedbackView().anchors.get(line.id)!, grow);
          return;
        }
        board.update(g.id, { grow: grow.w || grow.h ? grow : undefined,
          ...(g.only === 'tr' ? { y: g.orig.y + g0.h - grow.h } : {}) });
        return;
      }
      // A timeline stretched with Cmd by its right side or corner: its step, as far as it's wider (as many days, each
      // wider), from half to 8 times the usual, a little drawn to 1x, 2x, 4x and 6x; what's on it along.
      if (g.scale && g.orig.tl) {
        const inner = g.orig.w - TL_PAD * 2, k0 = g.orig.ts ?? 1;
        let k = Math.max(TL_LEAST, Math.min(TL_MOST, k0 * Math.max(1, inner + w.x - g.start.x) / inner));
        const near = TL_STEPS.find((s) => Math.abs(k - s) <= s * TL_PULL);
        k = near ?? Math.round(k * 100) / 100;
        ed.scaleTimeline(g.orig, g.scale, k, true);
        return;
      }
      // A timeline's left side moves where it starts, a whole day at a time, what's on it staying.
      if (g.only === 'l' && g.orig.tl) {
        const day = dayOf(g.orig), days = Math.min(Math.round((w.x - g.start.x) / day), tlDays(g.orig) - 7);
        board.update(g.id, { x: g.orig.x + days * day, w: g.orig.w - days * day, tl: dayKey(tlStart(g.orig), days) });
        return;
      }
      // (A component no smaller than what it holds: see below.)
      // (A shape, a rectangle or a circle, as small as 8 across: a dot, a thin bar.)
      const taskLikeFrame = it.type === 'frame' && !!it.fold;
      const frameTimeline = taskLikeFrame ? timelineOf(ed, it) : undefined;
      const foldedDuration = !!frameTimeline && labOn('tlDurations');
      const min = it.comp || (it.type === 'task' && labOn('tlDurations')) || foldedDuration ? 1 : it.type === 'frame' ? 80 : it.type === 'ink' ? 4 : it.type === 'audio' ? 32
        : it.type === 'formula' || it.type === 'icon' || it.type === 'emoji' || it.type === 'image' ? 16 : (it.type === 'rect' || it.type === 'ellipse' || it.type === 'polygon') && !it.code && !it.form && !it.poll && !it.webObject && !it.opinion && !it.hd ? 8 : 40;
      // A turned item is stretched along its own sides.
      const frame = smartFrame(g.orig);
      const { w: w0, h: h0 } = frame, d = turn({ x: w.x - g.start.x, y: w.y - g.start.y }, { x: 0, y: 0 }, -angleOf(frame));
      // Keep the opposite edge or corner fixed unless Alt resizes from the centre.
      const sx = g.only === 'h' || g.only === 't' ? 0 : g.only === 'l' || g.only === 'tl' || g.only === 'bl' ? -1 : 1;
      const sy = g.only === 'w' || g.only === 'l' ? 0 : g.only === 't' || g.only === 'tl' || g.only === 'tr' ? -1 : 1, both = e.altKey ? 2 : 1;
      const segment = g.orig.type === 'ink' && g.orig.sharp && (g.orig.smartArrow ||
        (g.orig.pts?.length === 4 && !g.orig.bends && !g.orig.ph));
      if (segment && !e.shiftKey) {
        board.update(g.id, stretchSegment(g.orig, d, sx, sy, e.altKey));
        return;
      }
      let nw = sx ? Math.max(min, Math.round(w0 + sx * d.x * both)) : w0;
      let nh = sy ? Math.max(min, Math.round(h0 + sy * d.y * both)) : h0;
      // A timeline holds whole days.
      if (it.tl) nw = TL_PAD * 2 + Math.max(7, Math.round((nw - TL_PAD * 2) / dayOf(it))) * dayOf(it);
      // Stickers, icons, emoji, drawings and pictures keep their proportions; Shift flips that: a sticker of any shape, or a shape kept in proportion.
      const keep = (!g.only || g.only === 'tl' || g.only === 'bl' || g.only === 'tr') && (it.type === 'sticky' || it.type === 'image' ? !e.shiftKey : it.type === 'icon' || it.type === 'emoji' || it.type === 'ink' || it.type === 'audio' || e.shiftKey);
      if (it.type === 'formula' || (it.slides && !it.fold)) {
        const k = Math.max(min / Math.min(w0, h0), !sx || (sy && Math.abs(d.y) > Math.abs(d.x)) ? nh / h0 : nw / w0);
        nw = w0 * k;
        nh = h0 * k;
      } else if (keep) {
        const k = Math.max(nw / w0, nh / h0);
        nw = Math.round(w0 * k);
        nh = Math.round(h0 * k);
      }
      // On a timeline ("Объекты", src/labs), a task, sticker or shape's side being moved goes to whole and
      // half days (Alt, from the middle: as it likes); a sticker keeping its proportions.
      const tl = sx && !e.altKey && !it.rot && (SNAPS_TO_DAYS.has(it.type) || taskLikeFrame) ? frameTimeline ?? timelineOf(ed, it) : undefined;
      if (tl) {
        // («Длительности на таймлайне», src/labs: a closed task or folded frame down to half a day.)
        const half = dayOf(tl) / 2, least = it.type === 'task' ? (it.tv ? 360 : labOn('tlDurations') ? half : TASK_MIN_W)
          : taskLikeFrame ? (labOn('tlDurations') ? half : TASK_MIN_W) : min;
        const right = g.orig.x + w0, side = halfDay(tl, sx > 0 ? g.orig.x + nw : right - nw);
        nw = sx > 0 ? side - g.orig.x : right - side;
        if (nw < least) nw += Math.ceil((least - nw) / half) * half;
        if (keep) nh = Math.round((h0 * nw) / w0);
      }
      // An ordinary open frame stops ten pixels outside everything it carries. Components, timelines,
      // kanbans and folded bars keep their own sizing rules.
      if (it.type === 'frame' && !it.fold && !it.comp && !it.inst && !it.tl && !it.kb) {
        const held = [...ed.carried([it]).keys()].filter((id) => id !== it.id).map((id) => board.get(id)).filter((o): o is Item => !!o);
        ({ w: nw, h: nh } = clampFrameResize(g.orig, held, { w: nw, h: nh }, sx, sy, e.altKey));
        if (it.slides) {
          nw = Math.max(nw, nh * 16 / 9);
          nh = nw * 9 / 16;
        }
      }
      // A fixed text box keeps its resized height even when the text no longer fits.
      if (it.type === 'text' && !it.tb) nh = itemTextHeight(it, it.text, nw);
      // A task only wider or narrower, as tall as what's in it then (see canvas/task.ts).
      // («Длительности на таймлайне», src/labs: on one, closed, as narrow as its days, a bar.)
      if (it.type === 'task') { nw = Math.max(it.tv ? 360 : tl && labOn('tlDurations') ? 1 : TASK_MIN_W, nw); nh = taskSize(it, nw).h; }
      const todoH = it.todo ? sy ? Math.max(todoLayout([]).height, nh) : todoBase(g.orig) : undefined;
      if (it.todo) { nw = Math.max(160, nw); nh = Math.max(todoHeight(it, nw), todoH!); }
      if (it.poll) {
        nw = Math.max(POLL_MIN_W, nw);
        const manual = sy ? nh : h0 > pollLayout(g.orig).h ? h0 : 0;
        nh = Math.max(manual, pollLayout({ ...it, w: nw }).h);
      }
      // A header («Титул в объектах», src/labs): no shorter than its title and description take at its width
      // (stretched taller, kept so: see headerFit).
      if (it.hd) { nw = Math.max(HEADER_MIN_W, nw); nh = Math.max(sy ? nh : it.hdH ? it.h : 0, headerHeight(it, { w: nw })); }
      // A table put in a document's text («Таблица в документе», src/labs): no wider than its text, no taller than a page.
      if (it.type === 'table' && it.inDoc) { const room = roomFor(it); nw = Math.min(nw, room.w); nh = Math.min(nh, Math.max(room.h, it.h)); }
      if (it.type === 'formula' && it.inDoc) {
        const room = roomFor(it);
        const size = fitFormula({ w: nw, h: nh }, { w: room.w, h: Math.max(room.h, it.h) });
        nw = size.w;
        nh = size.h;
      }
      // Text wrapping onto more lines (or fewer) takes the text just under it along.
      const moves = pushedBelow(it, nh - it.h, board.list());
      board.transact(() => {
        const size = it.type === 'table' ? withScale(it, nw, nh) : { w: nw, h: nh };
        // How far its top left corner goes (along its own sides): half the growth from the middle, all of it
        // for a side going back.
        const dl = !sx ? 0 : e.altKey ? (w0 - nw) / 2 : sx < 0 ? w0 - nw : 0;
        const dt = !sy ? 0 : e.altKey ? (h0 - nh) / 2 : sy < 0 ? h0 - nh : 0;
        if (frame !== g.orig) {
          board.update(g.id, resizeSmartEllipse(g.orig, frame, { x: frame.x + dl, y: frame.y + dt, w: nw, h: nh }));
          return;
        }
        if (g.orig.type === 'ink' && g.orig.sharp) {
          board.update(g.id, resizePenPath(g.orig, nw, nh, dl, dt));
          return;
        }
        const at = resizedFrom(g.orig, nw, nh, dl, dt);
        // A component («с воздухом»): round what it holds at least, its instances along (see reframeComponent).
        if (it.comp) {
          const c = instanceBounds({ ...it, air: undefined }, board.list());
          ed.reframeComponent(g.id, includeContent({ x: at.x, y: at.y, w: nw, h: nh }, c), true);
          return;
        }
        // (A kanban's height set so by hand stays so, see kanbanLayout.)
        board.update(g.id, { ...size, ...(g.orig.autoWidth && { autoWidth: nw === w0 || undefined }), x: Math.round(at.x), y: Math.round(at.y), ...(it.kb && sy ? { kbH: true } : {}),
          ...(it.todo && { todoH }),
          ...(it.hd && sy ? { hdH: nh > headerHeight(it, { w: nw }) || undefined } : {}) });
        moves.forEach((pt, k) => board.update(k, pt));
      });
      // A kanban («Канбан», src/labs): its columns and cards stretched with it as it goes.
      if (it.kb && labOn('kanban')) tidyKanbans(board, new Set(), false);
      return;
    }
    case 'opinionDrag':
      g.at = w;
      ed.requestRender();
      return;
    case 'todoDrag': {
      const it = board.get(g.id);
      if (!it?.todo || isLocked(it)) return;
      if (g.dy === undefined && Math.hypot(w.x - g.start.x, w.y - g.start.y) * ed.cam.z < 4) return;
      if (!g.reorder) {
        ed.setSelection([it.id]);
        ed.gesture = { type: 'drag', id: it.id, start: g.start, orig: ed.dragSet(board.list()), moved: false, dbl: false };
        moveGesture(ed, ed.gesture, e, sp, w);
        return;
      }
      if (g.dy === undefined) {
        ed.hotPlus = null;
        ed.emit();
      }
      trackTodo(it, g, w, ed);
      if (ed.canvas) ed.canvas.style.cursor = g.outside ? 'not-allowed' : 'move';
      ed.requestRender();
      return;
    }
    case 'stageDrag': {
      // A stage dragged along its kanban's header: over another column, it swaps places with the one next to
      // it that way, its cards along, a step at a time.
      if (!g.moved && Math.hypot(w.x - g.start.x, w.y - g.start.y) * ed.cam.z < 4) return;
      g.moved = true;
      const f = board.get(g.id);
      if (!f) return;
      const to = columnAt(f, w.x);
      if (to !== g.i) { const dir = to > g.i ? 1 : -1; moveStage(board, f, g.i, dir); g.i += dir; }
      return;
    }
    case 'rotate': {
      // Shift turns in steps of 15°; otherwise the turn sticks to the square angles when near them.
      let deg = g.rot0 + ((Math.atan2(w.y - g.c.y, w.x - g.c.x) - g.a0) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      else if (Math.abs(deg - Math.round(deg / 90) * 90) < ROTATE_SNAP) deg = Math.round(deg / 90) * 90;
      deg = Math.round((((deg % 360) + 540) % 360 - 180) * 10) / 10;
      // What a frame holds goes round its middle, turning as much (what can't turn just goes round).
      const d = deg - g.rot0, a = (d * Math.PI) / 180;
      board.transact(() => {
        board.update(g.id, { rot: deg || undefined });
        for (const h of g.held) {
          const it = board.get(h.id);
          if (!it) continue;
          const c = turn(h.c, g.c, a), patch: Partial<Item> = { x: Math.round(c.x - it.w / 2), y: Math.round(c.y - it.h / 2) };
          if (ROTATABLE.includes(it.type)) patch.rot = Math.round((((h.rot0 + d) % 360 + 540) % 360 - 180) * 10) / 10 || undefined;
          board.update(h.id, patch);
        }
      });
      if (ed.canvas) ed.canvas.style.cursor = rotateCursor(deg);
      return;
    }
    case 'tableLine': {
      if (!board.get(g.id)) return;
      // The dragged lines move together, the gaps between them kept.
      const patch: Partial<Item> = {};
      const cols = g.lines.filter((l) => l.axis === 'col').map((l) => l.index);
      const rows = g.lines.filter((l) => l.axis === 'row').map((l) => l.index);
      // (In a document's text, «Таблица в документе»: as far as it stays as wide as the text, as tall as a page.)
      const t = board.get(g.id)!, room = t.inDoc ? { w: roomFor(t).w, h: Math.max(roomFor(t).h, g.rows0.reduce((a, b) => a + b, 0)) } : null;
      const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
      if (cols.length) {
        let dx = w.x - g.start.x;
        patch.cols = movedLines(g.cols0, cols, dx, MIN_COL);
        if (room && sum(patch.cols) > room.w) { dx -= sum(patch.cols) - room.w; patch.cols = movedLines(g.cols0, cols, dx, MIN_COL); }
        patch.w = sum(patch.cols);
      }
      if (rows.length) {
        let dy = w.y - g.start.y;
        patch.rows = movedLines(g.rows0, rows, dy, MIN_ROW);
        if (room && sum(patch.rows) > room.h) { dy -= sum(patch.rows) - room.h; patch.rows = movedLines(g.rows0, rows, dy, MIN_ROW); }
        patch.h = sum(patch.rows);
      }
      board.update(g.id, patch);
      return;
    }
    case 'create': {
      // With Space held, what's being drawn moves along with the pointer instead (as in Figma).
      if (ed.spaceDown && g.last) g.origin = { x: g.origin.x + w.x - g.last.x, y: g.origin.y + w.y - g.last.y };
      g.last = w;
      let r = normRect(g.origin, w);
      // Square with Shift, or, shapes set to come out square, free with it.
      const it = board.get(g.id), square = !!it && ['rect', 'ellipse', 'polygon'].includes(it.type) && shapeStyle().square;
      if (e.shiftKey !== square) { const s = Math.max(r.w, r.h); r = { ...r, w: s, h: s }; }
      board.update(g.id, { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
      return;
    }
    case 'mindMove': {
      const t = hitItem(ed.shown(), w, ed.cam.z);
      g.to = w;
      g.target = t && canMoveTo(g.id, t.id, board.list()) ? t.id : null;
      ed.requestRender();
      return;
    }
    case 'link': {
      updateLineTarget(ed, g, e.metaKey || e.ctrlKey, w, e.altKey);
      // (The panel over what it's led out of fading out meanwhile, as when it's dragged.)
      ed.setLinking(true);
      ed.requestRender();
      return;
    }
    case 'padTear': {
      // «Стопка стикеров» (src/labs): moved off it a little, a sticker comes off it and goes on as dragged.
      if (Math.hypot(w.x - g.start.x, w.y - g.start.y) * ed.cam.z < 4) return;
      const pad = board.get(g.id);
      if (!pad) return;
      board.beginGesture();
      const it = tearOff(ed, pad, { x: w.x - g.start.x, y: w.y - g.start.y }), from = padStart(pad);
      // (Being moved, as anything dragged: no panel over it, nor over the pad picked before. The drag first,
      // then it picked: never a moment with a panel for it, kept then.)
      ed.gesture = { type: 'drag', start: g.start, orig: new Map([[it.id, from]]), moved: true, id: it.id, dbl: false, fresh: true, torn: pad.id };
      ed.setMoving(true);
      ed.setSelection([it.id]);
      ed.requestRender();
      return;
    }
    case 'lineCorner':
      moveLineCorner(ed, g, w, e.metaKey || e.ctrlKey);
      ed.requestRender();
      return;
    case 'linkStretch': {
      // A right-angled link's stretch follows the pointer across (once it's moved a little).
      const a = g.pts[g.k], b = g.pts[g.k + 1], flat = Math.abs(a.y - b.y) <= 0.5;
      if (!g.moved && Math.abs(flat ? w.y - g.start.y : w.x - g.start.x) * ed.cam.z < 3) return;
      // Pinned to the sides it ran out of and into, so its bends don't send it round another way.
      const l = board.getLink(g.id), from = l && board.get(l.from), to = l && board.get(l.to);
      const sides = !g.moved && l && from && to && !l.fromSide ? { fromSide: nearestSide(from, center(to)), toSide: nearestSide(to, center(from)) } : {};
      g.moved = true;
      const stub = from?.contourLinks && to?.contourLinks ? Math.min(24, Math.hypot(b.x-a.x, b.y-a.y) / 3) : 24;
      board.updateLink(g.id, { via: movedStretch(g.pts, g.k, flat ? w.y : w.x, stub, ed.cam.z), ...sides });
      return;
    }
    case 'linkNode': {
      // A link's node follows the pointer, the line through it (a new one put in first).
      if (g.add) { g.via = [...g.via.slice(0, g.node), w, ...g.via.slice(g.node)]; g.add = false; }
      const via = g.via.map((p, i) => (i === g.node ? { x: Math.round(w.x), y: Math.round(w.y) } : p));
      board.updateLink(g.id, { via });
      return;
    }
    case 'relink': {
      // Taken by its head or by its line ("Линии", src/labs), it starts going once dragged 5 px: a press
      // with a twitch only picks it (to colour it, say), keeping where it goes.
      if (!g.going) {
        if (Math.hypot(w.x - g.from.x, w.y - g.from.y) * ed.cam.z < 5) return;
        g.going = true;
      }
      // Reuse the actual attachment, including off-centre anchors, instead of the new-line handle.
      if (!g.fixed) {
        const l = draggedLink(board, g.id);
        const path = l && linkShape(l, id => board.get(id));
        if (path) g.fixed = path.pts[g.start ? path.pts.length - 1 : 0];
      }
      updateLineTarget(ed, g, e.metaKey || e.ctrlKey, w, e.altKey);
      ed.requestRender();
      return;
    }
    case 'inkSpace':
      moveInkSpace(ed, g, w);
      return;
    case 'draw': {
      if (g.native && (e.shiftKey || !samePenView(g.native, ed))) {
        releaseNativePen(g.native);
        g.native = undefined;
      }
      g.line = !g.smart && e.shiftKey ? inkLine(g.pts[0], w) : undefined;
      // Keep the old half-step at 50%. Even at maximum, the pen must
      // advance. Accumulate small filtered steps before sampling the path.
      const style = g.smart ? undefined : ed.penStyle(g.tool);
      const amount = g.smart ? 0 : (style?.smoothing ?? 50) / 100;
      const follow = amount <= .5 ? 1 - amount : .5 - (amount - .5) * .8;
      const events = e.getCoalescedEvents?.();
      const stylus = offlineApp && e.pointerType === 'pen' && g.tool === 'pen' && !g.smart;
      for (const ev of events?.length ? events : [e]) {
        // All samples share the canvas origin already measured for this pointermove.
        const raw = ev === e ? w : ed.toWorld(sp.x + (ev.clientX - e.clientX), sp.y + (ev.clientY - e.clientY));
        const last = g.pts[g.pts.length - 1];
        if (stylus && (!Number.isFinite(raw.x) || !Number.isFinite(raw.y) ||
            (ev.clientX === 0 && ev.clientY === 0 && Math.hypot(raw.x - last.x, raw.y - last.y) * ed.cam.z > 12))) continue;
        if (!g.smart && amount === 0) {
          if (stylus) g.previousSample = appendStylusPoint(g.pts, g.previousSample, raw, ed.cam.z);
          else if (raw.x !== last.x || raw.y !== last.y) g.pts.push(raw);
          continue;
        }
        const prev = g.filtered ?? last;
        const p = !amount ? raw : { x: prev.x + (raw.x - prev.x) * follow, y: prev.y + (raw.y - prev.y) * follow };
        if (amount > .5) g.filtered = p;
        g.end = raw;
        if (Math.hypot(p.x - last.x, p.y - last.y) * ed.cam.z >= 1.5) g.pts.push(p);
      }
      if (!g.native) ed.requestInkRender(stylus && !g.line && amount === 0 && (style?.op ?? 1) === 1);
      return;
    }
    case 'erase':
      if (g.pendingTouch && Math.hypot(w.x - g.last.x, w.y - g.last.y) * ed.cam.z <= ed.touch.dragThreshold) return;
      g.pendingTouch = false;
      eraseAlong(ed, g.last, w);
      g.last = w;
      return;
    case 'tab':
      // Dragged off its half circle: a link from that side, as from a link dot.
      if (Math.hypot(w.x - g.start.x, w.y - g.start.y) * ed.cam.z > ed.touch.dragThreshold) {
        ed.touch.expanded = null;
        if (board.get(g.id)?.calendar) { ed.gesture = null; ed.requestRender(); return; }
        ed.gesture = { type: 'link', from: g.id, fromSide: g.side, fromContour: g.fromContour, to: w, target: null };
        moveGesture(ed, ed.gesture, e, sp, w);
      }
      return;
    case 'place':
      // «Текст рамкой» (src/labs): the text tool dragged, a box its text will fill the width of.
      if (g.tool === 'text' && labOn('textBox') && (g.to || Math.hypot(w.x - g.at.x, w.y - g.at.y) * ed.cam.z > 4)) { g.to = w; ed.requestRender(); }
      return;
    case 'lasso': {
      const last = g.points[g.points.length - 1];
      const moved = Math.hypot(w.x - last.x, w.y - last.y) * ed.cam.z >= 2;
      if (moved) g.points.push(w);
      // Keep the exact pointer between samples without accumulating tiny segments.
      g.tip = moved ? undefined : w;
      g.addOnly = e.shiftKey;
      ed.requestRender();
      return;
    }
    case 'marquee': {
      if ((g.preview || (g.lockOnClick && !g.rect)) && Math.hypot(w.x - g.start.x, w.y - g.start.y) * ed.cam.z <= ed.touch.dragThreshold) return;
      if (g.preview) {
        g.preview = false;
        g.transitionStart = performance.now();
      }
      g.rect = normRect(g.start, w);
      // Drawn with Z held, it's where to zoom to, not what to pick ("Зум рамкой", src/labs).
      if (g.zoom) { ed.requestRender(); return; }
      ed.setPicking(true);
      // Resolve only this rectangle's hits before toggling against the original selection.
      const next = new Set<string>(), rect = g.rect;
      // A frame is taken in whole; a timeline (wide as it is) just touched, by a box started off it (one
      // started on it picks what lies on it).
      // («Кучки», src/labs: any frame, kanban or timeline so, as a timeline; a component whole all the same.)
      // (A component or an instance: just touched, taken whole: see below.)
      const whole = (it: Item) => it.type === 'frame' && !it.inst && !it.comp && !((it.tl || labOn('piles')) && !pointInRect(g.start, it));
      const inside = (it: Item) => {
        const box = boxOf(it);
        if (whole(it)) return rectContains(rect, box);
        if (!rectsIntersect(rect, box)) return false;
        if (!isStraightShapeLine(it)) return true;
        // A marquee started in an empty corner should not immediately reselect the line.
        const path = inkPoints(it).map(p => fromLocal(it, p));
        if (it.shapeLine === 'arrow') return pathCrosses(path, rect) || pointInPolygon(center(rect), path);
        const r = penWidth(it) / 2;
        return pathCrosses(path, { x: rect.x - r, y: rect.y - r, w: rect.w + 2 * r, h: rect.h + 2 * r });
      };
      const shown = ed.shown();
      for (const it of shown) {
        if (it.id === g.component || (g.within && !g.within.has(it.id)) || !inside(it)) continue;
        if (isLocked(it) || (it.host && isLocked(board.get(it.host)))) continue;
        if (g.component && it.comp && ed.carried([it]).has(g.component)) continue;
        next.add(it.id);
      }
      // A partial box can still pick individual contents. Whole kanbans and timelines stay atomic.
      if (labOn('piles')) {
        const piles = [...next].map((id) => board.get(id)).filter((it): it is Item => !!it && it.type === 'frame' && !it.inst && !it.comp)
          .sort((a, b) => b.w * b.h - a.w * a.h);
        for (const f of piles) {
          if (!next.has(f.id)) continue;
          const enclosed = rectContains(rect, boxOf(f));
          if (enclosed && isOrdinaryFrame(f)) continue;
          const held = [...ed.carried([f]).keys()].filter((k) => k !== f.id && !board.get(k)?.host);
          if (enclosed) held.forEach((k) => next.delete(k));
          else if (held.some((k) => next.has(k))) next.delete(f.id);
        }
        for (const id of [...next]) if (board.get(id)?.tie) next.delete(id);
      }
      // An empty edge can select the frame alone. Only full enclosure adds all its contents.
      // Walking the set also visits nested frames once, without exposing hidden or instance parts.
      let visible: Set<string> | undefined;
      for (const id of next) {
        const frame = board.get(id);
        if (!frame || !isOrdinaryFrame(frame) || frame.fold || !rectContains(rect, boxOf(frame))) continue;
        for (const key of ed.membersOf(frame)) {
          if (next.has(key) || key === g.component || (g.within && !g.within.has(key))) continue;
          const child = board.get(key);
          if (!child || child.host || child.tie || isLocked(child)) continue;
          visible ??= new Set(shown.map(it => it.id));
          if (visible.has(key)) next.add(key);
        }
      }
      // Other components and instances are still selected whole.
      for (const id of [...next]) {
        const c = board.get(id);
        if (!c || !(c.comp || c.inst)) continue;
        const held = c.inst ? shown.filter((i) => i.host === c.id).map((i) => i.id) : [...ed.carried([c]).keys()].filter((k) => k !== c.id);
        held.forEach((k) => next.delete(k));
      }
      const pins = selectableComments(ed, shown, rect).filter(c => !g.within || (c.on && g.within.has(c.on))).map(c => c.id);
      const pickBranches = (!pins.length && !next.size) || [...next].some(id => board.get(id)?.type === 'mind');
      for (const link of ed.shownLinks()) {
        if (g.within && (!g.within.has(link.from) || !g.within.has(link.to))) continue;
        if (link.mind && (!pickBranches || isLocked(board.get(link.mind)))) continue;
        const shape = linkShape(link, id => board.get(id));
        if (shape && pathCrosses(linkTrack(link, shape.pts, ed.cam.z), rect)) next.add(link.id);
      }
      const items = board.list();
      const hits = pickedTies(items, labOn('groups') ? withGroups(items, next) : next);
      // Group expansion and tied titles can bring a locked item back into the set.
      for (const id of hits) if (isLocked(board.get(id))) hits.delete(id);
      const selection = toggleHits(g.base, hits);
      if (g.component) selection.delete(g.component);
      ed.setSelection(selection, false, false, toggleHits(g.basePins, pins));
      return;
    }
  }
}

/** Whether a point is on a mind map node's text: inside its padding (but no more than 10 in). */

/** A mind map branch hung from another node, laid out there: on a central topic the way of the side
 *  `at` is nearest to (up or down only if it grows that way), on another the side it's on. A folded node
 *  unfolds to show it. */
function hangBranch(ed: Editor, id: string, to: string, at: Point): void {
  const board = ed.board, target = board.get(to);
  if (!target) return;
  const dx = (at.x - target.x) / target.w - 0.5, dy = (at.y - target.y) / target.h - 0.5;
  const upright = !target.parent && Math.abs(dy) > Math.abs(dx) && mindWays(target).includes(dy > 0 ? 'down' : 'up');
  const toward = upright ? (dy > 0 ? 'down' : 'up') : dx >= 0 ? 1 : -1;
  const moves = moveBranch(id, to, board.list(), toward, at);
  board.transact(() => {
    board.update(id, { parent: to });
    moves.forEach((p, k) => board.update(k, p));
    const way = mindWay(board.get(id)!, target);
    if (foldedWays(target, target.parent ? board.get(target.parent) : undefined).includes(way)) board.update(target.id, folding(target, way, false));
  });
}

/** The gesture let go of. */
export function endGesture(ed: Editor, g: Gesture, e: PointerEvent): void {
  const board = ed.board;
  if (g.type === 'link' || (g.type === 'relink' && g.going)) updateLineTarget(ed, g, e.metaKey || e.ctrlKey, undefined, e.altKey);
  if ((g.type === 'drag' || g.type === 'pathNode') && g.smartClick && ed.tool === 'smart'
      && e.type === 'pointerup' && ed.selection.has(g.id) && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
    const next = under(ed, g.id, g.smartClick);
    if (next) ed.setSelection([next.id]);
    if (g.type === 'drag') return;
  }
  switch (g.type) {
    case 'expandText': {
      const it = board.get(g.id);
      if (!it || e.type !== 'pointerup') return;
      const p = ed.local(e), w = ed.toWorld(p.x, p.y);
      const h = textExpansionAt(ed, it, w);
      if (h !== null) board.update(it.id, { ...(it.rot && resizedFrom(it, it.w, h, 0, 0)), h });
      updateCursor(ed, w, e.altKey);
      return;
    }
    case 'feedback':
      if (g.moved) {
        ed.settle([g.card.id, g.line.id]);
        board.endGesture();
        if (g.switchCard && e.type === 'pointerup' && ed.selection.has(g.card.id)) ed.setNudged(false);
      } else tapFeedbackCard(ed, g, e);
      ed.requestRender();
      return;
    case 'nib':
      if (ed.feedbackArrow && e.type === 'pointercancel') cancelNib(ed);
      else nibRelease(ed);
      return;
    case 'pathNode':
      board.endGesture();
      ed.requestRender();
      return;
    case 'pinch':
      return;
    case 'pan':
      if (g.ring && !g.moved && e.type !== 'pointercancel') {
        if (g.ring.fold) {
          ed.setCollapsed(g.ring.id, g.ring.way, true);
          ed.setSelection([]);
        } else {
          ed.touch.ring = g.ring.key;
          ed.requestRender();
        }
        return;
      }
      if (g.deferredMenu && !g.moved && e.type !== 'pointercancel') {
        g.deferredMenu();
        return;
      }
      if (g.lockOnClick && !g.moved && e.type !== 'pointercancel') {
        ed.revealLock(g.lockOnClick);
        return;
      }
      if (g.tap && !g.moved && (ed.selection.size || ed.pickedLines.length)) {
        ed.pickedLines = [];
        ed.setSelection([]);
      }
      return;
    case 'drag':
      if (g.ringFold && !g.moved) {
        if (e.type !== 'pointercancel') {
          ed.setCollapsed(g.id, g.ringFold, true);
          ed.setSelection([]);
        }
        return;
      }
      if (g.sub !== undefined && g.moved) {
        const it = board.get(g.id);
        setSubDrag(null);
        if (it && g.subTo !== undefined) { moveSub(board, it, g.sub, g.subTo); ed.hotPlus = null; }
        ed.requestRender();
        return;
      }
      // A second click anywhere in the emoji slot works even after the double-click interval.
      if (!g.moved && !g.fresh && ed.selection.size === 1 && ed.selection.has(g.id) && e.type !== 'pointercancel') {
        const it = board.get(g.id);
        if (it && !isLocked(it) && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const card = ed.cardParts(it);
          if (card?.emoji && !ed.isFeedbackEmoji(card.emoji) && pointInRect(g.start, boxOf(card.emoji))) {
            openSwap(card.emoji.id);
            return;
          }
          if (card && g.dbl) {
            ed.startEditing(card.text.id, null, 'all');
            return;
          }
        }
      }
      if (g.moved) {
        // A diagonal shaft can enclose both wings. Keep normal dragging unless
        // the completed gesture actually traces a head at the original tip.
        if (g.headTrace && g.orig.size === 1 && e.type !== 'pointercancel') {
          const it = board.get(g.id), start = g.orig.get(g.id), end = ed.local(e);
          if (it && start && attachHead(ed, { ...it, ...start }, [...g.headTrace, ed.toWorld(end.x, end.y)])) {
            board.endGesture();
            return;
          }
        }
        // (One torn off a pad of stickers, «Стопка стикеров», let go not all out of its holder: back onto the
        // pad, gliding, and gone; on the board only once all off it.)
        const torn = g.torn ? board.get(g.id) : undefined, pad = g.torn ? board.get(g.torn) : undefined;
        if (torn && pad && rectsIntersect(torn, pad)) {
          ed.homeSticker(torn, padStart(pad));
          board.remove([torn.id]);
          board.endGesture();
          ed.setSelection([]);
          ed.requestRender();
          return;
        }
        const detach = e.metaKey || e.ctrlKey;
        if (!detach && g.memberOf) {
          previewComponentDrag(ed, g, false);
          for (const [id, box] of g.componentPreview ?? []) ed.reframeComponent(id, box, true);
        }
        const dropped = [...ed.selection].map(id => board.get(id)?.host ?? id).filter(id => detach || !g.memberOf?.has(id));
        if (dropped.length) ed.settle(dropped, undefined, g.componentBoxes);
        // Leave embedded objects in place when carrying their document. Only insert text
        // dragged in its own right, never a label carried along with a frame or component.
        if (labOn('docTable') && g.moved) dropDocObjects(board, [...g.orig.keys()].filter(id => {
          const item = board.get(id);
          return item && !(item.inDoc && g.orig.has(item.inDoc)) && (item.type === 'table' || ed.selection.has(id));
        }), g);
        const lead = board.get(g.id);
        updateMindTarget(ed, g, e.metaKey || e.ctrlKey);
        if (g.mindTo && lead?.parent && g.mindTo !== lead.parent) hangBranch(ed, g.id, g.mindTo, { x: lead.x + lead.w / 2, y: lead.y + lead.h / 2 });
        else if (lead?.type === 'mind' && lead.parent) {
          const root = mindRoot(lead, (k) => board.get(k));
          if (!root.mhand) board.update(root.id, { mhand: true });
        }
        timelineSides(ed, [...g.orig.keys()]);
        board.endGesture();
        if (g.blockedVertical && !e.altKey && e.type === 'pointerup') explainColumnMove({ x: e.clientX, y: e.clientY });
        noteMindMoved(ed, [...ed.selection]);
        // A fresh drag releases its item. Inside an open slide return focus to the deck.
        if (g.fresh) {
          const deck = g.was?.length ? activePresentation(ed) : undefined;
          const inside = deck && !ed.selection.has(deck.id) && activePresentation(ed, [deck], new Set(g.was));
          ed.setSelection(inside ? [deck.id] : [], false);
        } else if ([...ed.selection].some(id => !board.get(id))) ed.setSelection([...ed.selection].filter(id => board.get(id)));
        // (One torn off a pad of stickers, «Стопка стикеров», as a sticker dragged without being picked first
        // (\`fresh\`): not picked once let go, no frame, no panel; a click, its panel, a double click, typed in.)
      } else if (g.parentPress && g.dbl) {
        ed.lastTap = { id: '', t: 0 };
        if (e.type !== 'pointercancel') ed.editComponentAt(g.id);
      } else if (g.pickChild) {
        // The press already picked the item. Keep its properties panel available.
        return;
      } else if (g.frameTitle) {
        if (e.type !== 'pointercancel') ed.startEditing(g.id, null, 'all');
      } else if (g.pageMargin && !g.dbl) {
        const it = board.get(g.id), sp = ed.local(e);
        // A cancelled press or a release outside the margin must not change the page.
        if (e.type !== 'pointercancel' && it && marginSide(ed, it, ed.toWorld(sp.x, sp.y)) === g.pageMargin) marginClick(ed, it, g.pageMargin);
      } else if (g.url) {
        const source = board.get(g.linkSource ?? g.id);
        if (source && e.type !== 'pointercancel') openUrl(ed, g.url, source);
      } else if (g.tap) {
        // A task's button, clicked (`tap`: where on screen, for a popup): what it does.
        // (A subtask's text clicked twice: its tick as it was, it typed in.)
        const it = board.get(g.id), part = it && taskPartAt(it, g.start);
        if (it && g.dbl && typeof part === 'object' && part && !part.tick && !part.del) { toggleSub(board, it, part.sub); ed.startEditing(g.id, part.sub + 1, 'end'); }
        else if (it) {
          pressTask(ed, it, g.start, g.tap);
          // What's under the pointer now lit (opened or closed, what was there may have moved off it; what's
          // still there stays lit).
          if (ed.pointerAt) updateCursor(ed, ed.toWorld(ed.pointerAt.x, ed.pointerAt.y), e.altKey);
          else ed.hotPlus = null;
          ed.requestRender();
        }
      } else if (board.get(g.id)?.code && !board.get(g.id)?.text && !g.dbl && ed.editingId !== g.id && onCodeText(board.get(g.id)!, g.start)) {
        // A block of code with nothing in it ("Код", src/labs), clicked where it's typed in: typed in at once,
        // to paste into (its band, line numbers or edges only pick it).
        ed.startEditing(g.id, null, 'end');
      } else if (g.dbl) {
        const it = board.get(g.id);
        if (it?.type === 'page') {
          if (e.type === 'pointercancel') return;
          if (resumeDrawingAt(ed, it, g.start)) return;
          marginDouble(ed, it.id, g.pageDouble);
        }
        // A group picked («Группы», src/labs/groups.ts): a level in, the group within it that's double
        // clicked in, or that alone.
        const inner = labOn('groups') && it ? levelIn(board.list(), ed.selection, it) : null;
        if (inner) { ed.setSelection(inner, false); return; }
        if (it?.webObject && labOn(it.webObject.kind) && !isLocked(it) && e.type !== 'pointercancel') {
          requestWebObject(ed, { kind: it.webObject.kind, id: it.id, interact: true });
          return;
        }
        if (it?.opinion && labOn('opinion') && !isLocked(it)) { editOpinion(ed, it, g.start); return; }
        // A Word document's page ("Документы Word"): the document opens whole.
        if (labOn('docx') && it?.doc) { openDoc(it.id); return; }
        // A path drawn with "Перо" (src/labs): its nodes to change.
        if (labOn('nib') && editablePath(it)) { startNodeEdit(ed, it.id); return; }
        // A header («Титул в объектах», src/labs): its icon another to take, its title or description typed in.
        if (it?.hd) {
          const part = headerPartAt(it, g.start);
          if (part === 'icon' && swapKind(it)) openSwap(g.id);
          else ed.startEditing(g.id, part === 'desc' ? 0 : null, 'end');
          return;
        }
        if (swapKind(it)) {
          openSwap(g.id);
          return;
        }
        // Frame titles are handled above. Only the panel or preview changes a frame's folded state.
        if (it?.type === 'frame') {
          // Older boards can still contain collapsed components without a panel button.
          if (it.comp && it.fold) ed.setFolded(it.id, false);
          else if (it.comp) ed.setSelection([it.id]);
          return;
        }
        // (A document's sheet under its text on the page shown, or over it on its first: a plain line there to
        // type on, see RichEditor's 'below' and 'above'.)
        if (it?.type === 'page' && !it.inst) ed.startEditing(g.id, null,
          belowText(it, g.start) ? 'below' : aboveText(it, g.start) ? 'above' : { x: e.clientX, y: e.clientY });
        else if (!it?.inst) ed.startEditing(g.id, it?.type === 'table' ? cellAt(it, g.start) : it?.type === 'task' ? taskFieldAt(it, g.start) : null);
      } else if (g.again && !g.cell && clickTypes(board.get(g.id), g.start)) {
        // Picked already, clicked again on its text: typed in, as on a double click.
        const it = board.get(g.id)!;
        ed.startEditing(g.id, it.type === 'task' ? taskFieldAt(it, g.start) : it.hd ? (headerPartAt(it, g.start) === 'desc' ? 0 : null) : null);
      } else if (g.again && !g.cell && under(ed, g.id, g.start)) {
        // "Клик сквозь": what's under it there is picked instead.
        ed.setSelection([under(ed, g.id, g.start)!.id]);
      } else if (g.cell) {
        const it = board.get(g.id), i = it ? cellAt(it, g.start) : null;
        if (i !== null) ed.pickCell(i, e.shiftKey ? 'range' : e.metaKey || e.ctrlKey ? 'toggle' : 'one');
      } else if (!labOn('mindDblEdit') && board.get(g.id)?.type === 'mind' && ed.selection.size === 1 && !e.shiftKey && onMindText(board.get(g.id)!, g.start)) {
        // A mind map node opens for typing on a single click on its text (inside its padding), the caret
        // after its text; on its edge, it's only picked (to be deleted, say). («Текст майнд-карты двойным
        // кликом», src/labs: only picked, typed in on a double click, as anything else.)
        ed.startEditing(g.id, null, 'end');
      }
      return;
    // A kanban's «Создать задачу» let go on (typed in once let go: pressed, the field would lose it).
    case 'newCard': { const f = board.get(g.id); if (f) ed.addKanbanTask(f, g.column); return; }
    case 'opinionDrag': {
      const it = board.get(g.id), p = ed.local(e), w = ed.toWorld(p.x, p.y);
      if (it?.opinion && !isLocked(it) && e.type !== 'pointercancel') releaseOpinion(ed, it, g, w);
      updateCursor(ed, w, false);
      // A dropped circle stays small until the pointer leaves and re-enters it.
      ed.releasedOpinion = ed.hotPlus?.startsWith('opinion:') ? ed.hotPlus : null;
      ed.requestRender();
      return;
    }
    case 'todoDrag': {
      stopTodoPeek(g);
      const it = board.get(g.id);
      if (it?.todo && !isLocked(it) && e.type !== 'pointercancel') {
        const p = ed.local(e), w = ed.toWorld(p.x, p.y);
        if (g.dy !== undefined) trackTodo(it, g, w);
        if (releaseTodo(ed, it, g)) puffAt(ed, w);
      }
      if (ed.pointerAt) updateCursor(ed, ed.toWorld(ed.pointerAt.x, ed.pointerAt.y), false);
      ed.requestRender();
      return;
    }
    case 'stageDrag':
      // Let go where it was pressed: the stage's menu.
      if (!g.moved) window.dispatchEvent(new CustomEvent('planx:stage', { detail: { id: g.id, i: g.i } }));
      return;
    case 'tableLine': {
      board.endGesture();
      // (A line dragged stays picked, the table's lines alone moved still, see Editor.linesOnly; its lines ready
      // at once from now, till something else is done, see linesWarm.)
      const t = board.get(g.id), same = (a?: number[], b?: number[]) => (a ?? []).join() === (b ?? []).join();
      const moved = !!t && !(same(t.cols, g.cols0) && same(t.rows, g.rows0));
      if (moved) ed.linesWarm = g.id;
      return;
    }
    case 'resize':
    case 'rotate':
      if (g.type === 'rotate' && g.smart) finishSmartTurn(ed, g.id);
      board.endGesture();
      return;
    // A pad's sticker clicked, not dragged («Стопка стикеров», src/labs): nothing (its holder clicked picks it).
    case 'padTear':
      return;
    case 'place': {
      if (g.tool === 'presentation') {
        if (e.type !== 'pointercancel') ed.addPresentation(g.at);
        return;
      }
      if (g.tool === 'timeline') { ed.addTimeline(g.at); return; }
      // «Стопка стикеров» (src/labs): a pad of them there.
      if (g.tool === 'pad') { addPad(ed, g.at); return; }
      if (g.tool === 'form') { ed.addForm(g.at); return; }
      if (g.tool === 'embed' || g.tool === 'mermaid') {
        if (e.type !== 'pointercancel') requestWebObject(ed, { kind: g.tool, at: g.at });
        return;
      }
      if (g.tool === 'opinion') { ed.addOpinion(g.at); return; }
      if (g.tool === 'todo') { ed.addTodo(g.at); return; }
      if (g.tool === 'poll') { ed.addPoll(g.at); return; }
      if (g.tool === 'calendar') { ed.addCalendar(g.at); return; }
      if (g.tool === 'kanban') { ed.addKanban(g.at); return; }
      if (g.tool === 'header') { ed.addHeader(g.at); return; }
      // «Код» (src/labs/codeBlock.ts): a block of code there, typed in.
      if (g.tool === 'code') { addCodeAt(ed, g.at); return; }
      const d = DEFAULTS[g.tool];
      const box = g.to && normRect(g.at, g.to);
      const it = g.tool === 'text'
        // (Dragged, «Текст рамкой»: the box, at its top left, its size; a line tall at least.)
        ? box ? ed.newItem('text', box.x, box.y, { w: Math.max(40, Math.round(box.w)), h: Math.round(box.h), tb: true }) : ed.newItem('text', g.at.x - 4, g.at.y - 14, FREE_TEXT)
        : ed.newItem(g.tool, g.at.x - d.w / 2, g.at.y - d.h / 2, g.tool === 'table' ? freshTable() : g.tool === 'mind' ? { text: MIND_TOPIC } : {});
      if (it.type === 'text') it.h = it.tb ? Math.max(it.h, itemTextHeight(it)) : itemTextHeight(it);
      if (it.type === 'table') Object.assign(it, { x: Math.round(g.at.x - it.w / 2), y: Math.round(g.at.y - it.h / 2) });
      if (it.type === 'mind') {
        const size = mindSize(it);
        Object.assign(it, size, { x: Math.round(g.at.x - size.w / 2), y: Math.round(g.at.y - size.h / 2) });
      }
      if (it.type === 'task') Object.assign(it, freshTask(board, it, g.at));
      ed.addItem(it);
      ed.ringless(it);
      ed.setTool('select');
      ed.setSelection([it.id]);
      // A new table comes with its pills out ("Перестановка в таблице", src/labs), as one dropped off the
      // rail: no cell open for typing yet, or they'd stay away.
      if (it.type === 'table') { if (labOn('tableMove')) showGrips(ed, it.id); return; }
      ed.startEditing(it.id);
      return;
    }
    case 'create': {
      const it = board.get(g.id);
      if (it) {
        const d = (it.type === 'polygon' && specialShapeSize(it.shape)) || DEFAULTS[it.type], side = ['rect', 'ellipse', 'polygon'].includes(it.type) && shapeStyle().square ? Math.max(d.w, d.h) : 0;
        const dw = side || d.w, dh = side || d.h;
        if (it.w < 10 && it.h < 10) {
          const origin = it.type === 'rect' ? ed.rectPlacementOrigin(g.origin)
            : { x: Math.round(g.origin.x - dw / 2), y: Math.round(g.origin.y - dh / 2) };
          board.update(it.id, { w: dw, h: dh, ...origin });
        } else board.update(it.id, { w: Math.max(it.w, 30), h: Math.max(it.h, 30) });
        const created = board.get(it.id);
        if (created?.type === 'frame' && overlapsFrame(created, ed.shown())) {
          board.remove([it.id]);
          board.endGesture();
          ed.setTool('select');
          ed.setSelection([]);
          return;
        }
        ed.settleNew(it.id);
      }
      board.endGesture();
      ed.setTool('select');
      ed.setSelection([g.id]);
      if (it?.type === 'frame') ed.startEditing(g.id);
      return;
    }
    case 'link': {
      if (ed.byFinger && e.type === 'pointercancel') { ed.requestRender(); return; }
      const multiple = labOn('multiLink');
      // Keep the source handles available for the next drag. The standalone tool still picks its line.
      const keepSource = multiple && ed.tool === 'select' && g.fromSide && ed.selection.has(g.from);
      if (g.target && (multiple || !board.hasLink(g.from, g.target))) {
        const target = linkBox(board.get(g.target)!);
        // Running the way the last one was made to; into the side it's let go by, as far along it (its
        // middle when near that), pinned by its sides then even if drawn without.
        const src = board.get(g.from);
        const fromContour = g.fromContour ?? (src && contourFromSide(src, g.fromSide));
        const toContour = contourAt(target, g.to, ed.cam.z, g.box);
        const { side, at } = contourPort(target, toContour, src ? center(src) : g.to) ?? anchorAt(target, g.to, 10 / ed.cam.z);
        // Both on a timeline, the tool not set another way («Угловые линии на таймлайне», src/labs): right
        // angles, out of its right side into the other's left (its right if it starts before this one does;
        // the other way, it being to the left).
        const tl = !ed.linkStyle && labOn('tlLinks') && src && timelineOf(ed, src) && timelineOf(ed, board.get(g.target)!);
        const fs: Side = g.fromSide === 'top' || g.fromSide === 'bottom' ? g.fromSide : g.fromSide ?? (src && center(target).x < center(linkBox(src)).x ? 'left' : 'right');
        const l: Link = tl
          ? { id: uid(), from: g.from, to: g.target, fromSide: fs, toSide: fs === 'right' ? (target.x >= src!.x ? 'left' : 'right') : fs === 'left' ? 'right' : side, style: 'elbow' }
          : g.fromSide || at !== 0.5 || fromContour || toContour
          ? { id: uid(), from: g.from, to: g.target, fromSide: g.fromSide ?? (src ? nearestSide(src, center(target)) : 'right'), toSide: side, ...(at !== 0.5 && { toAt: at }) }
          : { id: uid(), from: g.from, to: g.target };
        const anchor = src && g.fromSide && tabAnchor(ed.mindControls(src), g.fromSide);
        if (anchor != null) l.fromAt = anchor;
        if (fromContour) l.fromContour = fromContour;
        if (toContour) l.toContour = toContour;
        if (ed.linkStyle) l.style = ed.linkStyle;
        board.addLink({ ...l, ...fixedContourPins(l, id => board.get(id)) });
        ed.setTool('select');
        if (!keepSource) ed.setSelection([l.id]);
      } else if (!g.target && labOn('lineEnd')) {
        // Let go on nothing («Линия в пустоту», src/labs): to an unseen point there (not on its own item).
        const src = board.get(g.from);
        if (src && !pointInRect(g.to, linkBox(src))) {
          // (Curved as it was drawn: out of the side it was pulled from, into the point facing it.)
          // An arc, as it was drawn (straight or right-angled if the tool's set so); smooth, to be chosen.
          const l: Link = { id: uid(), from: g.from, to: '', fromSide: g.fromSide ?? nearestSide(src, g.to), toSide: facing(g.to, center(linkBox(src))), style: ed.linkStyle ?? 'arc' };
          l.fromContour = g.fromContour ?? contourFromSide(src, g.fromSide);
          if (g.fromSide) l.fromAt = tabAnchor(ed.mindControls(src), g.fromSide);
          board.transact(() => {
            l.to = ed.addLineEnd(g.to);
            board.addLink({ ...l, ...fixedContourPins(l, id => board.get(id)) });
          });
          ed.setTool('select');
          if (!keepSource) ed.setSelection([l.id]);
        }
      }
      ed.requestRender();
      return;
    }
    case 'linkNode':
    case 'lineCorner':
    case 'linkStretch':
      board.endGesture();
      return;
    case 'relink': {
      // Let go on another item, the arrow goes to it; taken off its item (by its head or its line) and let
      // go on none, it's gone. A click on its line just picks it.
      const l = draggedLink(board, g.id), target = g.target ? board.get(g.target) : undefined;
      // («Линия в пустоту», src/labs: the end taken was an unseen point: it goes once the end's on an item.)
      const held = l && board.get(g.start ? l.from : l.to), point = held?.pt ? held : undefined;
      // An end returned to the object at the line's other end removes the line. An unseen endpoint goes
      // with it when no other line uses that point.
      if (l && g.going && target && target.id === (g.start ? l.to : l.from)) {
        const orphan = point && !board.linkList().some((k) => k.id !== l.id && (k.from === point.id || k.to === point.id));
        board.remove(orphan ? [l.id, point.id] : [l.id]);
        ed.setSelection([]);
      }
      else if (l && g.going && target) {
        board.transact(() => {
          relinkTo(ed, l, target, g.to, !!g.start, g.box);
          if (point && !board.linkList().some((k) => k.id !== l.id && (k.from === point.id || k.to === point.id))) board.remove([point.id]);
        });
      } else if (l && (g.away || g.free) && !target && g.going && labOn('lineEnd')) {
        // Let go on nothing: the end stays there, at an unseen point (moved, if it was one already: facing
        // its other end from there, its bends gone, as it was drawn while dragged).
        if (point) board.transact(() => {
          board.update(point.id, { x: Math.round(g.to.x), y: Math.round(g.to.y) });
          const other = board.get(g.start ? l.to : l.from), mine = facing(g.to, other ? center(linkBox(other)) : g.from);
          board.relink(l.id, g.start
            ? { from: point.id, to: l.to, fromContour: undefined, fromSide: mine, toSide: l.toSide, toAt: l.toAt }
            : { from: l.from, to: point.id, toContour: undefined, fromSide: l.fromSide, fromAt: l.fromAt, toSide: mine });
          if (l.via) board.updateLink(l.id, { via: undefined });
        });
        else board.transact(() => {
          const id = ed.addLineEnd(g.to);
          // (Curved: its other end pinned to a side, as it's drawn; the point's facing it.)
          const other = board.get(g.start ? l.to : l.from), oc = other ? center(linkBox(other)) : g.from;
          const otherSide = (g.start ? l.toSide : l.fromSide) ?? (other ? nearestSide(linkBox(other), g.to) : undefined), mine = facing(g.to, oc);
          board.relink(l.id, g.start
            ? { from: id, to: l.to, fromContour: undefined, fromSide: mine, toSide: otherSide, toAt: l.toAt }
            : { from: l.from, to: id, toContour: undefined, fromSide: otherSide, fromAt: l.fromAt, toSide: mine });
        });
      } else if (l && g.away && !target && g.going) {
        board.remove([l.id]);
        ed.setSelection([]);
      }
      ed.requestRender();
      return;
    }
    case 'mindMove':
      // The branch hangs from the node it's dropped on now, on a central topic the way of the side it's
      // let go nearest to: right, left, down or up. A folded node unfolds to show it.
      if (g.target) hangBranch(ed, g.id, g.target, g.to);
      ed.requestRender();
      return;
    case 'tab':
      if (g.expandOnly || e.type === 'pointercancel') {
        ed.touch.expanded = e.type === 'pointercancel' ? null : g.side;
        ed.requestRender();
        return;
      }
      // Clicked: a copy that way (counted, for «Предложить создать элемент» to go by itself once it's known).
      ed.duplicateToward(g.side);
      copiedByBall();
      return;
    case 'lasso': {
      if (e.type !== 'pointercancel') {
        const p = ed.local(e);
        const { picked } = lassoPreview(ed, g.points, e.shiftKey, ed.toWorld(p.x, p.y));
        ed.setSelection(picked, false, false, ed.selectedComments);
        ed.setTool('select');
      }
      ed.requestRender();
      return;
    }
    case 'marquee':
      if (g.zoom) zoomToBox(ed, g.rect);
      else if (g.lockOnClick && !g.rect && e.type !== 'pointercancel') ed.revealLock(g.lockOnClick);
      ed.requestRender();
      return;
    case 'inkSpace':
      if (e.type === 'pointerup') {
        const p = ed.local(e);
        moveInkSpace(ed, g, ed.toWorld(p.x, p.y));
        finishInkSpace(ed, g);
      }
      ed.requestRender();
      return;
    case 'draw': {
      const handoff = g.native && e.type === 'pointerup' && !e.shiftKey && samePenView(g.native, ed)
        ? g.native : undefined;
      if (g.native && !handoff) releaseNativePen(g.native);
      const nativePoints = handoff && nativePenPoints(handoff, ed);
      if (g.smart && e.type === 'pointercancel') { finishSmartLine(ed); return; }
      if (!g.smart && e.shiftKey && e.type === 'pointerup') {
        const p = ed.local(e);
        addInk(ed, g.tool, inkLine(g.pts[0], ed.toWorld(p.x, p.y)));
        return;
      }
      if (!nativePoints && !g.smart && !g.end && e.type === 'pointerup' && ed.penStyle(g.tool).smoothing === 0) {
        const p = ed.local(e), end = ed.toWorld(p.x, p.y), last = g.pts[g.pts.length - 1];
        if (offlineApp && e.pointerType === 'pen' && g.tool === 'pen') {
          // A lift can report a different location (even the viewport origin). Don't
          // let that extra point change the bounds of the entire document drawing.
          const jump = Math.hypot(end.x - last.x, end.y - last.y) * ed.cam.z;
          if (jump <= 12 || (g.pts.length === 1 && (e.clientX !== 0 || e.clientY !== 0)))
            appendStylusPoint(g.pts, g.previousSample, end, ed.cam.z);
        } else if (end.x !== last.x || end.y !== last.y) g.pts.push(end);
      }
      const points = nativePoints ?? (g.end ? [...g.pts, g.end] : g.pts);
      if (g.smart) {
        const end = ed.local(e);
        const raw = [...g.pts, ed.toWorld(end.x, end.y)];
        if (g.head && appendSmartHead(ed, raw)) return;
        if (addSmartStroke(ed, raw, g.shaft)) return;
      }
      addInk(ed, g.tool, points, g.smart);
      if (handoff) {
        // Keep the preview until the board also paints a fallback WebView stroke.
        ed.requestRender();
        releaseNativePen(handoff, true);
      }
      return;
    }
    case 'erase':
      if (g.pendingTouch && e.type === 'pointerup') eraseAlong(ed, g.last, g.last);
      board.endGesture();
      return;
  }
}

// Bake the turn into the path in the same undo step. Curves keep their bends,
// and the new bounds follow the actual points rather than the old rectangle.
function finishSmartTurn(ed: Editor, id: string) {
  const it = ed.board.get(id);
  if (it?.rot && (it.type === 'polygon' || it.type === 'ink')) {
    const nodes = nodesOf(it).map(n => ({
      ...n, p: fromLocal(it, n.p), i: fromLocal(it, n.i), o: fromLocal(it, n.o),
    }));
    ed.board.update(id, { ...shapedBy(it, nodes), rot: undefined });
  }
  if (ed.canvas) ed.canvas.style.cursor = '';
  ed.requestRender();
}

/** Drops the gesture going on (a second finger came, starting a pinch): a figure being drawn out
 *  goes, what was changed stays one undo step. */
export function cancelGesture(ed: Editor): void {
  const g = ed.gesture;
  if (!g) return;
  if (g.type === 'feedback' && g.moved) ed.board.endGesture();
  if (g.type === 'nib' && ed.feedbackArrow) cancelNib(ed);
  if (g.type === 'opinionDrag') ed.setCursor('default', true);
  if (g.type === 'todoDrag') {
    stopTodoPeek(g);
    if (ed.canvas) ed.canvas.style.cursor = '';
  }
  if (g.type === 'rotate' && g.smart) finishSmartTurn(ed, g.id);
  if (g.type === 'draw' && g.native) releaseNativePen(g.native);
  if (g.type === 'draw' && g.head) finishSmartLine(ed);
  if (g.type === 'create') { ed.board.remove([g.id]); ed.board.endGesture(); }
  if ((g.type === 'drag' && g.moved) || g.type === 'resize' || g.type === 'rotate' || g.type === 'erase' || g.type === 'tableLine' || g.type === 'linkNode' || g.type === 'linkStretch' || g.type === 'lineCorner' || g.type === 'pathNode') ed.board.endGesture();
  ed.gesture = null;
  ed.setMoving(false);
  ed.setPicking(false);
  ed.setLinking(false);
  ed.requestRender();
}

const straightNode = (p: Point): PathNode => ({ p, i: p, o: p });

// Keep raw strokes visible until the pause after the last pen lift.
export interface PendingLine {
  parts: { shape: SmartShape; points: Point[]; wings: number }[];
  strokes: InkStroke[];
  timer?: ReturnType<typeof setTimeout>;
}

function waitForHead(ed: Editor, line: PendingLine) {
  clearTimeout(line.timer);
  ed.pendingLine = line;
  line.timer = setTimeout(() => finishSmartLine(ed), 358);
  ed.requestRender();
}

export function finishSmartLine(ed: Editor) {
  const line = ed.pendingLine;
  if (!line) return;
  clearTimeout(line.timer);
  ed.pendingLine = undefined;
  // Wait for the whole sequence before fitting shorter partial contours.
  for (let i = 0; i < line.parts.length; i++) {
    const part = line.parts[i];
    let loop: SmartShape | null = null;
    for (let n = Math.min(10, line.parts.length - i); n >= 2; n--) {
      const batch = line.parts.slice(i, i + n);
      if (batch.some(p => p.wings === 3 || !['line', 'arc', 'corner'].includes(p.shape.kind))) continue;
      loop = recognizeLoop(batch.map(p => p.points), ed.cam.z);
      if (loop) { i += n - 1; break; }
    }
    if (loop) {
      commitSmartShape(ed, loop, line.strokes[0]);
      continue;
    }
    const shape = part.shape;
    commitSmartShape(ed, shape.kind === 'line' && part.wings === 3
      ? { kind: 'arrow', a: shape.a, b: shape.b } : shape, line.strokes[0]);
  }
  ed.requestRender();
}

export function beginSmartHead(ed: Editor, w: Point): boolean {
  const line = ed.pendingLine;
  if (!line) return false;
  clearTimeout(line.timer);
  ed.gesture = { type: 'draw', tool: 'pen', smart: true, head: true, pts: [w] };
  return true;
}

function appendSmartHead(ed: Editor, points: Point[]): boolean {
  const line = ed.pendingLine;
  if (!line) return false;
  const last = line.parts[line.parts.length - 1];
  const shaft = last.shape;
  const wings = shaft.kind === 'line' ? headWings(points, shaft.a, shaft.b, ed.cam.z) : 0;
  if (wings) last.wings |= wings;
  else {
    const shape = recognizeStroke(points, ed.cam.z);
    if (!shape) {
      if (shaft.kind === 'line' && points.every(p => Math.hypot(p.x - shaft.b.x, p.y - shaft.b.y) * ed.cam.z <= 10)) {
        waitForHead(ed, line);
        return true;
      }
      finishSmartLine(ed);
      return false;
    }
    line.parts.push({ shape, points, wings: shape.kind === 'line' ? shape.wings ?? 0 : 0 });

  }
  line.strokes.push({ ...line.strokes[0], pts: points });
  waitForHead(ed, line);
  return true;
}

function attachHead(ed: Editor, line: Item | undefined, points: Point[]): boolean {
  if (!line || line.type !== 'ink' || !line.sharp || line.rot || line.host || isLocked(line)
    || line.pts?.length !== 4 || line.bends || line.ph) return false;
  const [first, last] = inkNodes(line);
  if (!matchesHead(points, first.p, last.p, ed.cam.z)) return false;
  const nodes = arrowPoints(first.p, last.p).map(straightNode);
  ed.board.update(line.id, { ...shapedBy(line, nodes), smartInk: true, smartArrow: true });
  ed.setSelection([line.id]);
  return true;
}

function addSmartStroke(ed: Editor, points: Point[], shaft?: string): boolean {
  if (shaft && attachHead(ed, ed.board.get(shaft), points)) return true;
  const shape = recognizeStroke(points, ed.cam.z);
  if (!shape) return false;
  const style = ed.drawStyle('pen', true);
  if (style.op === 0) return true;
  if (shape.kind === 'line' || shape.kind === 'corner' || shape.kind === 'arc') {
    waitForHead(ed, { parts: [{ shape, points, wings: shape.kind === 'line' ? shape.wings ?? 0 : 0 }], strokes: [{ pts: points, ...style }] });
    return true;
  }
  return commitSmartShape(ed, shape, style);
}

function commitSmartShape(ed: Editor, shape: SmartShape, style: Pick<InkStroke, 'width' | 'color' | 'op'>): boolean {
  const sw = style.width;
  const outline = { smartShape: true, color: 'none', sc: style.color, so: style.op ?? 1, sw };
  let item: Item;
  if (shape.kind === 'ellipse') {
    item = ed.newItem('ellipse', 0, 0, { ...outline, ...shape.box, rot: shape.rot || undefined });
  } else if (shape.kind === 'polygon') {
    item = ed.newItem('polygon', 0, 0, { ...outline, shape: undefined, rad: 0,
      ...shapedBy({ type: 'polygon', w: 1 }, snapSides(shape.corners, gridKind(), ed.cam.z).map(straightNode)) });
  } else {
    const [a, b] = shape.kind === 'arrow' || shape.kind === 'line' ? snapSides([shape.a, shape.b], gridKind(), ed.cam.z) : [shape.a, shape.b];
    const nodes = shape.kind === 'arrow' ? arrowPoints(a, b).map(straightNode)
      : shape.kind === 'corner' ? [shape.a, shape.tip, shape.b].map(straightNode)
      : [{ ...straightNode(shape.a), bend: shape.bend }, straightNode(shape.b)];
    item = ed.newItem('ink', 0, 0, { color: style.color, fo: style.op, sharp: true, smartInk: true, smartArrow: shape.kind === 'arrow' || undefined,
      ...shapedBy({ type: 'ink', w: 1, iw: 1, sw }, nodes) });
  }
  ed.addItem(item);
  ed.setSelection([item.id]);
  return true;
}

/** Turns a drawn line into an ink item boxed around it, its points kept relative to the box. */
function addInk(ed: Editor, tool: PenTool, drawn: Point[], smart = false): void {
  const style = ed.drawStyle(tool, smart), sw = style.width;
  // What hardly changes its shape left out (within 0.6 of a pixel on screen): fewer points, a smoother curve through them.
  const pts = style.rawInk ? drawn : simplified(drawn, 0.6 / ed.cam.z);
  // Fully see-through, nothing would show: no line left lying about unseen.
  if (style.op === 0) return;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const p of pts) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }
  const x = Math.floor(x1 - sw / 2), y = Math.floor(y1 - sw / 2);
  const w = Math.ceil(x2 + sw / 2) - x, h = Math.ceil(y2 + sw / 2) - y;
  const r = (v: number) => Math.round(v * 10) / 10;
  const stroke = ed.newItem('ink', x, y, {
    // At 400% zoom, rounding a 0.2 px pen stroke from 0.05 to 0.1 board units doubles its width.
    w, h, iw: w, smartInk: smart || undefined, sw: tool === 'pen' ? sw : r(sw), color: style.color, hl: tool === 'marker' || undefined, fo: style.op,
    rawInk: style.rawInk || undefined,
    pts: pts.flatMap((p) => style.rawInk ? [p.x - x, p.y - y] : [r(p.x - x), r(p.y - y)]),
  });
  if (smart || !appendDocInk(ed, stroke)) ed.addItem(stroke);
}

/** A line's points with those it hardly turns at left out (Ramer–Douglas–Peucker): none further than `eps`
 *  off the line through the ones kept either side. */
function simplified(pts: Point[], eps: number): Point[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!, a = pts[i], b = pts[j], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    let far = -1, most = eps;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs(dy * (pts[k].x - a.x) - dx * (pts[k].y - a.y)) / len;
      if (d > most) { most = d; far = k; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([i, far], [far, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

/** Removes every stroke the eraser touches between two points, checked at steps narrower than the eraser. */
export function eraseAlong(ed: Editor, a: Point, b: Point): void {
  // "Ластик кружком" (src/labs): only what's under its circle.
  if (labOn('softEraser') && !eraserStyle().whole) { eraseArea(ed, a, b); return; }
  const tol = 8 / ed.cam.z, steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / tol));
  const gone = new Set<string>();
  for (const it of ed.board.list()) {
    if (it.docMarks) eraseDocMarks(ed, it, a, b, tol, true);
    if (it.docInk) { eraseDocInk(ed, it, a, b, tol, true); continue; }
    const hit = eraseSmart(ed, it, a, b, tol);
    if (hit !== undefined) {
      if (hit) gone.add(it.id);
      continue;
    }
    if (it.type !== 'ink' || isLocked(it)) continue;
    const box = { x: it.x - tol, y: it.y - tol, w: it.w + tol * 2, h: it.h + tol * 2 };
    for (let i = 0; i <= steps; i++) {
      const p = { x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps };
      if (pointInRect(toLocal(it, p), box) && nearInk(it, p, tol)) { gone.add(it.id); break; }
    }
  }
  if (gone.size) ed.board.remove(gone);
}

/** Moving a pin on the same object keeps the identities of both ends, including their tips. */
function relinkTo(ed: Editor, l: Link, on: Item, p: Point, start: boolean, box = false): void {
  const board = ed.board, from = start ? l.to : l.from, target = linkBox(on);
  const same = target.id === (start ? l.from : l.to);
  if (!same && !labOn('multiLink') && board.hasLink(from, target.id)) return;
  const keep = board.get(from), pin = contourAt(target, p, ed.cam.z, box);
  const { side, at } = contourPort(target, pin, keep ? center(keep) : p) ?? anchorAt(target, p, 10 / ed.cam.z);
  const sided = !!l.fromSide || at !== 0.5 || !!pin;
  const otherSide = (start ? l.toSide : l.fromSide) ?? (keep ? nearestSide(linkBox(keep), center(target)) : undefined);
  const mine = sided ? side : undefined, pos = sided && at !== 0.5 ? at : undefined;
  const commit = (ends: Parameters<typeof board.relink>[1]) => {
    const pins = fixedContourPins({ ...l, ...ends }, id => board.get(id));
    board.relink(l.id, { ...ends, ...pins });
  };
  if (same && start) {
    commit({ from: l.from, to: l.to, fromSide: mine, fromAt: pos, fromContour: pin, toSide: sided ? otherSide : undefined });
    return;
  }
  if (!same) {
    if (start && l.elbowCorners) {
      const count = (linkShape(l, id => board.get(id))?.pts.length ?? 2) - 2;
      board.updateLink(l.id, { elbowCorners: Array.from({ length: count }, (_, i) => l.elbowCorners![count - 1 - i] ?? null) });
    }
    const tips = relinkTips(l, start);
    if (Object.keys(tips).length) board.updateLink(l.id, tips);
  }
  commit({
    from, to: target.id, fromSide: sided ? otherSide : undefined, fromAt: start ? l.toAt : l.fromAt,
    fromContour: start ? l.toContour : l.fromContour, toSide: mine, toAt: pos, toContour: pin,
  });
}

/** «Линия в пустоту» (src/labs): the side of a point (of no size) facing `to`. */
function facing(at: Point, to: Point): Side {
  const dx = to.x - at.x, dy = to.y - at.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'bottom' : 'top';
}
