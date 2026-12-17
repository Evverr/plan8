import { PanelUndo, usePanelSteps } from '../labs/panelUndo';
import { useContext, useLayoutEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

export interface PanelDragStart {
  pointer: { x: number; y: number };
  offset: { x: number; y: number };
  rect: { left: number; top: number; right: number; bottom: number };
}

export interface PanelDragVisual {
  classList: { remove: (...tokens: string[]) => void };
  style: { setProperty: (property: string, value: string) => unknown };
}

export interface PanelDragAnchor { cx: number; bottom: number }
export interface PanelDragSession {
  key: string;
  anchor?: PanelDragAnchor;
  remember?: (undo: () => void) => void;
}

const SLOP = 12, EDGE = 8;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** What makes this one appearance of a contextual panel; another selection gets the default place. */
export const panelDragIdentity = (place: string, itemIds: string[], cells: number[], linkIds: string[]) =>
  `${place}|${itemIds.join(',')}|${cells.join(',')}|${linkIds.join(',')}`;

/** One temporary place belongs to one selection, even while its panel changes shape. */
export function syncPanelDragSession(session: PanelDragSession, key: string): PanelDragSession {
  if (session.key !== key) { session.key = key; session.anchor = undefined; }
  return session;
}

export const panelDragAnchor = (rect: { left: number; width: number; bottom: number }): PanelDragAnchor =>
  ({ cx: rect.left + rect.width / 2, bottom: rect.bottom });

/** Where a text panel opened by T should inherit the selection panel's place. */
export function panelDragHandoff(rect: { left: number; width: number; bottom: number } | null, moved: boolean, over: boolean) {
  if (!rect || (over && !moved)) return undefined;
  return { cx: rect.left + rect.width / 2, bottom: rect.bottom };
}

/** On unmount the leaving copy must keep the final offset; a new panel session clears it. */
export function clearPanelDragVisual(el: PanelDragVisual, preservePosition: boolean): void {
  el.classList.remove('panel-user-dragging');
  if (preservePosition) return;
  // Custom properties inherit. Keeping explicit zeroes prevents a nested popup from inheriting the
  // offset of a parent panel that the user has dragged elsewhere and applying that offset twice.
  el.style.setProperty('--panel-drag-x', '0px');
  el.style.setProperty('--panel-drag-y', '0px');
  el.classList.remove('panel-user-moved');
}

/** The temporary offset after a pointer move, kept far enough inside the viewport to grab again. */
export function panelDragOffset(start: PanelDragStart, pointer: { x: number; y: number }, viewport: { width: number; height: number }) {
  const dx = pointer.x - start.pointer.x, dy = pointer.y - start.pointer.y;
  if (Math.hypot(dx, dy) <= SLOP) return { moved: false, x: start.offset.x, y: start.offset.y };
  return {
    moved: true,
    x: start.offset.x + clamp(dx, EDGE - start.rect.left, viewport.width - EDGE - start.rect.right),
    y: start.offset.y + clamp(dy, EDGE - start.rect.top, viewport.height - EDGE - start.rect.bottom),
  };
}

/** Offset that puts a newly shaped or remounted panel back at its selection session's screen anchor. */
export function panelDragRestoreOffset(offset: { x: number; y: number }, rect: PanelDragStart['rect'], anchor: PanelDragAnchor,
  viewport: { width: number; height: number }) {
  const dx = clamp(anchor.cx - (rect.left + rect.right) / 2, EDGE - rect.left, viewport.width - EDGE - rect.right);
  const dy = clamp(anchor.bottom - rect.bottom, EDGE - rect.top, viewport.height - EDGE - rect.bottom);
  return { x: offset.x + dx, y: offset.y + dy };
}

interface Press {
  pointerId: number;
  el: HTMLElement;
  start: PanelDragStart;
  moved: boolean;
  cleanup: () => void;
}

/**
 * Moves a contextual panel only for its current appearance. A small movement remains a click; once
 * it becomes a drag, the click on the button under the pointer is swallowed.
 */
export function useTransientPanelDrag<T extends HTMLElement>(ref: RefObject<T>, resetKey: string, canStart: () => boolean = () => true,
  session?: PanelDragSession) {
  const rememberPopup = usePanelSteps(useContext(PanelUndo), resetKey);
  const offset = useRef({ x: 0, y: 0 });
  const active = useRef<Press | null>(null);
  const swallowClick = useRef(false);

  const stop = () => {
    const pressed = active.current;
    pressed?.cleanup();
    pressed?.el.classList.remove('panel-user-dragging');
    active.current = null;
    swallowClick.current = false;
  };
  const reset = () => {
    stop();
    offset.current = { x: 0, y: 0 };
    const el = ref.current;
    if (el) clearPanelDragVisual(el, false);
  };
  useLayoutEffect(() => {
    reset();
    const el = ref.current;
    return () => { stop(); if (el) clearPanelDragVisual(el, true); };
  }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerDownCapture = (e: ReactPointerEvent<T>) => {
    if (e.button !== 0 || !canStart()) return;
    const el = ref.current, target = e.target as Element;
    // A nested popover moves itself, not the panel it came from. Controls dragged for their own value stay controls.
    if (!el || target.closest('[data-transient-panel]') !== el
      || target.closest('input, textarea, select, [contenteditable="true"], [data-no-panel-drag]')) return;
    active.current?.cleanup();
    const rect = el.getBoundingClientRect();
    const before = session?.anchor;
    const press: Press = {
      pointerId: e.pointerId,
      el,
      moved: false,
      start: { pointer: { x: e.clientX, y: e.clientY }, offset: { ...offset.current }, rect },
      cleanup: () => {},
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== press.pointerId || active.current !== press) return;
      const next = panelDragOffset(press.start, { x: ev.clientX, y: ev.clientY }, { width: innerWidth, height: innerHeight });
      if (!next.moved) return;
      if (!press.moved) {
        press.moved = true;
        swallowClick.current = true;
        el.classList.add('panel-user-dragging');
        el.classList.add('panel-user-moved');
      }
      offset.current = { x: next.x, y: next.y };
      el.style.setProperty('--panel-drag-x', `${next.x}px`);
      el.style.setProperty('--panel-drag-y', `${next.y}px`);
      ev.preventDefault();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== press.pointerId || active.current !== press) return;
      press.cleanup();
      active.current = null;
      el.classList.remove('panel-user-dragging');
      const previous = press.start.offset;
      if (press.moved && (previous.x !== offset.current.x || previous.y !== offset.current.y)) {
        if (session) {
          session.anchor = panelDragAnchor(el.getBoundingClientRect());
          // The same selection may now have a different toolbar mounted.
          session.remember?.(() => { session.anchor = before; });
        } else {
          rememberPopup(() => {
            offset.current = previous;
            el.style.setProperty('--panel-drag-x', previous.x + 'px');
            el.style.setProperty('--panel-drag-y', previous.y + 'px');
            el.classList.toggle('panel-user-moved', !!(previous.x || previous.y));
          });
        }
      }
      if (press.moved) setTimeout(() => { swallowClick.current = false; }, 0);
    };
    press.cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    active.current = press;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const onClickCapture = (e: ReactMouseEvent<T>) => {
    if (!swallowClick.current) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const restoreSession = () => {
    const el = ref.current, anchor = session?.anchor;
    if (!el || active.current) return;
    if (!anchor) {
      if (el.classList.contains('panel-user-moved')) reset();
      return;
    }
    const next = panelDragRestoreOffset(offset.current, el.getBoundingClientRect(), anchor, { width: innerWidth, height: innerHeight });
    offset.current = next;
    el.style.setProperty('--panel-drag-x', `${next.x}px`);
    el.style.setProperty('--panel-drag-y', `${next.y}px`);
    el.classList.add('panel-user-moved');
  };

  return {
    onPointerDownCapture,
    onClickCapture,
    restoreSession,
    ownsPointer: (pointerId: number) => active.current?.pointerId === pointerId,
  };
}
