import { SearchField } from './SearchField';
import { useNumberDrag } from '../ui/useNumberDrag';
import { useEscape } from '../ui/useEscape';
import { readText, writeText } from '../storage';
import { offlineApp } from '../offline';
import { popupText } from '../ui/popupText';
import { PanelHeading } from '../ui/PanelHeading';
import { Discussion } from './Discussion';
import { drawMargins, endMargin, marginAt, marginDragging, moveMargin, setHotMargin, startMargin } from './docMargins';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '../editor/editor';
import type { Connection } from '../collab/connection';
import { boxOf } from '../canvas/geometry';
import { crowds, EDGE, shownRects } from '../layout';
import { Glyph } from '../ui/glyphs';
import { PanelIcon } from '../ui/PanelIcon';
import { labOn, subscribeLabs, useLabs } from './labs';
import { useCallButton } from './CallButton';
import { LabsRail, LABS_RAIL_ORDER, type RailButton } from './LabsRail';
import { addCode } from './codeBlock';
import { ToolPreview } from '../ui/ToolPreview';
import { drawLabs, drawMarks, laser, LASER_FADE, lockAt, pillAt, toggleReaction } from './overlays';
import { LabsPresence, useFollowing } from './presence';
import { cameraFor, flyTo, stopFlight } from './camera';
import { downloadPicture, pictureSize, renderPicture, type Background, type ExportOptions } from './exportPng';
import { downloadCsv } from './exportCsv';
import { downloadPdf } from './exportPdf';
import { dragMindGap, drawMindTidy, mindGapAt, mindStretch, setHotMindGap, type MindGap } from './tidyMind';
import { useRegisterRailItems, type RailItem } from '../ui/panels/RailItemsContext';
import { drawTidy, endTidyDrag, gapAt, moveTidyDrag, setGaps, setHotGap, startTidyDrag, tidyDragging, tidyItemAt, tidyNow } from './tidy';
import { findOnBoard, snippet, type Found } from './search';
import { addMinute, clockText, leftOf, pauseTimer, resumeTimer, startTimer, stopTimer, useTimer } from './timer';
import { SwapPop } from './SwapPop';
import { DocViewer } from './DocViewer';
import { LayersPop } from './LayersPop';
import { HistoryLookBar, HistoryPop } from './HistoryPop';
import { WebObjects } from './WebObjects';
import { ContextMenu } from './ContextMenu';
import { CommentsLayer } from './CommentsLayer';
import { drawNib } from './nib';
import { drawLineCorners } from './lineCornerHandles';
import { drawEditedPath } from './paths';
import { drawEraser, eraserStyle, subscribeEraser } from './eraseArea';
import { drawGroup, endGroupScale, groupCursor, groupGripAt, groupScaling, moveGroupScale, startGroupScale } from './multi';
import { subscribeGrid } from './boardGrid';
import { useRightPanel } from './rightPanel';
import { cropDragging, croppingId, drawCrop, endCropDrag, hoverCrop, moveCrop, pressCrop } from './imageCrop';
import { afterUp as afterJoinUp, beforeUp as beforeJoinUp, drawJoint, notePress as noteJoinPress } from './linkJoint';
import { toggleDots, useDotsOn } from './linkTool';
import { copyGripAt, drawPuffs, drawGrips, endGrip, gripAt, gripDragging, moveGrip, pressedForGrips, pressPlus, releasedForGrips, setHotGrip, setHotPlus, startGrip, tablePlusAt, tablePointer } from './tableMove';
import { beginCellCopy } from './tableCellsCopy';
import { railLayoutNow } from '../ui/panels/railLayout';
import { railAnchorFromButton, railPopupPlacement, type RailAnchor, type RailPopupPlacement } from '../ui/panels/railPopup';
import './labs.css';

const linksHintKey = 'planx-links-hint-v1';
let linksHintShown = false;

type LabPop = 'export' | 'pdf' | 'csvExport' | 'search' | 'timer' | 'layers' | 'history' | 'discussion';

/** Popups that close on a press anywhere but in them (the cheat sheet has its own backdrop). */
const AWAY = '.labs-pop, .discussion, [data-rail-source="labs"], .labs-rail, .labs-more, .history-pill, .confirm';

/**
 * The features on trial that live outside the board's own panels: a rail of their buttons at the
 * right edge, their popups, the timer and "following" at the top, and what they do with the
 * pointer and keys. Each shows only while it's switched on in the board menu.
 */
