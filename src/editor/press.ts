import { contourAt, contourFromSide, contourPort, nearContour } from '../labs/contourLinks';
import { firstInstance } from '../model/components';
import { insideInstance } from '../labs/groups';
import { presentationToPick } from '../labs/presentation';
import { canDragWindow, startWindowDrag } from '../labs/windowDrag';
import { SELECTION_PREVIEW_PX } from '../device';
import type { Item } from '../model/types';
import type { TableLine } from '../model/table';
import { colsOf, rowsOf } from '../model/table';
import { center, hitItem, instanceBounds, linkShape, onAudioButton, pointInRect } from '../canvas/geometry';
import { frameTitleAt } from '../canvas/renderer';
import { taskButtonAt } from './tasks';
import { tabAt, tabsFor } from '../labs/sideTabs';
import { taskPartAt } from '../canvas/task';
import { copyCode, onCodeCopy } from '../labs/codeBlock';
import { onFormButton } from '../labs/formObject';
import { pollPartAt, pressPoll } from '../labs/poll';
import { addStage, headerAt, newCardAt } from '../labs/kanban';
import { headerPartAt } from '../labs/header';
import { askPage, docBoxAt, pagerAt, turnPage } from '../labs/docPage';
import { marginSide } from '../labs/pageSwipe';
import { offPad } from '../labs/stickyPad';
import { paraAt, setPara } from '../model/textLinks';
import { toggleAudio } from '../canvas/audio';
import { smartTarget, anyDotAt, dotAt, inFirstHalf, linkHandleAt, foldBadgeAt, frameButtonUnder, offComponent, sideAt, linkEndAt, onHandle, onInstanceGlyph, onRotate, onTopRight, onTopLeft, onBottomLeft, plusAt, rootPlusAt, ringAt, tickAt, pickedUnder, textExpansionAt } from './hover';
import { grabbableLine } from './tables';
import { beginInkSpace } from '../labs/docInkSpace';
import { inkDocument } from '../labs/docInk';
import { beginNativePen } from '../labs/nativePen';
import { beginSmartHead, finishSmartLine, cancelGesture, eraseAlong } from './gestures';
import { isPoly } from './tools';
import type { Editor } from './editor';
import { pressOpinion } from '../labs/opinion';
import { pressTodo, todoView } from '../labs/todo';
import { startMindRingDrag } from '../labs/mindRingDrag';
import { isLocked, labOn } from '../labs/labs';
import { under } from '../labs/clickThrough';
import { zoomBoxHeld } from '../labs/zoomBox';
import { lineCornerAt } from '../labs/lineCornerHandles';
import { pressFeedback } from '../labs/feedbackArrow';
import { nibPress } from '../labs/nib';
import { nodeEditing, penGripAt, pressPenGrip, pressNode } from '../labs/paths';
import { componentLinkAt, linkPartAt, openLink } from '../labs/textLink';
import { pickLineObject } from '../labs/linkJoint';
import { commentTarget, startComment } from '../labs/comments';

function startTransform(ed: Editor, e: PointerEvent, w: { x: number; y: number }, single: Item | null | undefined, items: Item[]) {
  if (!ed.hasSelectionHandles(single)) return false;
  const board = ed.board;
  if (onRotate(ed, single, w)) {
    board.beginGesture();
    const c = center(single);
    // A frame turns with everything it holds, which keeps a list from then on.
    if (single.type === 'frame' && !single.members) board.update(single.id, { members: ed.membersOf(single) });
    const held = single.type === 'frame' ? [...ed.carried([single]).keys()].filter((id) => id !== single.id) : [];
    ed.gesture = {
      type: 'rotate', id: single.id, c, a0: Math.atan2(w.y - c.y, w.x - c.x), rot0: single.rot ?? 0,
      held: held.map((id) => board.get(id)!).map((i) => ({ id: i.id, c: center(i), rot0: i.rot ?? 0 })),
    };
    ed.setMoving(true);
    return true;
  }
  // A side stretches it one way only (see sideAt).
  const side = sideAt(ed, single, w);
  const topLeft = !side && onTopLeft(ed, single, w);
  const bottomLeft = !side && !topLeft && onBottomLeft(ed, single, w);
  const topRight = onTopRight(ed, single, w);
  if (!ed.linesOnly(single) && (side || topLeft || bottomLeft || topRight || onHandle(ed, single, w))) {
    board.beginGesture();
    // A component stretched by hand gets room of its own, its frame first as it's seen: round what it holds.
    if (single.comp && !single.air) ed.reframeComponent(single.id, instanceBounds(single, items), true);
    const orig = board.get(single.id) ?? single;
    // A timeline by its right side or corner with Cmd: its step («Масштаб таймлайна», src/labs), what's on it as it is now.
    const scale = single.tl && labOn('tlScale') && (e.metaKey || e.ctrlKey) && (side === 'w' || (!side && !topLeft && !bottomLeft))
      ? (single.members ?? []).map((m) => board.get(m)).filter((i): i is Item => !!i).map((i) => ({ ...i })) : undefined;
    // A folded frame is a fixed-height bar: its corner changes only its width, like a closed task.
    const only = side ?? (topLeft ? 'tl' : bottomLeft ? 'bl' : single.type === 'frame' && single.fold ? 'w' : topRight ? 'tr' : undefined);
    ed.gesture = { type: 'resize', id: single.id, start: w, orig: { ...orig }, box: single.inst ? instanceBounds(orig, items) : undefined, only, scale };
    ed.setMoving(true);
    return true;
  }
  return false;
}

