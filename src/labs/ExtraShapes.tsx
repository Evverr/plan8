import { useLayoutEffect, useRef } from 'react';
import type { Editor, Tool } from '../editor/editor';
import { PanelIcon, type PanelIconName } from '../ui/PanelIcon';
import { useToolDrag } from '../ui/useToolDrag';
import { useEscape } from '../ui/useEscape';
import { diagramTools } from './diagramShapes';
import './extraShapes.css';

// Pairs are laid out from the bottom up. Keep the original pair next to the trigger.
const tools: Tool[] = ['arrow', 'longHexagon', ...diagramTools];
const groups = Array.from({ length: Math.ceil(tools.length / 10) }, (_, i) => tools.slice(i * 10, i * 10 + 10));

export function ExtraShapes({ editor, anchor, shapes, onClose }: {
  editor: Editor; anchor: HTMLButtonElement; shapes: [Tool, PanelIconName, string][]; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const drag = useToolDrag(editor, onClose);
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

  const tile = (tool: Tool) => {
    const [, icon, label] = shapes.find(([key]) => key === tool)!;
    const selected = editor.tool === tool;
    return <button key={tool} className={`fb ${selected ? 'on' : ''}`} title={label} aria-label={label}
      data-shape={tool} aria-pressed={selected}
      {...drag.button(tool)}>
      <PanelIcon name={icon} />
    </button>;
  };
  return <div ref={panel} className="pop extra-shapes" role="dialog" aria-label="Дополнительные фигуры" data-nosort
    {...drag.panel}>
    <div className="extra-shape-scroll">
      <div className="extra-shape-groups">
        {groups.map((tools, group) => <div key={group} className="extra-shape-group">
          {tools.map(tile)}
        </div>)}
      </div>
    </div>
    {drag.preview}
  </div>;
}