export function Labs({ editor, conn, docked, tool, onAI }: { onAI?: () => void; editor: Editor; conn: Connection; docked: boolean; tool: string }) {
  const labs = useLabs();
  const rightPanel = useRightPanel();
  const topPills = useTopPills();
  const [pop, setPop] = useState<LabPop | null>(null);
  const [popAnchor, setPopAnchor] = useState<RailAnchor | null>(null);
  // Follow the physical rail if resizing moves the button into its overflow menu.
  const anchored = !!popAnchor;
  useLayoutEffect(() => {
    if (!anchored || !pop || pop === 'export' || pop === 'pdf' || pop === 'csvExport') return;
    let frame = 0;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const host = railLayoutNow().left.includes(pop) ? '.tools:not(.labs-rail)' : '.tools.labs-rail';
        const button = document.querySelector<HTMLElement>(`${host} [data-key="${pop}"]`)
          ?? document.querySelector<HTMLElement>(host + ' > button[data-nosort]');
        if (button) setPopAnchor(railAnchorFromButton(button));
      });
    };
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); };
  }, [pop, anchored]);
  const [toast, setToast] = useState<string | null>(null);
  // The real board's, also while a point in its history's on the canvas.
  const realBoard = useMemo(() => editor.board, [editor]);
  const [laserOn, setLaserOn] = useState(false);
  const dots = useDotsOn();
  const presence = useMemo(() => new LabsPresence(editor, conn, setToast), [editor, conn]);
  useEffect(() => () => presence.destroy(), [presence]);
  const following = useFollowing();
  useEscape(!!following, () => presence.stopFollowing());
  useEscape(laserOn, () => setLaserOn(false));
  useEscape(!!pop, () => setPop(null));
  const laserRef = useRef(false);
  laserRef.current = laserOn && labs.laser;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Their drawing over the board, redrawn whenever one is switched on or off (the editor asks about
  // locks as it goes, so its handles change too).
  useEffect(() => {
    const draw = (ctx: CanvasRenderingContext2D) => { const more = drawLabs(ctx, editor); if (labOn('tidy')) { drawTidy(ctx, editor); drawMindTidy(ctx, editor); } drawPuffs(ctx, editor); if (labOn('tableMove')) drawGrips(ctx, editor); if (labOn('docMargins')) drawMargins(ctx, editor); if (labOn('linkJoint')) drawJoint(ctx, editor); drawCrop(ctx, editor); drawGroup(ctx, editor); drawNib(ctx, editor); if (labOn('nib')) drawEditedPath(ctx, editor); drawLineCorners(ctx, editor); if (labOn('softEraser')) drawEraser(ctx, editor); return more; };
    // (Locks and reactions under the selection frames.)
    const marks = (ctx: CanvasRenderingContext2D) => drawMarks(ctx, editor);
    editor.overlays.add(draw);
    editor.underlays.add(marks);
    editor.requestRender();
    const off = subscribeLabs(() => { editor.emit(); editor.requestRender(); }), offGrid = subscribeGrid(() => editor.requestRender());
    return () => { editor.overlays.delete(draw); editor.underlays.delete(marks); off(); offGrid(); };
  }, [editor]);

  // "Ластик кружком": the circle is the eraser's pointer.
  useEffect(() => {
    const set = () => editor.canvas?.classList.toggle('soft-eraser', labs.softEraser && !eraserStyle().whole);
    set();
    return subscribeEraser(set);
  }, [editor, labs.softEraser]);

  // A feature switched off takes what it had open with it.
  useEffect(() => {
    if (!labs.laser) setLaserOn(false);
    if (pop && !labs[pop]) setPop(null);
  }, [labs, pop]);

  useEffect(() => { if (!rightPanel) setPop(null); }, [rightPanel]);

  useEffect(() => { editor.canvas?.classList.toggle('laser', laserOn && labs.laser); }, [editor, laserOn, labs.laser]);

  // Keys: Ctrl+F looks for text, ? opens the cheat sheet, K takes the laser.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyF' && labOn('search')) { e.preventDefault(); setPopAnchor(null); setPop('search'); return; }
      if (typing) return;
      if (e.code === 'KeyK' && !e.ctrlKey && !e.metaKey && !e.altKey && labOn('laser')) { setLaserOn((v) => !v); return; }
    };
    const close = () => setPop(null);
    const follow = (e: Event) => presence.follow((e as CustomEvent<number>).detail);
    const openExport = (e: Event) => setPop((e as CustomEvent<'export' | 'pdf' | 'csvExport'>).detail);
    window.addEventListener('keydown', onKey);
    window.addEventListener('planx:close-popovers', close);
    window.addEventListener('planx:follow', follow);
    window.addEventListener('planx:export', openExport);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('planx:close-popovers', close);
      window.removeEventListener('planx:follow', follow);
      window.removeEventListener('planx:export', openExport);
    };
  }, [presence]);

  // The pointer on the board: a press on a reaction under an item flips yours; with the laser, a
  // press draws its trail instead of doing what it would. Taking the board yourself stops following.
  useEffect(() => {
    let drawing = false;
    // A gap of the grid being dragged ("Авторасположение"): which, from where, the gaps then.
    let gap: { axis: 'col' | 'row'; from: number; gx: number; gy: number } | null = null;
    // One of a mind map's handles being dragged ("Авторасположение" on a node): which, from where, the stretch then.
    let mindGap: { h: MindGap; from: number; k0: number } | null = null;
    const canvas = () => editor.canvas;
    const local = (e: PointerEvent) => { const r = canvas()!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const world = (e: PointerEvent) => { const p = local(e); return editor.toWorld(p.x, p.y); };
    let cellDrag: { pointerId: number; drag: NonNullable<ReturnType<typeof beginCellCopy>> } | undefined;
    const finishCells = (e?: PointerEvent) => {
      if (!cellDrag) return;
      const { drag, pointerId } = cellDrag;
      cellDrag = undefined;
      drag.finish(e?.type === 'pointerup' ? world(e) : undefined);
      if (canvas()?.hasPointerCapture(pointerId)) canvas()!.releasePointerCapture(pointerId);
      editor.setCursor('default', true);
    };
    const cancelCells = () => finishCells();
    // The canvas hover handler runs first. Cancel its delayed cursor change while a gap owns the pointer.
    const gapCursor = (axis: 'col' | 'row') => editor.setCursor(axis === 'col' ? 'col-resize' : 'row-resize', true);
    const addPoint = (e: PointerEvent) => {
      const p = local(e), now = performance.now();
      laser.mine = [...laser.mine.filter((q) => now - q.t < LASER_FADE), { ...editor.toWorld(p.x, p.y), t: now }];
      editor.requestRender();
      presence.shareLaser();
    };
    const onDown = (e: PointerEvent) => {
      if (e.target !== canvas()) {
        // (A point in the history being looked at: its list stays, for the next one.)
        if (!editor.looking && !(e.target as Element | null)?.closest?.(AWAY)) setPop(null);
        return;
      }
      if (editor.looking) return;
      setPop(null);
      // "Узел на линии": a line picked as something's taken up waits for it on its middles.
      if (labOn('linkJoint')) noteJoinPress(editor);
      if (presence.followingId !== null) { presence.stopFollowing(); stopFlight(); }
      const locked = e.button === 0 && editor.tool === 'select' && !editor.spaceDown && !laserRef.current
        ? lockAt(editor, local(e)) : undefined;
      if (locked) {
        e.stopPropagation();
        editor.stopEditing();
        editor.setSelection([locked], false);
        return;
      }
      const mh = e.button === 0 && labOn('tidy') ? mindGapAt(editor, local(e)) : null;
      if (mh) {
        e.stopPropagation();
        canvas()!.setPointerCapture(e.pointerId);
        mindGap = { h: mh, from: mh.axis === 'col' ? e.clientX : e.clientY, k0: mindStretch(mh) };
        setHotMindGap(mh);
        gapCursor(mh.axis);
        editor.board.beginGesture();
        return;
      }
      // A picture being cut ("Кроп картинки"): its edges, its ball; a press off it ends that.
      if (e.button === 0 && !editor.spaceDown && croppingId() && pressCrop(editor, local(e))) {
        e.stopPropagation();
        canvas()!.setPointerCapture(e.pointerId);
        return;
      }
      // A document's margin taken by its triangle or line («Поля документа»).
      const margin = e.button === 0 && labOn('docMargins') ? marginAt(editor, local(e)) : null;
      if (margin) {
        e.stopPropagation();
        canvas()!.setPointerCapture(e.pointerId);
        startMargin(editor, margin, local(e));
        return;
      }
      // A table's row or column taken by its pill ("Перестановка в таблице"); a second click on the
      // table puts them out.
      const plus = e.button === 0 && labOn('tableMove') ? tablePlusAt(editor, local(e)) : null;
      if (plus) { e.stopPropagation(); pressPlus(editor, plus); return; }
      const copy = e.button === 0 && e.altKey && editor.tool === 'select' && !editor.spaceDown && !laserRef.current && labOn('tableCopy');
      const grip = e.button === 0 && labOn('tableMove') ? gripAt(editor, local(e)) ?? (copy ? copyGripAt(editor, local(e)) : null) : null;
      if (copy && !grip && !cellDrag) {
        const drag = beginCellCopy(editor, world(e));
        if (drag) {
          e.stopPropagation();
          canvas()!.setPointerCapture(e.pointerId);
          cellDrag = { pointerId: e.pointerId, drag };
          editor.setCursor('copy', true);
          return;
        }
      }
      if (!grip && e.button === 0 && labOn('tableMove')) pressedForGrips(editor, editor.toWorld(local(e).x, local(e).y), { x: e.clientX, y: e.clientY });
      if (grip) {
        e.stopPropagation();
        canvas()!.setPointerCapture(e.pointerId);
        const p = local(e);
        startGrip(editor, grip, editor.toWorld(p.x, p.y), copy);
        canvas()!.style.cursor = copy ? 'copy' : 'grabbing';
        return;
      }
      const along = e.button === 0 && labOn('tidy') ? gapAt(editor, local(e)) : null, t = tidyNow();
      if (along && t) {
        e.stopPropagation();
        canvas()!.setPointerCapture(e.pointerId);
        gap = { axis: along, from: along === 'col' ? e.clientX : e.clientY, gx: t.gx, gy: t.gy };
        setHotGap(along);
        gapCursor(along);
        editor.board.beginGesture();
        return;
      }
      // The handle of several picked: they're scaled together.
      const groupGrip = e.button === 0 ? groupGripAt(editor, local(e)) : null;
      if (groupGrip) {
        e.stopPropagation();
        canvas()!.setPointerCapture(e.pointerId);
        const p = local(e);
        startGroupScale(editor, editor.toWorld(p.x, p.y), groupGrip);
        return;
      }
      // One of the grid's items taken up: dragged within it, the others making room.
      const w = editor.toWorld(local(e).x, local(e).y), held = e.button === 0 && !e.shiftKey && labOn('tidy') ? tidyItemAt(editor, w) : null;
      if (held) {
        e.stopPropagation();
        canvas()!.setPointerCapture(e.pointerId);
        startTidyDrag(editor, held, w);
        return;
      }
      const pill = e.button === 0 && labOn('reactions') ? pillAt(local(e)) : undefined;
      if (pill) {
        e.stopPropagation();
        toggleReaction(editor, [pill.id], pill.emoji);
        return;
      }
      if (laserRef.current && e.button === 0) {
        e.stopPropagation();
        drawing = true;
        canvas()!.setPointerCapture(e.pointerId);
        addPoint(e);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (cellDrag?.pointerId === e.pointerId) {
        cellDrag.drag.move(world(e));
        editor.setCursor('copy', true);
        return;
      }
      if (drawing) addPoint(e);
      // Over the board or the text being typed: which column and row of a table it's in.
      if (labOn('tableMove')) tablePointer(editor, e.target === canvas() || (e.target as Element | null)?.closest?.('.text-edit') ? local(e) : null);
      if (cropDragging()) { moveCrop(editor, local(e)); return; }
      if (e.target === canvas() && !e.buttons && croppingId()) { hoverCrop(editor, local(e)); return; }
      if (marginDragging()) { moveMargin(editor, local(e)); return; }
      if (e.target === canvas() && !e.buttons && labOn('docMargins')) {
        // (Its cursor the editor's, with the rest: see updateCursor.)
        const mg = marginAt(editor, local(e));
        setHotMargin(editor, mg);
        if (mg) return;
      }
      if (gripDragging()) { const p = local(e); moveGrip(editor, editor.toWorld(p.x, p.y)); return; }
      if (e.target === canvas() && !e.buttons && labOn('tableMove')) {
        const g = gripAt(editor, local(e)), plus = g ? null : tablePlusAt(editor, local(e));
        setHotGrip(editor, g);
        setHotPlus(editor, plus);
        if (g) { canvas()!.style.cursor = 'grab'; return; }
        if (plus) { canvas()!.style.cursor = 'pointer'; return; }
      }
      if (tidyDragging()) { const p = local(e); moveTidyDrag(editor, editor.toWorld(p.x, p.y)); return; }
      if (groupScaling()) { const p = local(e); moveGroupScale(editor, e.shiftKey, editor.toWorld(p.x, p.y)); return; }
      if (e.target === canvas() && !e.buttons) {
        const grip = groupGripAt(editor, local(e));
        if (grip) editor.setCursor(groupCursor(grip), true);
      }
      if (mindGap) {
        gapCursor(mindGap.h.axis);
        const d = ((mindGap.h.axis === 'col' ? e.clientX : e.clientY) - mindGap.from) / editor.cam.z;
        dragMindGap(editor, mindGap.h, mindGap.k0, d);
        return;
      }
      if (e.target === canvas() && !e.buttons && labOn('tidy')) {
        const mh = mindGapAt(editor, local(e));
        setHotMindGap(mh);
        if (mh) { gapCursor(mh.axis); editor.requestRender(); return; }
      }
      if (gap) {
        gapCursor(gap.axis);
        const d = ((gap.axis === 'col' ? e.clientX : e.clientY) - gap.from) / editor.cam.z;
        setGaps(editor, gap.axis === 'col' ? Math.round(gap.gx + d) : gap.gx, gap.axis === 'row' ? Math.round(gap.gy + d) : gap.gy);
        return;
      }
      // Over a gap's line: it lights up, the pointer says which way it moves.
      if (e.target === canvas() && labOn('tidy') && tidyNow()) {
        const along = gapAt(editor, local(e));
        setHotGap(along);
        editor.requestRender();
        if (along) gapCursor(along);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (cellDrag?.pointerId === e.pointerId) return finishCells(e);
      if (cropDragging()) endCropDrag(editor, local(e));
      if (marginDragging()) endMargin(editor);
      if (gripDragging()) endGrip(editor, e.type === 'pointercancel');
      if (labOn('tableMove')) releasedForGrips(editor, { x: e.clientX, y: e.clientY });
      if (tidyDragging()) { const p = local(e); endTidyDrag(editor, editor.toWorld(p.x, p.y)); }
      if (groupScaling()) endGroupScale(editor);
      if (drawing) { drawing = false; presence.shareLaser(); }
      if (mindGap) { mindGap = null; setHotMindGap(null); editor.board.endGesture(); editor.requestRender(); }
      if (gap) { gap = null; setHotGap(null); editor.board.endGesture(); editor.requestRender(); }
    };
    // "Узел на линии": whether what's let go goes into the line is seen before the editor lets go, and done after.
    const onUpFirst = () => { if (labOn('linkJoint')) beforeJoinUp(editor); };
    const onUpLast = () => { if (labOn('linkJoint')) afterJoinUp(editor); };
    const onZoom = (e: Event) => { if (e.target === canvas() && presence.followingId !== null) { presence.stopFollowing(); stopFlight(); } };
    const onScaleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelCells();
      if (e.key === 'Shift' && !e.repeat && groupScaling()) moveGroupScale(editor, e.shiftKey);
    };
    window.addEventListener('keydown', onScaleKey);
    window.addEventListener('blur', cancelCells);
    window.addEventListener('keyup', onScaleKey);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointerup', onUpFirst, true);
    window.addEventListener('pointerup', onUpLast);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('wheel', onZoom, { capture: true, passive: true });
    window.addEventListener('gesturestart', onZoom, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', onScaleKey);
      window.removeEventListener('blur', cancelCells);
      cancelCells();
      window.removeEventListener('keyup', onScaleKey);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointerup', onUpFirst, true);
      window.removeEventListener('pointerup', onUpLast);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('wheel', onZoom, true);
      window.removeEventListener('gesturestart', onZoom, true);
    };
  }, [editor, presence]);

  const toggle = (p: LabPop, anchor?: RailAnchor) => {
    if (pop === p) { setPop(null); return; }
    if (anchor) setPopAnchor(anchor);
    setPop(p);
  };
  const summon = () => setToast(presence.summon() ? 'Все участники перенесены к вам' : 'На доске пока никого нет. Откройте ссылку на доску во втором окне');
  const phone = useCallButton(conn);
  const all: Record<'call' | 'search' | 'layers' | 'history' | 'timer' | 'laser' | 'follow' | 'links' | 'discussion' | 'codeBlock', RailButton> = {
    search: { icon: 'search', title: 'Поиск по доске (Ctrl+F)', on: pop === 'search', onClick: (anchor) => toggle('search', anchor) },
    layers: { icon: 'layers', title: 'Слои', on: pop === 'layers', onClick: (anchor) => toggle('layers', anchor) },
    history: { icon: 'receipt', title: 'История', on: pop === 'history', onClick: (anchor) => toggle('history', anchor) },
    timer: { icon: 'timer', title: 'Общий таймер', on: pop === 'timer', onClick: (anchor) => toggle('timer', anchor) },
    laser: { icon: 'crm-required-consent', title: 'Лазерная указка (K)', on: laserOn, onClick: () => setLaserOn(!laserOn) },
    call: { icon: 'phone-up', title: phone.title, on: phone.on || phone.shown, onClick: anchor => { setPop(null); phone.press(anchor); } },
    follow: { icon: 'meeting-point', title: 'Позвать всех ко мне', onClick: summon },
    links: { icon: dots ? 'path-solid' : 'path', title: 'Связи', on: dots, onClick: ({button}) => {
      setPop(null);
      toggleDots(editor);
      if (dots || linksHintShown || readText(linksHintKey)) return;
      linksHintShown = true;
      writeText(linksHintKey, '1');
      window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
        anchor: new DOMRect(button.left, button.top, button.width, button.height),
        beside: true, messageLayout: true, only: true,
        text: 'Вы включили режим «Связи». В этом режиме подсвечиваются все связанные объекты, если навести курсор на них или на линии, которые их соединяют.\n\nДля обычной работы этот режим может мешать. Рекомендуем включать его только для отслеживания связанных объектов.',
        action: 'Понятно', ok: () => {},
      } }));
    } },
    discussion: { icon: 'messenger', title: 'Обсуждение', on: pop === 'discussion', onClick: (anchor) => toggle('discussion', anchor) },
    // (A click takes its tool, a click on the board puts one there; dragged off the rail, one where it's let go.)
    codeBlock: { icon: 'code', title: 'Код', on: tool === 'code', onClick: () => editor.setTool(tool === 'code' ? 'select' : 'code'), drop: (at) => addCode(editor, at), preview: <ToolPreview editor={editor} tool="code" zoom={editor.cam.z} /> },
  };
  const available = (id: string) => {
    if (offlineApp && ['history', 'call', 'follow'].includes(id)) return false;
    return id === 'links' ? labs.linkTool : labs[id as keyof typeof labs];
  };
  const railItems = Object.fromEntries(LABS_RAIL_ORDER.map((id) => {
    const button = all[id as keyof typeof all];
    const item: RailItem = {
      id,
      source: 'labs',
      icon: button.icon,
      title: button.title,
      active: button.on,
      solid: id === 'call' ? phone.on : id === 'links' && dots,
      count: id === 'call' ? phone.count : undefined,
      disabled: !available(id),
      onClick: button.onClick,
      onDropToBoard: button.drop,
      preview: button.preview,
    };
    return [id, item];
  }));
  useRegisterRailItems('labs', railItems);
  const placement = popAnchor ? railPopupPlacement(popAnchor, innerWidth) : null;
  const popupStyle = placement ? {
    left: placement.left, right: placement.right,
    maxWidth: `calc(100vw - ${placement.side === 'left' ? placement.left : placement.right}px - 12px)`,
  } : undefined;

  return (
    <>
      {phone.popup}
      {rightPanel && <LabsRail docked={docked} />}
      {pop === 'export' && <ExportPop editor={editor} format="png" onCancel={() => setPop(null)} onDone={(ok) => { setPop(null); setToast(ok ? 'Картинка сохранена' : 'На доске пока пусто'); }} />}
      {pop === 'csvExport' && labs.csvExport && <CsvExportPop editor={editor} onCancel={() => setPop(null)} onDone={(ok) => { setPop(null); setToast(ok ? 'CSV сохранён' : 'На доске пока пусто'); }} />}
      {pop === 'pdf' && <ExportPop editor={editor} format="pdf" onCancel={() => setPop(null)} onDone={(ok) => { setPop(null); setToast(ok ? 'PDF сохранён' : 'На доске пока пусто'); }} />}
      {pop === 'discussion' && <Discussion board={realBoard} placement={placement} onClose={() => setPop(null)} />}
      {pop === 'search' && <SearchPop editor={editor} anchor={popAnchor} onClose={() => setPop(null)} />}
      {pop === 'layers' && <LayersPop editor={editor} onClose={() => setPop(null)} style={popupStyle} side={placement?.side} />}
      {pop === 'history' && <HistoryPop onClose={() => setPop(null)} editor={editor} board={realBoard} onToast={setToast} style={popupStyle} side={placement?.side} />}
      {pop === 'timer' && <TimerPop onClose={() => setPop(null)} placement={placement} onStart={(min) => { startTimer(editor.board.doc, min * 60000, conn.me.name); setPop(null); }} />}
      {labs.swap && <SwapPop editor={editor} />}
      {labs.docx && <DocViewer editor={editor} />}
      <WebObjects editor={editor} />
      <ContextMenu editor={editor} onAI={onAI} />
      {labs.comments && <CommentsLayer editor={editor} name={conn.me.name} />}
      <div className="labs-top" ref={topPills}>
        <HistoryLookBar editor={editor} onToast={setToast} />
        {labs.timer && <TimerPill editor={editor} />}
        {following && (
          <div className="labs-pill follow-pill" style={{ borderColor: following.color }}>
            <span className="follow-dot" style={{ background: following.color }} />
            <span>Вы смотрите за: <b>{following.name}</b></span>
            <button className="btn" onClick={() => presence.stopFollowing()}>Хватит</button>
          </div>
        )}
      </div>
      {following && <div className="labs-follow-frame" style={{ borderColor: following.color }} />}
      {laserOn && labs.laser && <div className="labs-pill laser-pill" role="status">Лазерная указка: тяните по доске. <b>K</b> или <b>Esc</b>, чтобы выйти</div>}
      {toast && <div className="pop toast labs-toast" role="status">{toast}</div>}
    </>
  );
}