function startSmartControl(ed: Editor, w: { x: number; y: number }, target: NonNullable<ReturnType<typeof smartTarget>>, allowHead: boolean) {
  const board = ed.board, items = board.list();
  const picked = ed.selection.size === 1 ? board.get([...ed.selection][0]) : undefined;
  const { it } = target;
  if (target.kind === 'grip') {
    if (picked?.id !== it.id) ed.setSelection([it.id]);
    pressPenGrip(ed, it, target.grip, w);
  } else if (target.kind === 'rotate') {
    const c = center(it);
    board.beginGesture();
    ed.gesture = { type: 'rotate', smart: true, id: it.id, c,
      a0: Math.atan2(w.y - c.y, w.x - c.x), rot0: it.rot ?? 0, held: [] };
    ed.setMoving(true);
  } else if (target.kind === 'resize') {
    board.beginGesture();
    ed.gesture = { type: 'resize', id: it.id, start: w, orig: { ...it }, only: target.only };
    ed.setMoving(true);
  } else {
    ed.setSelection([it.id]);
    ed.gesture = { type: 'drag', start: w, orig: ed.dragSet(items), moved: false, id: it.id, dbl: false,
      headTrace: allowHead && it.type === 'ink' && it.pts?.length === 4 && !it.bends ? [w] : undefined };
  }
  // A stationary repeat selects the next drawing. A drag still belongs to
  // the selected drawing, including its edges and control points.
  const g = ed.gesture;
  if (picked?.id === it.id && (g?.type === 'drag' || g?.type === 'pathNode')) g.smartClick = w;
}

// Fingers may transform the selection, but never start a stroke or arrowhead.
export function dragByFinger(ed: Editor, e: PointerEvent, start: { x: number; y: number }): boolean {
  const w = ed.toWorld(start.x, start.y);
  const ctx = ed.canvas?.getContext('2d');
  const items = ed.shown();
  const item = (ctx && frameTitleAt(ctx, items, w, ed.cam.z)) ?? pickedUnder(ed, w) ?? hitItem(items, w, ed.cam.z);
  const hit = presentationToPick(ed, item) ?? item;
  const picked = ed.selection.size === 1 ? ed.board.get([...ed.selection][0]) : undefined;
  ed.touch.use(e);
  ed.touch.heldForSelection = false;
  if (picked && !isLocked(picked)) {
    const control = ed.tool === 'smart' ? smartTarget(ed, w, hit ?? null) : undefined;
    if (control?.it.id === picked.id) {
      startSmartControl(ed, w, control, false);
      ed.pointers.set(e.pointerId, start);
      return true;
    }
    if (startTransform(ed, e, w, picked, ed.board.list())) {
      ed.pointers.set(e.pointerId, start);
      return true;
    }
  }
  const space = beginInkSpace(ed, hit, w);
  if (space) {
    ed.setSelection([]);
    ed.pointers.set(e.pointerId, start);
    ed.gesture = space;
    ed.requestRender();
    return true;
  }
  if (!hit || isLocked(hit)) return false;
  const host = hit.host && !ed.selection.has(hit.id) ? ed.board.get(hit.host) : undefined;
  const target = host ?? hit;
  if (isLocked(target)) return false;
  finishSmartLine(ed);
  ed.stopEditing();
  if (!ed.selection.has(target.id)) ed.setSelection([target.id]);
  const orig = ed.dragSet(ed.board.list());
  if (!orig.size) return false;
  ed.pointers.set(e.pointerId, start);
  ed.gesture = { type: 'drag', start: w, orig, moved: false, id: target.id, dbl: false };
  return true;
}

export function selectByFinger(ed: Editor, w: { x: number; y: number }): void {
  finishSmartLine(ed);
  ed.stopEditing();
  const hit = pickedUnder(ed, w) ?? hitItem(ed.shown(), w, ed.cam.z);
  const feedback = hit && ed.feedbackView().anchors.has(hit.host ?? hit.id);
  const link = ed.linkAt(w, hit);
  const picked = ed.selection.size === 1 ? ed.board.get([...ed.selection][0]) : undefined;
  const host = hit?.host && picked?.id !== hit.host && picked?.host !== hit.host ? hit.host : undefined;
  const next = ed.tool === 'smart' && picked ? under(ed, picked.id, w) : null;
  const id = (feedback ? undefined : presentationToPick(ed, hit, link)?.id) ?? next?.id ?? link?.id ?? host ?? hit?.id;
  ed.setSelection(id ? [id] : []);
  ed.requestRender();
}

/** A press on the board: works out what it starts (a gesture followed till it's let go) or does at
 *  once, from the tool, what's under it and what's selected. */
