import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Editor, Tool } from '../editor/editor';
import { layerRoot } from '../labs/sideViewport';
import { STICKY_DEFAULT } from '../model/types';
import { inRailGap } from './railGap';
import { ToolPreview } from './ToolPreview';

type Drag = { id: number; tool: Tool; x: number; y: number };

/** Fixed tool palettes: click to select, or pull the pressed choice straight onto the canvas. */
export function useToolDrag(editor: Editor, onClose?: () => void) {
  const start = useRef<Drag | null>(null);
  const [ghost, setGhost] = useState<Drag | null>(null);
  const dragged = useRef(false);

  const button = (tool: Tool) => ({
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0 || start.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragged.current = false;
      start.current = { id: e.pointerId, tool, x: e.clientX, y: e.clientY };
    },
    onClick(e: MouseEvent<HTMLButtonElement>) {
      if (dragged.current && e.detail) return;
      editor.setTool(tool);
      onClose?.();
    },
  });
  const move = (e: PointerEvent) => {
    const d = start.current;
    if (!d || d.id !== e.pointerId || (!dragged.current && Math.hypot(d.x - e.clientX, d.y - e.clientY) < 5)) return;
    dragged.current = true;
    setGhost({ ...d, x: e.clientX, y: e.clientY });
  };
  const finish = (e: PointerEvent) => {
    const d = start.current;
    if (!d || d.id !== e.pointerId) return;
    start.current = null;
    setGhost(null);
    const canvas = editor.canvas;
    if (!dragged.current || e.type !== 'pointerup' || !canvas || document.elementFromPoint(e.clientX, e.clientY) !== canvas) return;
    const r = canvas.getBoundingClientRect();
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (d.tool === 'sticky') editor.addSticky(STICKY_DEFAULT, at);
    else editor.dropItem(d.tool, at);
    onClose?.();
  };
  return {
    button,
    panel: { onPointerMove: move, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish },
    preview: ghost && !inRailGap(ghost.x, ghost.y) && createPortal(
      <div className="pick-ghost preview" style={{ left: ghost.x, top: ghost.y }}>
        <ToolPreview editor={editor} tool={ghost.tool} zoom={editor.cam.z} />
      </div>, layerRoot()),
  };
}
