import { useEffect, useRef, type PointerEvent } from 'react';
import type { Editor } from '../editor/editor';
import { useCustomize } from './customize';

const HOLD_MS = 420;

/** A short click unlocks or resets to 100%; releasing after a hold must never reset the zoom. */
export function useZoomLock(editor: Editor, enabled: boolean) {
  const customizing = useCustomize();
  const press = useRef<{ id: number; x: number; y: number; start: number; timer: number } | null>(null);
  const skipClick = useRef(false);
  function cancel() {
    if (!press.current) return;
    clearTimeout(press.current.timer);
    press.current = null;
  }
  useEffect(() => {
    if (!enabled) editor.setZoomLocked(false);
    window.addEventListener('blur', cancel);
    return () => { cancel(); window.removeEventListener('blur', cancel); };
  }, [enabled, editor, customizing]);

  function toggleLock() {
    cancel();
    skipClick.current = true;
    editor.setZoomLocked(!editor.zoomLocked);
  }
  function end(e: PointerEvent) {
    if (press.current?.id === e.pointerId) cancel();
  }
  return {
    'data-nosort': enabled && !customizing ? true : undefined,
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      cancel();
      skipClick.current = false;
      if (!enabled || customizing) return;
      const button = e.currentTarget;
      // Include the time a touch spent in the browser's input queue.
      const elapsed = Math.max(0, performance.now() - e.timeStamp);
      const timer = window.setTimeout(() => {
        if (button.isConnected) toggleLock();
        else cancel();
      }, Math.max(0, Math.ceil(HOLD_MS - elapsed)));
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: e.timeStamp, timer };
    },
    onPointerMove(e: PointerEvent) {
      const p = press.current;
      if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) {
        skipClick.current = true;
        cancel();
      }
    },
    onPointerUp(e: PointerEvent) {
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      // A busy browser can dispatch pointerup before the overdue timer.
      // Event timestamps measure the actual press, excluding time in the queue.
      if (e.timeStamp - p.start >= HOLD_MS) toggleLock();
      else cancel();
    },
    onPointerCancel: end, onPointerLeave: end, onLostPointerCapture: end,
    onClick() {
      if (skipClick.current) { skipClick.current = false; return; }
      if (editor.zoomLocked) editor.setZoomLocked(false);
      else editor.zoomCenter(1 / editor.cam.z);
    },
  };
}