export function press(ed: Editor, e: PointerEvent): void {
  const board = ed.board;
  ed.touch.cancelHold();
  ed.touch.heldForSelection = false;
  ed.touch.use(e);
  const previousRing = ed.touch.ring;
  if (previousRing) { ed.touch.ring = null; ed.requestRender(); }
  // (Anything but a table's line taken: its lines waited for again, see Editor.linesWarm; kept for a line.)
  const warm = ed.linesWarm;
  ed.linesWarm = null;
  // (Typing in a table's cell, one of its lines taken too: done with the typing, its lines alone moved then,
  // see Editor.linesOnly.)
  if (!zoomBoxHeld() && pressFeedback(ed, e)) return;
  const wasEditing = ed.editingId;
  const previous = wasEditing ? board.get(wasEditing) : undefined;
  const beforeTodo = previous?.todo ? todoView(ed, previous) : undefined;
  ed.stopEditing();
  // The first click after dragging a callout restores its panel instead of picking through it.
  const wasNudged = ed.nudged;
  ed.setNudged(false);
  // Same as in newItem: once someone works on the board, leave the camera to them.
  ed.needsFit = false;
  const sp = ed.local(e);
  if (!ed.canvas!.hasPointerCapture(e.pointerId)) ed.canvas!.setPointerCapture(e.pointerId);
  ed.pointers.set(e.pointerId, sp);

  if (ed.pointers.size === 2) {
    ed.touch.expanded = null;
    ed.offComponent = null;
    cancelGesture(ed);
    const [p, q] = [...ed.pointers.values()];
    ed.gesture = { type: 'pinch', d0: Math.hypot(p.x - q.x, p.y - q.y) || 1, z0: ed.cam.z, anchor: ed.toWorld((p.x + q.x) / 2, (p.y + q.y) / 2) };
    return;
  }
  if (ed.pointers.size > 2) return;

  const w = ed.toWorld(sp.x, sp.y);
  // Finishing a pending line below can select it during this very press.
  const selectedAtPress = ed.selection.size > 0;
  if (ed.pendingLine) {
    if (ed.tool === 'smart' && e.button === 0 && !ed.spaceDown && !zoomBoxHeld() && beginSmartHead(ed, w)) return;
    finishSmartLine(ed);
  }
  const items = board.list();
  // A frame takes clicks anywhere on its empty area, but links drawn across it come first.
  // What's picked is taken first, over what lies on it (see pickedUnder); Shift picks what's on it.
  const ctx = ed.tool === 'select' && e.button === 0 && !ed.spaceDown && !e.shiftKey && !zoomBoxHeld()
    ? ed.canvas?.getContext('2d') : null;
  const corner = ctx && lineCornerAt(ed, w, e.metaKey || e.ctrlKey);
  if (corner) {
    board.beginGesture();
    ed.gesture = corner;
    ed.canvas!.style.cursor = 'grabbing';
    ed.requestRender();
    return;
  }
  let hit = (e.button === 0 && !e.shiftKey ? pickedUnder(ed, w) : null) ?? hitItem(ed.shown(), w, ed.cam.z);
  const feedback = hit && ed.feedbackView().anchors.has(hit.host ?? hit.id);
  const title = ctx && !feedback ? frameTitleAt(ctx, ed.shown(), w, ed.cam.z) : null;
  const link = ed.linkAt(w, hit);
  if (link) hit = null;
  // Inside the frame the plaque can overlap content and resize handles. Keep
  // dragging available, and rename only on release after a double press.
  const titleCorner = title && ed.selection.size === 1 && ed.selection.has(title.id) && !isLocked(title)
    && (onRotate(ed, title, w) || onTopRight(ed, title, w));
  // An initial press on slide content grabs the whole presentation like its
  // title, before hyperlinks, table cells or other child controls can act.
  const deck = ctx && !feedback && presentationToPick(ed, title ?? hit, title ? null : link);
  const frame = deck ?? title;
  if (frame && !isLocked(frame) && !titleCorner && !ed.pickForLink && !e.altKey && !e.metaKey && !e.ctrlKey) {
    ed.offComponent = ed.compHere && offComponent(ed, w, frame) ? { ...sp, id: ed.compHere } : null;
    const now = performance.now();
    const dbl = !deck && ed.lastTap.id === frame.id && (now - ed.lastTap.t < 380 || e.detail >= 2);
    ed.lastTap = { id: frame.id, t: now };
    const fresh = !ed.selection.has(frame.id), was = fresh ? [...ed.selection] : undefined;
    if (fresh) { ed.setPicking(true); ed.setSelection([frame.id]); }
    ed.gesture = { type: 'drag', start: w, orig: ed.dragSet(items), moved: false, id: frame.id, dbl, frameTitle: dbl, fresh, was };
    return;
  }
  const selected = ed.selection.size === 1 ? ed.viewItem([...ed.selection][0]) : undefined;
  const picked = ed.hasSelectionHandles(selected) ? selected : undefined;
  if (e.button === 0 && ed.pickForLink && pickLineObject(ed, hit)) return;
  // Resolve the visible control once, before the background or an existing line can take the press.
  const selecting = ed.tool === 'select' && e.button === 0 && !ed.spaceDown && !zoomBoxHeld();
  if (selecting && !wasEditing && hit && textExpansionAt(ed, hit, w) !== null) {
    ed.gesture = { type: 'expandText', id: hit.id };
    return;
  }
  const tab = selecting && tabsFor(picked, ed.editingId, ed.cam.z) && !ed.scalesTimeline(picked) && !ed.linesOnly(picked)
    ? ed.byFinger ? ed.touch.tabAt(ed.mindControls(picked), w, ed.cam.z) : onHandle(ed, picked, w) ? null : tabAt(ed, picked, w)
    : null;
  const dot = selecting && !tab && picked && !isLocked(picked) && !ed.editingId ? dotAt(ed, picked, w) : null;
  // A locked surface acts like empty canvas on drag. Only a click reveals its badge.
  const owner = hit?.host ? board.get(hit.host) : undefined;
  const locked = selecting && !link ? [title, owner, hit].find(it => it && isLocked(it)) : undefined;
  if (locked) hit = null;
  // Off the component being changed here: a click ends that once let go (see Editor.onPointerUp).
  ed.offComponent = ed.compHere && ed.tool === 'select' && e.button === 0 && !ed.spaceDown && !zoomBoxHeld() && offComponent(ed, w, hit)
    ? { ...sp, id: ed.compHere } : null;
  // A gap moves the open component like its title. Shift or a long touch still
  // starts a marquee scoped to its contents.
  const active = ed.compHere ? board.get(ed.compHere) : undefined;
  const component = active?.comp && !active.stowed && !active.fold ? active.id : undefined;
  const insideComponent = hit && hit.id === component && ed.tool === 'select' && e.button === 0
    && !ed.spaceDown && !e.altKey && pointInRect(w, instanceBounds(hit, items)) ? hit : undefined;
  if (insideComponent && e.shiftKey) hit = null;
  // An arrowhead taken hold of leads its arrow to another item, let go on it.
  // A picked link's node is moved, or a new one pulled out of a stretch's middle; a node pressed twice
  // quickly goes.
  const handle = ed.tool === 'select' && e.button === 0 && !e.shiftKey && !ed.spaceDown && !ed.editingId ? linkHandleAt(ed, w) : null;
  if (handle) {
    const via = [...(board.getLink(handle.id)?.via ?? [])], now = performance.now(), key = `${handle.id}:${handle.node}`;
    if (handle.node !== undefined && ed.lastTap.id === key && now - ed.lastTap.t < 380) {
      via.splice(handle.node, 1);
      board.updateLink(handle.id, { via: via.length ? via : undefined });
      ed.lastTap = { id: '', t: 0 };
      return;
    }
    ed.lastTap = { id: key, t: now };
    board.beginGesture();
    // A right-angled one: the stretch pressed moves across, the route kept square.
    const l = board.getLink(handle.id), shape = l && linkShape(l, (id) => board.get(id));
    if (l?.style === 'elbow' && shape) {
      ed.gesture = { type: 'linkStretch', id: l.id, k: handle.at!, pts: shape.pts, start: w };
      return;
    }
    // A new one only once it's pulled out (a click on a stretch's middle leaves the line as it is).
    ed.gesture = { type: 'linkNode', id: handle.id, node: handle.node ?? handle.at!, via, add: handle.node === undefined };
    return;
  }
  const newLine = (tab || dot) && labOn('multiLink');
  const end = selecting && !e.shiftKey && !ed.editingId && !newLine ? linkEndAt(ed, w) : null;
  if (end) {
    ed.setSelection([end.link.id]);
    ed.gesture = { type: 'relink', id: end.link.id, from: w, to: w, target: null, start: end.start };
    // Held: the open hand closes.
    ed.canvas!.style.cursor = 'grabbing';
    return;
  }
  // First pick the instance; the next press enters it, without depending on double-click timing.
  // With a child picked, its siblings can be picked directly too. Shift keeps group selection, and
  // Alt the whole instance, to drag a copy of it.
  // A card stays selected as a whole. Double-click targets are resolved on release.
  if (hit?.host) {
    const card = ed.viewItem(hit.host);
    if (card && ed.cardParts(card)) hit = card;
  }
  const siblings = insideInstance(hit?.host, ed.selection, id => board.get(id));
  // Keep the closed parent (solid diamond) whole until one of its children is selected.
  let parent = false;
  if (hit && ed.tool === 'select' && e.button === 0 && !ed.spaceDown && !zoomBoxHeld()
      && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
    const owner = hit.host ? board.get(hit.host) : hit;
    const source = owner?.inst && !owner.inst.startsWith('@') ? board.get(owner.inst) : undefined;
    if (!siblings && owner && source?.comp && source.stowed && !source.obj && firstInstance(source, items)?.id === owner.id) {
      hit = owner;
      parent = true;
    }
  }
  const inside = !!hit?.host && !e.altKey
    && (siblings || (!e.shiftKey && ed.selection.size === 1 && ed.selection.has(hit.host)));
  const entering = inside && !!hit && !ed.selection.has(hit.id);
  if (hit?.host && !ed.selection.has(hit.id) && !inside) hit = board.get(hit.host) ?? hit;

  // A finger on the empty board moves the board, but not on the controls of what's selected (its
  // resize handle, link dots, turning corner, mind map buttons), on a folded mind map node's count
  // or on a table's line.
  if (ed.tool === 'smart' && e.button === 0 && !ed.spaceDown && !zoomBoxHeld()) {
    const target = smartTarget(ed, w, hit);
    if (target) {
      startSmartControl(ed, w, target, true);
      return;
    }
    if (selectedAtPress && !hit && !link) {
      ed.setSelection([]);
      ed.requestRender();
      return;
    }
  }
  if (picked && ed.tool === 'select' && e.button === 0 && !ed.spaceDown && !zoomBoxHeld() && labOn('nib')) {
    const grip = penGripAt(ed, picked, w);
    if (grip) { pressPenGrip(ed, picked, grip, w); return; }
  }
  // A path handle can sit over empty canvas. Give it the touch before starting a pan.
  if (ed.byFinger && ed.tool === 'select' && !ed.spaceDown && !zoomBoxHeld() && nodeEditing() && pressNode(ed, sp, w)) return;
  if (ed.byFinger) {
    // Remember whether the ball was already open before this finger went down.
    const expandOnly = ed.touch.expanded !== tab;
    ed.touch.expanded = tab;
    ed.requestRender();
    if (picked && tab) {
      ed.gesture = { type: 'tab', id: picked.id, side: tab, start: w, expandOnly };
      return;
    }
  }
  // Check before empty-space panning: the base of a branch lies outside the node.
  const touchRing = ed.byFinger && ed.tool === 'select' && !wasEditing
    && (hit?.type !== 'mind' || previousRing) ? ringAt(ed, w) : null;
  const onControl = !!touchRing || !!tab || !!dot || (!!picked && !ed.editingId && !isLocked(picked) && (onHandle(ed, picked, w) || onTopRight(ed, picked, w) || onTopLeft(ed, picked, w) || onBottomLeft(ed, picked, w) || onRotate(ed, picked, w) || !!sideAt(ed, picked, w))) || (!wasEditing && !!ed.plusNode() && !!plusAt(ed, ed.plusNode()!, w))
    // A permanently visible root plus also takes a tap before empty-space panning.
    || (!wasEditing && !hit && ed.byFinger && !!rootPlusAt(ed, w))
    || !!foldBadgeAt(ed, w) || !!tickAt(ed, w);
  const empty = ed.tool === 'select' && e.button === 0 && !ed.spaceDown && !e.shiftKey && !hit && !link && !onControl
    && !grabbableLine(ed, w, hit, e.pointerType) && !ed.editingId
    // (Nor a document's pager under it: pressed twice there, two pages turned, not everything shown.)
    && !(labOn('docPage') && pagerAt(board.list(), w))
    // With Z held ("Зум рамкой"), anywhere is as the empty board.
    || (e.button === 0 && !ed.spaceDown && zoomBoxHeld());
  const windowDrag = empty && selecting && !insideComponent && !locked && !title && !wasEditing &&
    !ed.pickForLink && e.metaKey && !e.altKey && !e.ctrlKey && e.pointerType === 'mouse' &&
    labOn('windowDrag') && canDragWindow();
  // Pressed twice on the empty board: everything on it comes into view, as with the "show all" button.
  if (empty && !insideComponent && !locked && !windowDrag) {
    const now = performance.now(), last = ed.lastEmpty;
    ed.lastEmpty = { t: now, x: sp.x, y: sp.y };
    if (now - last.t < 380 && Math.hypot(sp.x - last.x, sp.y - last.y) < 12) {
      ed.lastEmpty = { t: 0, x: 0, y: 0 };
      ed.fit();
      return;
    }
  }
  const marqueeScope = () => ({
    component, within: insideComponent ? new Set(ed.carried([insideComponent]).keys()) : undefined,
  });
  const startMarquee = () => {
    ed.lastTap = { id: '', t: 0 };
    if (!e.shiftKey) ed.setSelection([]);
    ed.gesture = { type: 'marquee', ...marqueeScope(), start: w, base: new Set(ed.selection),
      basePins: ed.selectedComments, rect: null, lockOnClick: e.shiftKey ? undefined : locked?.id };
  };
  const holdForMarquee = () => {
    const pending = ed.gesture;
    if (pending?.type !== 'pan' && pending?.type !== 'drag') return;
    ed.touch.beginHold(() => {
      if (ed.gesture !== pending || pending.moved || ed.pointers.size !== 1 || !ed.pointers.has(e.pointerId) || ed.tool !== 'select') return;
      ed.touch.heldForSelection = true;
      ed.canvas?.classList.remove('panning');
      ed.offComponent = null;
      ed.pickedLines = [];
      ed.setSelection([]);
      // Show a small box around the fingertip until it starts moving.
      const r = SELECTION_PREVIEW_PX / (2 * ed.cam.z);
      ed.gesture = { type: 'marquee', ...marqueeScope(), preview: true, start: w, base: new Set(), rect: { x: w.x - r, y: w.y - r, w: 2 * r, h: 2 * r } };
      ed.setPicking(true);
      ed.requestRender();
    }, e.timeStamp);
  };
  const touchPan = ed.byFinger && ed.tool === 'select' && !hit && !link && !onControl && (!!locked || !grabbableLine(ed, w, hit, e.pointerType));
  if (e.button === 1 || ed.spaceDown || (ed.tool === 'hand' && !(zoomBoxHeld() && e.button === 0)) || touchPan) {
    // A finger on the empty board pans it; let go without moving, it's a tap that drops the selection.
    ed.gesture = { type: 'pan', sx: sp.x, sy: sp.y, cx: ed.cam.x, cy: ed.cam.y, tap: touchPan, lockOnClick: locked?.id };
    ed.canvas!.classList.add('panning');
    if (touchPan && e.button === 0 && !ed.spaceDown) holdForMarquee();
    return;
  }
  if (e.button !== 0) return;

  // Z held, whatever the tool (which it's back to once Z's let go): a box from anywhere, to zoom to ("Зум рамкой", src/labs).
  if (zoomBoxHeld()) {
    ed.gesture = { type: 'marquee', start: w, base: new Set(ed.selection), rect: null, zoom: true };
    return;
  }

  const t = ed.tool;
  if (isPoly(t) || t === 'rect' || t === 'ellipse' || t === 'frame') {
    board.beginGesture();
    const it = isPoly(t)
      ? ed.newItem('polygon', w.x, w.y, { w: 1, h: 1, shape: t, ...(t === 'triangle' && { va: 'bottom' as const }) })
      : ed.newItem(t, w.x, w.y, { w: 1, h: 1 });
    board.add(it);
    ed.gesture = { type: 'create', id: it.id, origin: w };
    return;
  }

  switch (ed.tool) {
    case 'lasso':
      ed.gesture = { type: 'lasso', points: [w], addOnly: e.shiftKey };
      return;
    case 'sticky':
    case 'pad':
    case 'text':
    case 'task':
    case 'table':
    case 'mind':
    case 'timeline':
    case 'form':
    case 'embed':
    case 'presentation':
    case 'mermaid':
    case 'opinion':
    case 'todo':
    case 'poll':
    case 'calendar':
    case 'kanban':
    case 'header':
    case 'page':
    case 'code':
      ed.gesture = { type: 'place', at: w, tool: ed.tool };
      return;
    // "Комментарии" (src/labs): a new comment where pressed, on what's there.
    case 'comment':
      startComment(w, commentTarget(ed, w));
      return;
    case 'link': {
      // From the dot pressed of the item showing them (see lineToolHover), or from the item pressed.
      const shown = ed.linkDots ? board.get(ed.linkDots) : undefined, side = shown ? anyDotAt(ed, shown, w) : null;
      if (shown && side) ed.gesture = { type: 'link', from: shown.id, fromSide: side, fromContour: contourFromSide(shown, side, e.altKey), to: w, target: null };
      else {
        const from = nearContour(ed.shown(), hit, w, ed.cam.z, e.altKey);
        if (from && !from.calendar) {
          const pin = contourAt(from, w, ed.cam.z, e.altKey);
          const port = pin && pin !== 'auto' ? contourPort(from, pin, w) : undefined;
          ed.gesture = { type: 'link', from: from.id, fromSide: port?.side ?? null, fromContour: pin, to: w, target: null };
        }
      }
      return;
    }
    case 'smart':
    case 'pen':
    case 'marker': {
      const shaft = ed.tool === 'smart' && picked?.type === 'ink' && picked.sharp ? picked.id : undefined;
      if (ed.selection.size) ed.setSelection([]);
      const space = beginInkSpace(ed, hit, w);
      if (space) { ed.gesture = space; ed.requestRender(); return; }
      const highlightDoc = ed.tool === 'marker' ? inkDocument(ed, hit)?.id : undefined;
      ed.gesture = { type: 'draw', tool: ed.tool === 'smart' ? 'pen' : ed.tool, smart: ed.tool === 'smart', shaft, pts: [w], highlightDoc, native: beginNativePen(ed, e) };
      ed.requestInkRender();
      return;
    }
    // "Перо" (src/labs): a corner where clicked.
    case 'nib':
      if (ed.feedbackArrow) ed.discardEmptyFeedback(wasEditing);
      nibPress(ed, w, sp, e.shiftKey);
      return;
    case 'eraser':
      board.beginGesture();
      // The first fingertip may be the start of a two-finger pan.
      ed.gesture = { type: 'erase', last: w, pendingTouch: ed.byFinger };
      if (!ed.byFinger) eraseAlong(ed, w, w);
      return;
  }

  // Select tool.
  // A path's nodes being changed ("Перо", src/labs): a corner or handle taken, or, elsewhere, that's over.
  if (nodeEditing() && e.button === 0 && pressNode(ed, sp, w)) return;
  const single = ed.selection.size === 1 ? board.get([...ed.selection][0]) : undefined;
  // This press may have just ended editing. Don't activate buttons that were hidden at press time.
  let node = wasEditing ? undefined : ed.plusNode(), plus = node && plusAt(ed, node, w);
  // (Or a central topic's, there always: «Плюсы центральной темы всегда», src/labs.)
  if (!wasEditing && !plus && e.button === 0) { const r = rootPlusAt(ed, w); if (r) { node = r.it; plus = r.b; } }
  // The ring where a node's branches leave it one way (nearer than its "+" that way): folds them, nothing
  // left picked, the map to look at.
  const ring = ed.byFinger ? touchRing : e.button === 0 && !wasEditing ? ringAt(ed, w) : null;
  const ringKey = ring ? `ring:${ring.id}:${ring.way}` : null;
  const plusDistance = plus ? Math.hypot(w.x - plus.x, w.y - plus.y) : Infinity;
  // At low zoom the enlarged target of the plus can cover the adjacent count.
  if (plus && plusDistance > plus.r && foldBadgeAt(ed, w, 0)) plus = null;
  // An exposed ring replaces the nearby plus. Otherwise keep a visible plus tappable.
  if (ring && ringKey && (previousRing === ringKey || (ring.d < plusDistance && !(ed.byFinger && plus && plusDistance <= plus.r)))) {
    // The first tap on touch only reveals the ring.
    if ((!ed.byFinger || previousRing === ringKey) && startMindRingDrag(ed, ring, w)) return;
    if (ed.byFinger) {
      ed.gesture = { type: 'pan', sx: sp.x, sy: sp.y, cx: ed.cam.x, cy: ed.cam.y,
        ring: { id: ring.id, way: ring.way, key: ringKey, fold: previousRing === ringKey } };
    } else {
      ed.setCollapsed(ring.id, ring.way, true);
      ed.setSelection([]);
    }
    return;
  }
  if (node && plus) {
    if (plus.kind === 'move') ed.gesture = { type: 'mindMove', id: node.id, from: w, to: w, target: null };
    // Folded by its chevron, nothing's left picked: the map to look at.
    else if (plus.kind === 'fold') { ed.setCollapsed(node.id, plus.way!, true); ed.setSelection([]); }
    else ed.addMindNode(node.id, plus.kind, true);
    return;
  }
  // The title diamond and the panel navigate to the same original.
  if (single && onInstanceGlyph(ed, single, w)) {
    const id = single.inst ? single.id : single.host!;
    if (board.get(id)?.inst === ed.offComponent?.id) ed.offComponent = null;
    ed.goToComponent(id);
    return;
  }
  // A component's tick (picked or not) turns it into an instance where it stands.
  const tick = tickAt(ed, w);
  if (tick) {
    ed.addInstance(tick.id);
    return;
  }
  // Its arrow past the tick asks for a name, to make it one of the board's objects ("Объекты").
  // A folded mind map node's count unfolds it (that way), and leaves nothing picked: the map to look at.
  const unfold = e.shiftKey ? null : foldBadgeAt(ed, w);
  if (unfold) {
    ed.setCollapsed(unfold.id, unfold.way, false);
    ed.setSelection([]);
    return;
  }
  // «Полукруги на рамке» (src/labs): a half circle: a copy that way on a click, a link when dragged.
  // (Not on its resize handle: that comes first.)
  if (single && tab) {
    ed.gesture = { type: 'tab', id: single.id, side: tab, fromContour: contourFromSide(single, tab, e.altKey), start: w };
    return;
  }
  if (single && dot) {
    ed.gesture = { type: 'link', from: single.id, fromSide: dot, fromContour: contourFromSide(single, dot, e.altKey), to: w, target: null };
    return;
  }
  if (startTransform(ed, e, w, single, items)) return;
  // A table's lines resize the column or row before them, once it's picked (see updateCursor). Shift-clicking
  // picks several lines (or drops one); dragging any picked line moves them all.
  const tl = ed.editingId || entering || locked ? null : grabbableLine(ed, w, hit, e.pointerType);
  // (Anything else pressed: its lines picked no more, out of moving them alone, see Editor.linesOnly.)
  if (!tl && ed.pickedLines.length && !e.shiftKey) { ed.pickedLines = []; ed.requestRender(); }
  if (tl) {
    ed.linesWarm = warm;
    // (Only lines moved now: its cells picked no more.)
    ed.cells = [];
    const same = (l: TableLine) => l.id === tl.id && l.axis === tl.axis && l.index === tl.index;
    const picked = ed.pickedLines.filter((l) => l.id === tl.id), was = picked.some(same);
    // A click picks the line (it stays blue), Shift-click adds one or drops it; pressing a picked
    // line keeps the others picked, to drag them all.
    ed.pickedLines = e.shiftKey ? (was ? picked.filter((l) => !same(l)) : [...picked, tl]) : was ? picked : [tl];
    const table = board.get(tl.id)!;
    const lines = e.shiftKey || was ? ed.pickedLines : [tl];
    board.beginGesture();
    ed.hotLine = tl;
    ed.gesture = { type: 'tableLine', id: tl.id, start: w, lines, cols0: colsOf(table), rows0: rowsOf(table) };
    ed.setMoving(true);
    ed.requestRender();
    return;
  }
  if (ed.pickedLines.length) { ed.pickedLines = []; ed.requestRender(); }
  if (locked) { startMarquee(); return; }
  // A folded frame's button: a look at what it holds.
  const fb = e.shiftKey || (hit && hit.type !== 'frame') ? null : frameButtonUnder(ed, w);
  if (fb) {
    window.dispatchEvent(new CustomEvent('planx:peek', { detail: fb.id }));
    return;
  }
  // A block of code's copy button ("Код", src/labs).
  if (hit?.code && e.button === 0 && !e.shiftKey && ed.editingId !== hit.id && onCodeCopy(hit, w)) { copyCode(hit, () => ed.requestRender()); return; }
  // A form's button («Форма», src/labs): «Заполнить» keeps the values, «Редактировать» brings the fields
  // back; it's picked either way (its fields over it while it is, see FormFields).
  if (hit?.form && e.button === 0 && !e.shiftKey && onFormButton(hit, w)) {
    ed.board.update(hit.id, { fd: hit.fd ? undefined : true });
    ed.setSelection([hit.id]);
    return;
  }
  // A kanban's «+» (one more stage) or a stage (its menu, KanbanStage.tsx) («Канбан», src/labs).
  // A document's pager arrow («Документ», src/labs): its next or last page shown here.
  const pager = e.button === 0 && labOn('docPage') ? pagerAt(ed.board.list(), w) : null;
  if (pager) { if (pager.dir) turnPage(pager.it, pager.dir); else askPage(pager.it); ed.requestRender(); return; }
  // A checklist's box on a document's page («Markdown в документе»): ticked, or not any more.
  const box = e.button === 0 && !e.shiftKey && labOn('docPage') && ed.editingId !== hit?.id ? docBoxAt(ed.board.list(), w) : null;
  if (box && !isLocked(box.it)) {
    const text = box.it.text ?? '', l = paraAt(text, box.it.rs, box.at, 'l');
    ed.board.update(box.it.id, { rs: setPara(text, box.it.rs, box.at, box.at, 'l', l === 'done' ? 'todo' : 'done') });
    return;
  }
  // Its «Создать задачу»: a new task there, typed in.
  // (On a timeline too, «Создать задачу на таймлайне»; not under something put over it.)
  const nc = e.button === 0 && !e.shiftKey ? newCardAt(ed.board.list(), w, hit) : null;
  if (nc) { ed.gesture = { type: 'newCard', id: nc.id }; return; }
  // The «…» by a kanban's or timeline's title («Троеточие у титула», src/labs): it picked, its panel faint.
  if (e.button === 0 && hit?.hd && hit.tie && labOn('headerMore') && headerPartAt(hit, w) === 'more') { ed.setSelection([hit.tie], true, true); return; }
  const head = e.button === 0 && !e.shiftKey && labOn('kanban') ? headerAt(ed.board.list(), w) : null;
  if (head) {
    if (head.part === 'add') { addStage(ed.board, head.f); return; }
    if (typeof head.part === 'object' && 'addTask' in head.part) {
      if (!hit || hit.id === head.f.id) ed.gesture = { type: 'newCard', id: head.f.id, column: head.part.addTask };
      return;
    }
    // A stage's pill: dragged along the header, its column goes with it; let go where pressed, its menu.
    if (head.part !== 'head') { ed.gesture = { type: 'stageDrag', id: head.f.id, i: head.part.stage, start: w, moved: false }; return; }
    // Elsewhere on the header, the whole kanban's dragged (picked by this press, as anything dragged off:
    // its faint frame, what was picked before picked again once let go).
    const was = [...ed.selection];
    ed.setPicking(true);
    ed.setSelection([head.f.id]);
    ed.gesture = { type: 'drag', start: w, orig: ed.dragSet(ed.board.list()), moved: false, id: head.f.id, dbl: false, fresh: true, was };
    return;
  }
  if (hit?.opinion && e.button === 0 && labOn('opinion') && !isLocked(hit)
      && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && pressOpinion(ed, hit, w)) {
    e.preventDefault();
    return;
  }
  if (hit?.todo && e.button === 0 && labOn('todoList') && !isLocked(hit) && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && pressTodo(ed, hit, w, beforeTodo)) {
    // Keep focus stable until release distinguishes a click from a drag.
    e.preventDefault();
    return;
  }
  // A poll's answer voted for (or not), its «+», its start, «Редактировать» («Голосование», src/labs);
  // setting it up, it's picked (its fields over it, see PollFields).
  const pollPart = hit?.poll && e.button === 0 && !e.shiftKey ? pollPartAt(hit, w) : null;
  if (hit && pollPart) {
    pressPoll(ed.board, hit, pollPart);
    if (typeof pollPart !== 'object') ed.setSelection([hit.id]);
    return;
  }
  // An audio note's button plays it (or stops it) instead of picking it up.
  if (hit?.type === 'audio' && !entering && !e.shiftKey && onAudioButton(hit, w)) {
    toggleAudio(hit, () => ed.requestRender());
    return;
  }
  // Wait for movement before picking the component. A click belongs to the linked child.
  if (hit && selecting && !e.shiftKey && !e.altKey) {
    const target = componentLinkAt(ed, hit, w);
    if (target && target.source.id !== wasEditing) {
      ed.lastTap = { id: '', t: 0 };
      ed.gesture = { type: 'drag', start: w, orig: new Map(), moved: false, id: hit.id, dbl: false,
        linkSource: target.source.id, url: target.url };
      return;
    }
  }
  // Cmd+click (Ctrl+click) on what leads somewhere opens it ("Ссылка в тексте", src/labs).
  if ((e.metaKey || e.ctrlKey) && openLink(ed, hit, w)) return;
  // A pad of stickers taken from inside («Стопка стикеров», src/labs): dragged, a sticker off it.
  if (hit?.pad && labOn('stickyPad') && e.button === 0 && !e.shiftKey && !e.altKey && !isLocked(hit) && offPad(ed, hit, w)) {
    // (What was picked let go of at once, the sticker torn off last say: no panel over it as this one's taken.)
    ed.setSelection([]);
    ed.gesture = { type: 'padTear', id: hit.id, start: w, moved: false };
    return;
  }
  if (hit) {
    // A press on the node's padding ends the rename. Only a new press can move it.
    if (hit.type === 'mind' && hit.id === wasEditing && e.button === 0) return;
    const now = performance.now();
    // Entering an instance only selects the child, even if the first press selected
    // the instance itself or the child was just picked inside a selected instance.
    const twice = (now - ed.lastTap.t < 380 || e.detail >= 2) && !e.shiftKey;
    const same = ed.lastTap.id === hit.id;
    const pickChild = twice && !!hit.host && ((entering && ed.lastTap.id === hit.host) || (same && ed.lastTap.entering));
    // Mouse clicks are counted by the OS on mousedown. Touch and pen only
    // deliver pointer events reliably, so require two quick taps in one place.
    const tapPoint = parent && (e.pointerType === 'touch' || e.pointerType === 'pen') ? sp : undefined;
    const last = ed.lastTap;
    const dbl = parent
      ? same && !!tapPoint && !!last.at && last.pointer === e.pointerType && now - last.t < 300
        && Math.hypot(last.at.x - sp.x, last.at.y - sp.y) < (ed.byFinger ? 16 : 8)
      : same && twice;
    const pageDouble = hit.type === 'page' && ed.lastTap.id === hit.id && !e.shiftKey ? ed.lastTap.t : undefined;
    ed.lastTap = pickChild ? { id: '', t: 0 } : { id: hit.id, t: now, entering, at: tapPoint, pointer: e.pointerType };
    // A slow click on the one item picked: let go without dragging, it may pick what's under it.
    const again = !parent && !dbl && !entering && !e.shiftKey && ed.selection.size === 1 && ed.selection.has(hit.id)
      && !(wasNudged && ed.feedbackView().anchors.has(hit.id));
    // Only a sheet already selected takes margin clicks; a drag still moves it normally.
    const pageMargin = !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && wasEditing !== hit.id ? marginSide(ed, hit, w) : 0;
    // A click on a cell of the table already selected picks that cell (on letting go, if not dragged).
    const cell = hit.type === 'table' && ed.selection.size === 1 && ed.selection.has(hit.id);
    // (Picked by this press: its frame shows once it's let go without being dragged, see Scene.dragging.)
    const fresh = !e.shiftKey && !ed.selection.has(hit.id), was = fresh ? [...ed.selection] : undefined;
    // A visible selection transfers between callout cards, even if the press becomes a drag.
    const switchCard = !wasNudged && !wasEditing && was?.length === 1
      && ed.feedbackView().cards.has(was[0]) && ed.feedbackView().cards.has(hit.id);
    if (cell && !(siblings && e.shiftKey)) { /* keeps the table selected */ }
    else if (e.shiftKey) {
      const next = new Set(ed.selection);
      if (next.has(hit.id)) next.delete(hit.id); else next.add(hit.id);
      // Toggle the child itself without expanding an inner group again.
      ed.setSelection(next, !siblings);
    } else if (!ed.selection.has(hit.id)) { ed.setPicking(true); ed.setSelection([hit.id]); }
    // A link on a part of its text opens once let go, not dragged (see endGesture).
    const url = e.button === 0 && !e.shiftKey && !e.altKey && ed.editingId !== hit.id ? linkPartAt(hit, w) ?? undefined : undefined;
    // A task's buttons (its ring, arrows, a subtask's ring, the people…) alike: dragged, it moves.
    const tap = hit.type === 'task' && !entering && !e.shiftKey && e.button === 0 && ed.editingId !== hit.id && taskButtonAt(hit, w) ? sp : undefined;
    // A subtask pressed: dragged, it goes elsewhere among them ("Перетаскивание подзадач", src/labs).
    const part = tap && labOn('subDrag') ? taskPartAt(hit, w) : null, sub = typeof part === 'object' && part && !part.del ? part.sub : undefined;
    // An embedded table or formula not picked before («Таблица в документе», src/labs): dragged, the whole
    // document goes (the table in its place in it); only picked first, it's taken out of it.
    const doc = fresh && (hit.type === 'table' || hit.type === 'formula') && hit.inDoc && labOn('docTable') ? ed.board.get(hit.inDoc) : undefined;
    const orig = doc && !isLocked(doc) ? ed.dragSet(items, new Set([doc.id])) : ed.dragSet(items);
    ed.gesture = { type: 'drag', start: w, orig, moved: false, id: hit.id, dbl, parentPress: parent && same, pickChild, cell, again, url, tap, sub, fresh, was, switchCard, pageMargin, pageDouble, ...(doc && orig.has(doc.id) && { whole: true }) };
    if (insideComponent && ed.byFinger) holdForMarquee();
    return;
  }
  if (link) {
    ed.lastTap = { id: '', t: 0 };
    if (e.shiftKey) {
      const next = new Set(ed.selection);
      if (next.has(link.id)) next.delete(link.id); else next.add(link.id);
      ed.setSelection(next);
    } else {
      ed.setSelection([link.id]);
      // Dragging either half of a connector moves that end. Mind branches keep their own gestures.
      if (!link.mind) ed.gesture = { type: 'relink', id: link.id, from: w, to: w, target: null, body: true, start: inFirstHalf(ed, link, w) };
    }
    return;
  }
  // Give all off-object controls (mind rings, path handles, etc.) first refusal.
  if (windowDrag && startWindowDrag(ed.canvas!, e)) {
    ed.lastEmpty = { t: 0, x: 0, y: 0 };
    ed.offComponent = null;
    return;
  }
  startMarquee();
}
