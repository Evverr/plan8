import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Editor, Tool } from '../editor/editor';
import { PanelIcon, type PanelIconName } from '../ui/PanelIcon';
import { ToolPreview } from '../ui/ToolPreview';
import { inRailGap } from '../ui/railGap';
import { useEscape } from '../ui/useEscape';
import { layerRoot } from './sideViewport';
import { diagramTools } from './diagramShapes';
import './extraShapes.css';

// Pairs are laid out from the bottom up. Keep the original pair next to the trigger.
const tools: Tool[] = ['arrow', 'longHexagon', ...diagramTools];
const groups = Array.from({ length: Math.ceil(tools.length / 10) }, (_, i) => tools.slice(i * 10, i * 10 + 10));

type Drag = { id: number; tool: Tool; x: number; y: number };
export function ExtraShapes({ editor, anchor, shapes, onClose }: {
  editor: Editor; anchor: HTMLButtonElement; shapes: [Tool, PanelIconName, string][]; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<Drag | null>(null);
  const [ghost, setGhost] = useState<Drag | null>(null);
  const dragged = useRef(false);
  useEscape(true, () => { onClose(); anchor.focus({ preventScroll:true }); });
  useLayoutEffect(() => {
    const el = panel.current!, rail = el.parentElement!;
    const position = () => {
      const rect = rail.getBoundingClientRect(), button = anchor.getBoundingClientRect();
      const limit = Math.min(innerHeight - 8, rect.bottom);
      el.style.maxHeight = Math.floor(limit - 8) + 'px';
      // Align the bottom row with the trigger. Use any room below it before scrolling.
      const bottom = button.bottom + 2 * parseFloat(getComputedStyle(el).paddingBottom);
      const top = Math.max(8, Math.min(limit, bottom) - el.offsetHeight);
      el.style.top = Math.floor(top - rect.top) + 'px';
    };
    const away = (e: PointerEvent) => {
      if (!anchor.contains(e.target as Node) && !el.contains(e.target as Node)) onClose();
    };
    position();
    const resize = new ResizeObserver(position);
    resize.observe(rail);
    resize.observe(el);
    window.addEventListener('resize', position);
    window.addEventListener('pointerdown', away, true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('pointerdown', away, true);
    };
  }, [anchor, onClose]);

  const press = (e: ReactPointerEvent<HTMLButtonElement>, tool: Tool) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragged.current = false;
    start.current = { id:e.pointerId, tool, x:e.clientX, y:e.clientY };
  };
  const move = (e: ReactPointerEvent) => {
    const d = start.current;
    if (!d || d.id !== e.pointerId || (!dragged.current && Math.hypot(d.x - e.clientX, d.y - e.clientY) < 5)) return;
    dragged.current = true;
    setGhost({ ...d, x:e.clientX, y:e.clientY });
  };
  const finish = (e: ReactPointerEvent) => {
    const d = start.current;
    if (!d || d.id !== e.pointerId) return;
    start.current = null;
    setGhost(null);
    const canvas = editor.canvas;
    if (!dragged.current || e.type !== 'pointerup' || !canvas || document.elementFromPoint(e.clientX, e.clientY) !== canvas) return;
    const r = canvas.getBoundingClientRect();
    editor.dropItem(d.tool, { x:e.clientX-r.left, y:e.clientY-r.top });
    onClose();
  };
  const tile = (tool: Tool) => {
    const [, icon, label] = shapes.find(([key]) => key === tool)!;
    const selected = editor.tool === tool;
    return <button key={tool} className={`fb ${selected ? 'on' : ''}`} title={label} aria-label={label}
      data-shape={tool} aria-pressed={selected}
      onPointerDown={e => press(e, tool)} onClick={e => {
        if (dragged.current && e.detail) return;
        editor.setTool(tool);
        onClose();
      }}>
      <PanelIcon name={icon} />
    </button>;
  };
  return <div ref={panel} className="pop extra-shapes" role="dialog" aria-label="Дополнительные фигуры" data-nosort
    onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    <div className="extra-shape-scroll">
      <div className="extra-shape-groups">
        {groups.map((tools, group) => <div key={group} className="extra-shape-group">
          {tools.map(tile)}
        </div>)}
      </div>
    </div>
    {ghost && !inRailGap(ghost.x, ghost.y) && createPortal(<div className="pick-ghost preview" style={{ left:ghost.x, top:ghost.y }}>
      <ToolPreview editor={editor} tool={ghost.tool} zoom={editor.cam.z} />
    </div>, layerRoot())}
  </div>;
}
