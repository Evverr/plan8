import { customizeOn, subscribeCustomize } from '../../labs/customize';
import { pointerKind } from '../../device';
import { PanelUndo, usePanelSteps } from '../../labs/panelUndo';
import { startPanelMove } from './store';
import { useContext, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

export type Edge = 'top' | 'bottom' | 'left' | 'right';

// The visible stripe is narrower than the mouse and touch hit areas.
const ZONE = 8, ZONE_FINGER = 14;

/** A drag from a panel's edge: told how far the pointer has gone, and when it's let go. */
export interface GripDrag { move: (dx: number, dy: number) => void; done: () => void }
export type Grips = Partial<Record<Edge, { cursor: string; start: () => GripDrag | null }>>;

/** Only menu setup owns panel edges. Outside it even a long press belongs to the controls. */
export function useGrip(ref: RefObject<HTMLElement | null>, grips: Grips) {
  const editor = useContext(PanelUndo);
  const remember = usePanelSteps(editor, 'rail');
  const finish = useRef<(() => void) | null>(null);
  const show = (edge: Edge | null) => {
    const el = ref.current;
    if (!el || (el.dataset.gripEdge ?? null) === edge) return;
    if (edge) el.dataset.gripEdge = edge;
    else delete el.dataset.gripEdge;
    el.style.cursor = edge ? grips[edge]!.cursor : '';
  };
  useEffect(() => {
    const clear = () => { finish.current?.(); show(null); };
    const unsubscribe = subscribeCustomize(clear);
    return () => { unsubscribe(); clear(); };
  }, [ref]);
  const edgeAt = (e: Pick<PointerEvent, 'pointerType' | 'clientX' | 'clientY'>): Edge | null => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return null;
    const z = pointerKind(e.pointerType) === 'touch' ? ZONE_FINGER : ZONE, x = e.clientX, y = e.clientY;
    const across = x >= r.left && x <= r.right, along = y >= r.top && y <= r.bottom;
    const at: Record<Edge, boolean> = {
      top: across && y >= r.top && y - r.top <= z, bottom: across && y <= r.bottom && r.bottom - y <= z,
      left: along && x >= r.left && x - r.left <= z, right: along && x <= r.right && r.right - x <= z,
    };
    return (Object.keys(grips) as Edge[]).find((k) => at[k]) ?? null;
  };
  return {
    onPointerMove(e: ReactPointerEvent) {
      if (!finish.current && customizeOn()) show(e.buttons ? null : edgeAt(e));
    },
    onPointerLeave() { if (!finish.current) show(null); },
    onPointerDown(e: ReactPointerEvent): boolean {
      if (!customizeOn() || finish.current || e.button !== 0) return false;
      const edge = edgeAt(e), el = ref.current;
      if (!edge || !el) return false;
      const finishMove = editor && grips[edge]!.cursor === 'move' ? startPanelMove() : null;
      const drag = grips[edge]!.start();
      if (!drag) return false;
      e.preventDefault();
      e.stopPropagation();
      show(edge);
      const { clientX: x0, clientY: y0, pointerId } = e;
      document.body.style.cursor = grips[edge]!.cursor;
      el.setAttribute('data-gripped', '');
      const move = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) drag.move(ev.clientX - x0, ev.clientY - y0);
      };
      const up = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        finish.current?.();
        if (customizeOn() && ev.type === 'pointerup' && pointerKind(ev.pointerType) !== 'touch') show(edgeAt(ev));
      };
      finish.current = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        document.body.style.cursor = '';
        el.removeAttribute('data-gripped');
        finish.current = null;
        show(null);
        drag.done();
        const undo = finishMove?.();
        if (undo) remember(undo);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      return true;
    },
  };
}
