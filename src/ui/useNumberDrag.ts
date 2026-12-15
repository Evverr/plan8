import { useLayoutEffect, useRef, type PointerEvent } from 'react';
import type { Editor } from '../editor/editor';

const PIXELS_PER_STEP = 4;
type Drag = {
  id: number;
  x: number;
  y: number;
  value: number;
  moved: boolean;
  editor?: Editor;
};

/** Drag a number horizontally or tap to type. Capture before focus so a drag
 * on a tablet doesn't open the keyboard or start handwriting on the board. */
export function useNumberDrag(value: number, min: number, max: number, change: (next: number) => void, editor?: Editor) {
  const drag = useRef<Drag | null>(null);

  function stop() {
    const current = drag.current;
    drag.current = null;
    current?.editor?.endChange();
  }
  useLayoutEffect(() => {
    window.addEventListener('blur', stop);
    return () => { window.removeEventListener('blur', stop); stop(); };
  }, []);

  function move(e: PointerEvent<HTMLInputElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      const dy = Math.abs(e.clientY - d.y);
      if (dy >= PIXELS_PER_STEP && dy > Math.abs(dx)) { stop(); return; }
      if (Math.abs(dx) < PIXELS_PER_STEP) return;
      d.moved = true;
    }
    const steps = Math.trunc(dx / PIXELS_PER_STEP);
    if (!steps) return;
    const next = Math.max(min, Math.min(max, d.value + steps));
    // Discard overshoot so reversing at a limit works immediately.
    d.x = next === min || next === max ? e.clientX : d.x + steps * PIXELS_PER_STEP;
    if (next === d.value) return;
    if (editor && !d.editor) {
      d.editor = editor;
      editor.beginChange();
    }
    d.value = next;
    change(next);
  }

  function cancel(e: PointerEvent<HTMLInputElement>) {
    if (drag.current?.id === e.pointerId) stop();
  }
  return {
    'data-number-drag': '',
    onPointerDown(e: PointerEvent<HTMLInputElement>) {
      if (e.button !== 0 || !e.isPrimary || drag.current) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, value, moved: false };
    },
    onPointerMove: move,
    onPointerUp(e: PointerEvent<HTMLInputElement>) {
      move(e);
      if (drag.current?.id !== e.pointerId) return;
      const tap = !drag.current.moved;
      stop();
      if (tap) {
        const input = e.currentTarget;
        input.readOnly = false;
        input.focus({ preventScroll: true });
        input.select();
      }
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
  };
}