/** A row of choices, one of them picked. */
function Choice<T extends string | number>({ value, options, onPick }: { value: T; options: Array<[T, string]>; onPick: (v: T) => void }) {
  return (
    <div className="labs-seg" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={String(v)} role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => onPick(v)}>{label}</button>
      ))}
    </div>
  );
}

function CsvExportPop({ editor, onCancel, onDone }: { editor: Editor; onCancel: () => void; onDone: (ok: boolean) => void }) {
  const selected = editor.selectedItems();
  const table = editor.selection.size === 1 && selected[0]?.type === 'table' && !selected[0].calendar ? selected[0] : undefined;
  const hasSelection = selected.length > 0 || editor.selectedLinks().length > 0;
  type Scope = ExportOptions['what'] | 'table';
  const [what, setWhat] = useState<Scope>(table ? 'table' : hasSelection ? 'selection' : 'all');
  const choices: Array<[Scope, string]> = [['all', 'Вся доска']];
  if (hasSelection) choices.unshift(['selection', 'Выделенное']);
  if (table) choices.unshift(['table', 'Таблица']);
  const source = what === 'table' ? table : what;
  const empty = what === 'all' ? !editor.shown().length : !hasSelection || !source;
  return (
    <div className="pop labs-pop export-pop" role="dialog" aria-label="Экспорт в CSV">
      <h3>Экспорт в CSV</h3>
      <Choice value={what} onPick={setWhat} options={choices} />
      <p className="muted">{empty ? 'На доске пока пусто' : what === 'table'
        ? 'Строки и столбцы сохранятся как в таблице на доске.'
        : 'В каждой строке — тип объекта, текст, описание, ссылка и дата создания.'}</p>
      <div className="row">
        <button className="btn" onClick={onCancel}>Отмена</button>
        <button className="btn primary" disabled={empty} onClick={() => source && onDone(downloadCsv(editor, source))}>Скачать CSV</button>
      </div>
    </div>
  );
}

