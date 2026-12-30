import { DIAGRAM_SHAPES, diagramTools, isDiagramShape } from '../labs/diagramShapes';
import { useEscape } from './useEscape';
import { NumberField } from './NumberField';
import { useEffect, useRef, useState } from 'react';
import type { Editor, Tool } from '../editor/editor';
import { setShapeStyle, shapePatch, useShapeStyle, type ShapeStyle } from '../editor/shapeStyle';
import { Switch } from './Switch';
import { PanelIcon, type PanelIconName } from './PanelIcon';
import { useSortable } from './sortable';
import { ToolPreview } from './ToolPreview';
import { labOn } from '../labs/labs';
import { ExtraShapes } from '../labs/ExtraShapes';

export const SHAPES: Array<[Tool, PanelIconName, string]> = [
  ['rect', 'landscape', 'Прямоугольник (R)'],
  ['ellipse', 'ellipse', 'Эллипс (O)'],
  ['cloud', 'shape-cloud', 'Облако'],
  ['cylinder', 'shape-cylinder', 'Цилиндр'],
  ['triangle', 'triangle', 'Треугольник'],
  ['rhombus', 'rhombus', 'Ромб'],
  ['pentagon', 'pentagon', 'Пятиугольник'],
  ['star', 'star', 'Звезда'],
  ['hexagon', 'hexagon', 'Шестиугольник'],
  ['parallelogram', 'parallelogram', 'Параллелограмм'],
  ['trapezoid', 'trapezoid', 'Трапеция'],
  ['cross', 'shape-cross', 'Крест'],
  ['arrow', 'arrow', 'Стрелка-фигура'],
  ['longHexagon', 'long-hexagon', 'Вытянутый шестиугольник'],
  ...diagramTools.map((key): [Tool, PanelIconName, string] => [key, key, DIAGRAM_SHAPES[key].label]),
];

export const extraTool = (t: Tool) => t === 'longHexagon' || isDiagramShape(t);

export const shapeAvailable = ([tool]: typeof SHAPES[number]) =>
  (tool !== 'cylinder' || labOn('cylinder')) && (!extraTool(tool) || labOn('extraShapes'));

// The line uses the pen, but is not a replacement shape in the swap picker.
const tools: typeof SHAPES = [...SHAPES.filter(([t]) => !extraTool(t)), ['nib', 'line-straight', 'Линия']];

/** Figures next to the tool rail, opened by holding its shapes button; pick one, then drag out its box
 *  on the board, or drag it off the panel onto the board. Under them a gear: how they come out (see
 *  ShapeMenu). */
export function ShapePanel({ editor, tool, zoom, onLine }: { editor: Editor; tool: Tool; zoom: number; onLine: (button: HTMLButtonElement) => void }) {
  const sort = useSortable('planx-order-shapes', tools.map(([t]) => t), 'y', {}, {
    preview: (key) => key === 'nib' ? <span className="tp-icon"><PanelIcon name="line-straight" /></span> : <ToolPreview editor={editor} tool={key as Tool} zoom={zoom} />,
    drop: (key, at) => {
      if (key !== 'nib') { editor.dropItem(key as Tool, at); return; }
      editor.addLine([-1, 1].map(sign => {
        const p = editor.toWorld(at.x + sign * 60, at.y - sign * 60);
        return { p, i: p, o: p };
      }), { shapeLine: true });
    },
  });
  const [menu, setMenu] = useState(false);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const extra = labOn('extraShapes');
  useEscape(menu, () => setMenu(false));
  return (
    <div ref={sort.ref as React.RefObject<HTMLDivElement>} className={`draw-panel shape-panel sortable ${sort.sorting ? 'sorting' : ''}`} role="toolbar" aria-label="Фигуры"
      {...sort.container}>
      <div className="shape-choices" data-scroll-y onScroll={() => setAnchor(null)}>{sort.render(Object.fromEntries(tools.filter(shapeAvailable).map(([t, icon, label]) => [t,
        t === 'arrow' && extra ? (
        <button className={`fb ${anchor || tool === 'arrow' || extraTool(tool) ? 'on' : ''}`} title="Дополнительные фигуры"
          aria-label="Дополнительные фигуры" aria-expanded={!!anchor} aria-haspopup="dialog" data-more-shapes
          onClick={e => setAnchor(anchor ? null : e.currentTarget)}>
          <PanelIcon name={icon} />
        </button>
      ) : (
        <button className={`fb ${tool === t ? 'on' : ''}`} title={label} aria-label={label.replace(/ \(.*\)$/, '')} aria-pressed={tool === t}
          onClick={e => { if (t === 'nib') onLine(e.currentTarget); else editor.setTool(t); }}>
          <PanelIcon name={icon} />
        </button>
      )])))}</div>
      <div className="tsep" aria-hidden="true" data-nosort />
      <button className={`fb ${menu ? 'on' : ''}`} data-shape-settings title="Настройки фигур" aria-label="Настройки фигур" aria-expanded={menu} data-nosort
        onClick={() => setMenu(!menu)}>
        <PanelIcon name="settings" />
      </button>
      {menu && <ShapeMenu editor={editor} onClose={() => setMenu(false)} />}
      {anchor && extra && <ExtraShapes editor={editor} anchor={anchor} shapes={SHAPES} onClose={() => setAnchor(null)} />}
      {sort.ghost}
    </div>
  );
}

/** The gear's menu, as the board's: how new shapes come out, and the selected ones too as it's changed. */
function ShapeMenu({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const s = useShapeStyle();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element | null)?.closest?.('[data-shape-settings]')) onClose(); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  const change = (patch: Partial<ShapeStyle>) => {
    setShapeStyle(patch);
    const shapes = editor.selectedItems().filter((i) => i.type === 'rect' || i.type === 'ellipse' || i.type === 'polygon');
    if (shapes.length) editor.board.transact(() => shapes.forEach((i) => editor.board.update(i.id, shapePatch(i.type, patch))));
  };
  const row = (label: string, end: React.ReactNode, onClick?: () => void) => (
    <div className="menu-item">
      <div className="menu-row" role="menuitem" tabIndex={-1} onClick={onClick}>
        <span>{label}</span>
        {end}
      </div>
    </div>
  );
  return (
    <div ref={ref} className="board-menu shape-menu" role="menu" data-nosort>
      {row('Обводка', <Switch on={s.stroke} />, () => change({ stroke: !s.stroke }))}
      {row('Заливка', <Switch on={!s.noFill} />, () => change({ noFill: !s.noFill }))}
      {row('Текст по центру', <Switch on={s.center} />, () => change({ center: !s.center }))}
      {row('Пропорционально', <Switch on={s.square} />, () => change({ square: !s.square }))}
      {row('Скругление', (
        <NumberField editor={editor} label="Скругление углов" min={0} max={200} unit="px" value={s.rad}
          onChange={rad => change({ rad })} />
      ))}
    </div>
  );
}