/** Saving the board, or what's selected, as a picture or a PDF (which has nothing see-through). */
function ExportPop({ editor, format, onCancel, onDone }: { editor: Editor; format: 'png' | 'pdf'; onCancel: () => void; onDone: (ok: boolean) => void }) {
  const hasSelection = editor.selectedItems().length > 0;
  const [what, setWhat] = useState<ExportOptions['what']>(hasSelection ? 'selection' : 'all');
  const [scale, setScale] = useState(2);
  const [bg, setBg] = useState<Background>('white');
  const opts = { what, scale, bg };
  const preview = useMemo(() => renderPicture(editor, opts, { w: 252, h: 150 })?.toDataURL() ?? null, [what, bg, editor.board.getVersion()]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = pictureSize(editor, opts), title = format === 'pdf' ? 'Экспорт в PDF' : 'Экспорт в PNG';
  return (
    <div className="pop labs-pop export-pop" role="dialog" aria-label={title}>
      <h3>{title}</h3>
      <div className={`export-preview ${bg === 'none' ? 'checker' : ''}`}>
        {preview ? <img src={preview} alt="Так будет выглядеть картинка" /> : <span>На доске пока пусто</span>}
      </div>
      <label>Что</label>
      <Choice value={what} onPick={setWhat} options={hasSelection ? [['selection', 'Выделенное'], ['all', 'Вся доска']] : [['all', 'Вся доска']]} />
      <label>Фон</label>
      <Choice value={bg} onPick={setBg} options={format === 'pdf' ? [['white', 'Белый'], ['board', 'Как на доске']] : [['white', 'Белый'], ['board', 'Как на доске'], ['none', 'Прозрачный']]} />
      <label>Качество</label>
      <Choice value={scale} onPick={setScale} options={[[1, '1×'], [2, '2×'], [3, '3×']]} />
      {size && <p className="muted">{size.w} × {size.h} пикселей</p>}
      <div className="row">
        <button className="btn" onClick={onCancel}>Отмена</button>
        <button className="btn primary" disabled={!size} onClick={() => void (format === 'pdf' ? downloadPdf : downloadPicture)(editor, opts).then(onDone)}>{format === 'pdf' ? 'Скачать PDF' : 'Скачать PNG'}</button>
      </div>
    </div>
  );
}

function SearchPop({ editor, anchor, onClose }: { onClose: () => void; editor: Editor; anchor: RailAnchor | null }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const found = useMemo(() => findOnBoard(editor.shown(), q), [q, editor.board.getVersion()]); // eslint-disable-line react-hooks/exhaustive-deps
  const input = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<React.CSSProperties>();
  useEffect(() => { input.current?.focus(); }, []);
  useLayoutEffect(() => {
    const el = popRef.current;
    if (!anchor || !el) { setAt(undefined); return; }
    const edge = 8, h = el.offsetHeight;
    const top = Math.max(edge, Math.min(anchor.button.top, innerHeight - h - edge));
    const placement = railPopupPlacement(anchor, innerWidth);
    setAt({ top, left: placement.left, right: placement.right });
  }, [anchor, q, found.length]);
  // Ctrl+F again picks what's typed, to type something new.
  useEffect(() => {
    const again = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') input.current?.select(); };
    window.addEventListener('keydown', again);
    return () => window.removeEventListener('keydown', again);
  }, []);
  const go = (f: Found, i: number) => {
    setActive(i);
    const it = editor.board.get(f.id);
    if (!it) return;
    flyTo(editor, cameraFor(editor, boxOf(it), 0.5, Math.max(editor.cam.z, 1)));
    editor.setSelection([f.id]);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (found.length) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
    } else if (e.key === 'Enter' && found.length) {
      // Enter goes to the one picked, and Enter again to the next.
      const i = Math.min(active, found.length - 1);
      go(found[i], i);
      setActive((i + 1) % found.length);
    }
  };
  return (
    <div ref={popRef} className="pop labs-pop search-pop" role="dialog" aria-label="Поиск по доске"
      data-rail-side={anchor ? railPopupPlacement(anchor, innerWidth).side : undefined} style={at}>
      <PanelHeading title="Поиск по доске" onClose={onClose} />
      <SearchField id="labs-search" input={input} placeholder="Найти на доске" value={q}
        onChange={value => { setQ(value); setActive(0); }} onKeyDown={onKey} />
      {!q.trim() && <p className="muted search-hint">{popupText('Ищет в стикерах, текстах, фигурах, задачах, таблицах и фреймах. Enter переходит к следующему.')}</p>}
      {q.trim() && !found.length && <p className="muted">{popupText('Ничего не нашлось')}</p>}
      {found.length > 0 && <>
        <p className="muted search-count">Найдено: {found.length}{found.length >= 50 ? '+' : ''}</p>
        <ul className="search-list" role="listbox">
          {found.map((f, i) => {
            const s = snippet(f);
            return (
              <li key={f.id} role="option" aria-selected={i === active}>
                <button className={i === active ? 'on' : ''} onClick={() => go(f, i)} onPointerEnter={() => setActive(i)}>
                  <span className="search-kind">{f.kind}</span>
                  <span className="search-text">{s.before}<mark>{s.match}</mark>{s.after}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </>}
    </div>
  );
}

function TimerPop({ onStart, placement, onClose }: { onClose: () => void; onStart: (minutes: number) => void; placement: RailPopupPlacement | null }) {
  const [custom, setCustom] = useState('');
  const minutes = Number(custom.replace(',', '.'));
  const ok = minutes > 0 && minutes <= 180;
  const drag = useNumberDrag(ok ? minutes : 0, 0, 180, n => setCustom(String(n)));
  return (
    <div className="pop labs-pop timer-pop" role="dialog" aria-label="Общий таймер" data-rail-side={placement?.side}
      style={placement ? { left: placement.left, right: placement.right } : undefined}>
      <PanelHeading title="Общий таймер" onClose={onClose} />
      <p className="muted">{popupText('Отсчёт увидят все, кто сейчас на доске.')}</p>
      <div className="timer-presets">
        {[1, 3, 5, 10, 15].map((m) => <button key={m} className="btn" onClick={() => onStart(m)}>{m} мин</button>)}
      </div>
      <form className="timer-custom" onSubmit={(e) => { e.preventDefault(); if (ok) onStart(minutes); }}>
        <input className="input-compact" id="labs-timer-min" {...drag} inputMode="decimal" placeholder="Своё, мин" aria-label="Минут" value={custom} onChange={(e) => setCustom(e.target.value)} />
        <button className="btn primary" type="submit" disabled={!ok}>Запустить</button>
      </form>
    </div>
  );
}

/** Keep the top row in place until the timer's fading copy has also left the stack. */
function useTopPills() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stack = ref.current;
    if (!stack) return;
    const obstacles = '.topbar, .bar.zoom, .peers, .tools';
    const place = () => {
      const timer = stack.querySelector('.timer-pill');
      if (!timer) {
        stack.classList.remove('with-timer');
        stack.style.left = stack.style.marginTop = '';
        return;
      }
      if (timer.classList.contains('gone')) return;
      stack.classList.add('with-timer');
      const width = stack.offsetWidth, height = stack.offsetHeight;
      const top = parseFloat(getComputedStyle(stack).top);
      const centre = (innerWidth - width) / 2;
      const panels = shownRects(obstacles);
      const row = panels.filter(p => p.top < top + height + EDGE && p.bottom + EDGE > top);
      const fits = (left: number) => left >= EDGE && left + width <= innerWidth - EDGE
        && !row.some(p => crowds({ left, top, width, height }, p));
      const right = row.map(p => p.right + EDGE).filter(x => x > centre).sort((a, b) => a - b);
      const left = row.map(p => p.left - EDGE - width).filter(x => x < centre).sort((a, b) => b - a);
      const x = [centre, ...right, ...left].find(fits);
      stack.style.left = x === undefined ? '50%' : (x + width / 2) + 'px';
      const under = row.filter(p => crowds({ left: centre, top, width, height }, p));
      stack.style.marginTop = x === undefined ? Math.max(0, ...under.map(p => p.bottom + EDGE - top)) + 'px' : '';
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(stack);
    document.querySelectorAll(obstacles).forEach(el => observer.observe(el));
    window.addEventListener('resize', place);
    window.addEventListener('planx:side-panels', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('planx:side-panels', place);
    };
  }, []);
  return ref;
}

function TimerPill({ editor }: { editor: Editor }) {
  const doc = editor.board.doc;
  const { timer, now } = useTimer(doc);
  const left = timer ? Math.min(leftOf(timer, now), timer.total) : 0;
  const running = timer?.end !== undefined, ended = !!timer && running && left === 0;
  useEffect(() => {
    if (!ended || !timer?.end) return;
    const t = setTimeout(() => stopTimer(doc), Math.max(0, timer.end + 60000 - Date.now()));
    return () => clearTimeout(t);
  }, [ended, timer?.end, doc]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!timer) return null;
  return (
    <div className={`labs-pill timer-pill ${ended ? 'ended' : ''} ${!running ? 'paused' : ''}`} role="timer" aria-label="Общий таймер">
      <Glyph id="timer" className="pill-icon" />
      <span className="timer-clock">{ended ? 'Время вышло' : clockText(left)}</span>
      <span className="timer-track"><i style={{ width: `${(timer.total ? left / timer.total : 0) * 100}%` }} /></span>
      {!ended && (running
        ? <button className="pill-btn" aria-label="Пауза" onClick={() => pauseTimer(doc)}><Glyph id="pause-l" /></button>
        : <button className="pill-btn" aria-label="Продолжить" onClick={() => resumeTimer(doc)}><Glyph id="play-l" /></button>)}
      <button className="pill-btn text" aria-label="Ещё минута" onClick={() => addMinute(doc)}>+1</button>
      <button className="pill-btn timer-close" aria-label="Убрать таймер" onClick={() => stopTimer(doc)}><PanelIcon name="cross" /></button>
    </div>
  );
}
