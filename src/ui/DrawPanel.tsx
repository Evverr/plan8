import { finishDocInk } from '../labs/docInk';
import { useEscape } from './useEscape';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DRAW_TOOLS, INK_RANGE, type Editor, type Pens, type PenTool, type Tool } from '../editor/editor';
import { useDarkTheme } from '../labs/theme';
import { penColor } from '../editor/tools';
import { resolveInk, INK_COLORS, INK_EXTRA_SWATCH, INK_LIGHT_SWATCHES, INK_STRONG_SWATCHES, MARKER_OPACITY } from '../model/types';
import { useLabs } from '../labs/labs';
import { PEN_MAX, PenScale, penSize } from '../labs/penScale';
import { ERASER_SIZES, eraserStyle, setEraserStyle, subscribeEraser } from '../labs/eraseArea';
import { PanelIcon, type PanelIconName } from './PanelIcon';
import { useSortable } from './sortable';
import { swatchStyle } from './ColorChoices';
import { ColorPicker } from './ColorPicker';
import { Switch } from './Switch';

const PENS: Array<[Tool | 'formula', PanelIconName, string]> = [
  ['pen', 'pen', 'Ручка (P)'],
  ['marker', 'highlighter', 'Маркер (M)'],
  ['eraser', 'eraser', 'Ластик (E)'],
  // "Перо" (src/labs), while it's switched on.
  ['nib', 'pen-nib', 'Перо: клики — вершины, клик по первой — фигура, Esc, Enter, двойной клик или повторное касание последней точки — линия'],
  ['smart', 'design', 'Смарт-рисование'],
  ['formula', 'function', 'Формулы'],
];

/** How opaque a pen's lines come out unless set otherwise. */
export const penOpacity = (tool: PenTool) => (tool === 'marker' ? MARKER_OPACITY : 1);

const swatch = (color: string) => (color.startsWith('#') ? color : INK_COLORS[color] || 'var(--ink)');
/** Preset dots grow with the line width, within the 30px button. */
function dot(size: number, max: number) {
  const diameter = Math.round(4 + (Math.min(size, max) / max) * 18);
  return { width: diameter, height: diameter };
}

/** A slider under its name, with how much it's at. */
function Slider({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void }) {
  const p = Math.round(((value - min) / (max - min)) * 100);
  return (
    <label className="ink-slider">
      <span>{label}<b>{value}{unit}</b></span>
      <input type="range" min={min} max={max} value={value} aria-label={label} style={{ '--p': `${p}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** Drawing tools next to the tool rail, as in Miro: pen, highlighter, eraser, then the pen's three presets.
 *  Clicking the preset in use opens its colours and widths. */
export function DrawPanel({ editor, tool, pens, backToShapes, onFinish }: { editor: Editor; tool: Tool; pens: Pens; backToShapes?: () => void; onFinish?: () => void }) {
  const penLabel = (t: Tool | 'formula', label: string) => editor.docDrawingId && t === tool && (t === 'pen' || t === 'marker') ? 'Продолжить печатать под рисунком' : label;
  const [editing, setEditing] = useState(false);
  useEscape(editing, () => setEditing(false));
  const [picking, setPicking] = useState(false);
  useEscape(editing && picking, () => setPicking(false));
  const [settings, setSettings] = useState(false);
  useEscape(settings, () => setSettings(false));
  useEffect(() => {
    if (!settings) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('[data-draw-settings]')) setSettings(false);
    };
    window.addEventListener('pointerdown', away, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
    };
  }, [settings]);
  // Pen, highlighter and eraser can be rearranged by holding them; the presets stay put.
  const labs = useLabs(), pens0 = PENS.filter(([t]) => t === 'formula' ? labs.formula : t !== 'nib' || labs.nib);
  const sort = useSortable('planx-order-draw', pens0.map(([t]) => t), 'y');
  const pen = tool === 'nib' || tool === 'smart' ? 'pen' : tool === 'pen' || tool === 'marker' ? tool : null;
  const dark = useDarkTheme();
  const finePen = pen === 'pen' && labs.penScale;
  const penSet = editor.penSet('pen');
  const set = pen === 'pen' ? {
    ...penSet,
    presets: penSet.presets.map((p, i) => ({ ...p, size: penSize(p.size, finePen), color: resolveInk(penColor(p, i), dark) })),
  } : pen ? pens[pen] : null;
  // "Ластик кружком" (src/labs): its size, or whole lines.
  const eraser = useSyncExternalStore(subscribeEraser, eraserStyle);
  const erasing = tool === 'eraser' && labs.softEraser;
  const arrow = !!backToShapes && editor.lineFromShapes === 'arrow';
  const feedback = arrow && editor.feedbackArrow;
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = popup.current;
    const rail = box?.parentElement;
    const preset = rail?.querySelector<HTMLElement>(':scope > .ink-preset.on');
    if (!box || !rail || !preset) return;
    const place = () => {
      const rect = rail.getBoundingClientRect();
      const y = rect.top + rail.clientTop;
      const center = preset.offsetTop + preset.offsetHeight / 2;
      const top = Math.max(8 - y, Math.min(center - box.offsetHeight / 2, innerHeight - 8 - y - box.offsetHeight));
      box.style.top = top + 'px';
      const right = innerWidth - rect.right;
      const flip = right < box.offsetWidth + 18 && rect.left > right;
      const x = rect.left + rail.clientLeft;
      const preferred = flip ? `-${box.offsetWidth}px - var(--s10)` : '100% + var(--s10)';
      box.style.left = `clamp(${8 - x}px, ${preferred}, ${innerWidth - x - box.offsetWidth - 8}px)`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(rail);
    observer.observe(box);
    window.addEventListener('resize', place);
    rail.addEventListener('transitionend', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      rail.removeEventListener('transitionend', place);
    };
  }, [editing, tool, set?.active, erasing]);

  const count = Math.max(pens.pen.presets.length, pens.marker.presets.length);
  const missing = count - (set?.presets.length ?? (erasing ? 1 : 0));
  return (
    <div ref={sort.ref as React.RefObject<HTMLDivElement>} className={`draw-panel sortable ${sort.sorting ? 'sorting' : ''}`} role="toolbar" aria-label={backToShapes ? 'Линия' : 'Рисование'}
      {...sort.container}>
      {backToShapes ? (
        <>
          <button className={arrow ? 'fb' : 'fb on'} title={arrow ? 'Линия' : 'Вернуться к фигурам'}
            aria-label={arrow ? 'Линия' : 'Вернуться к фигурам'} aria-pressed={!arrow}
            onClick={() => { setEditing(false); if (arrow) editor.setTool('nib', 'shapes'); else backToShapes(); }}>
            <PanelIcon name="shape-line" />
          </button>
          {labs.taperedArrow && <button className={arrow && !feedback ? 'fb on' : 'fb'} title="Клиновидная стрелка"
            aria-label="Клиновидная стрелка" aria-pressed={arrow && !feedback}
            onClick={() => { setEditing(false); editor.setTool('nib', 'shapeArrow'); }}>
            <PanelIcon name="tapered-arrow" />
          </button>}
          {labs.taperedArrow && labs.feedbackArrow && <button className={feedback ? 'fb on' : 'fb'} title="Стрелка с отзывом"
            aria-label="Стрелка с отзывом" aria-pressed={feedback}
            onClick={() => { setEditing(false); editor.setTool('nib', 'feedbackArrow'); }}>
            <PanelIcon name="feedback-arrow" />
          </button>}
        </>
      ) : sort.render(Object.fromEntries(pens0.map(([t, icon, label]) => [t, (
        <button className={`fb ${tool === t ? 'on' : ''}`} title={penLabel(t, label)} aria-label={penLabel(t, label)} aria-pressed={tool === t}
          onClick={() => {
            setEditing(false);
            if (t === tool && finishDocInk(editor)) { onFinish?.(); return; }
            if (t === 'formula') editor.openFormula();
            else editor.setTool(t);
          }}>
          <PanelIcon name={icon} />
        </button>
      )])))}
      {pen && set && (
        <>
          <div className="tsep" />
          {set.presets.map((p, i) => (
            <button key={i} className={`ink-preset ${set.active === i ? 'on' : ''}`} title={arrow ? 'Цвет' : 'Цвет и толщина'}
              aria-label={`Набор ${i + 1}`} aria-pressed={set.active === i}
              onClick={() => { if (set.active === i) setEditing(!editing); else { setEditing(false); editor.pickPen(pen, i); } }}>
              <i style={{ ...swatchStyle(swatch(p.color)), ...dot(p.size, finePen ? PEN_MAX : INK_RANGE[pen][1]), opacity: p.op ?? penOpacity(pen) }} />
            </button>
          ))}
          {editing && (
            <div ref={popup} className="ink-style ink-style-color" role="dialog" aria-label={arrow ? 'Цвет' : 'Цвет и толщина'} data-nosort>
              <div className="ink-color-rows">
                <div className="ink-colors">
                  {[...INK_LIGHT_SWATCHES, INK_EXTRA_SWATCH].map(([c, color]) => (
                    <button key={c} className={`sw ${set.presets[set.active].color === c ? 'on' : ''}`} style={swatchStyle(color)}
                      aria-label={`Цвет ${c}`} onClick={() => editor.setPenStyle(pen, set.active, { color: c })} />
                  ))}
                </div>
                <div className="ink-colors">
                  {INK_STRONG_SWATCHES.map(([c, color]) => (
                    <button key={c} className={`sw ${set.presets[set.active].color === c ? 'on' : ''}`} style={swatchStyle(color)}
                      aria-label={`Цвет ${c}`} onClick={() => editor.setPenStyle(pen, set.active, { color: c })} />
                  ))}
                  {/* Custom is the eleventh circle of the strong row. */}
                  <div className="cp-wrap">
                    <button className={`sw custom ${set.presets[set.active].color.startsWith('#') || picking ? 'on' : ''}`} aria-label="Свой цвет"
                      style={set.presets[set.active].color.startsWith('#') ? swatchStyle(set.presets[set.active].color) : undefined} onClick={() => setPicking(!picking)} />
                    {picking && <ColorPicker value={swatch(set.presets[set.active].color).startsWith('#') ? swatch(set.presets[set.active].color) : '#212121'}
                      onChange={(c) => editor.setPenStyle(pen, set.active, { color: c })} />}
                  </div>
                </div>
              </div>
              <div className="ink-sliders">
                {/* How opaque its lines really come out (a highlighter's see-through by default), and how thick; kept for each set. */}
                <Slider label="Прозрачность" unit="%" min={0} max={100} value={Math.round((set.presets[set.active].op ?? penOpacity(pen)) * 100)}
                  onChange={(n) => { const v = n / 100; editor.setPenStyle(pen, set.active, { op: v === penOpacity(pen) ? undefined : v }); }} />
                {arrow ? null : finePen ? (
                  <PenScale size={set.presets[set.active].size} onChange={size => editor.setPenStyle(pen, set.active, { size })} />
                ) : (
                  <Slider label="Толщина" unit=" px" min={INK_RANGE[pen][0]} max={INK_RANGE[pen][1]} value={set.presets[set.active].size}
                    onChange={size => editor.setPenStyle(pen, set.active, { size })} />
                )}
              </div>
            </div>
          )}
        </>
      )}
      {erasing && (
        <>
          <div className="tsep" />
          <button className="ink-preset on" title="Размер ластика" aria-label="Размер ластика" onClick={() => setEditing(!editing)}>
            <i style={{ background: 'var(--ink)', width: Math.round(4 + (eraser.size / ERASER_SIZES[1]) * 18), height: Math.round(4 + (eraser.size / ERASER_SIZES[1]) * 18), opacity: eraser.whole ? 0.3 : 1 }} />
          </button>
          {editing && (
            <div ref={popup} className="ink-style" role="dialog" aria-label="Ластик" data-nosort>
              <Slider label="Размер" unit=" px" min={ERASER_SIZES[0]} max={ERASER_SIZES[1]} value={eraser.size} onChange={(v) => setEraserStyle({ size: v })} />
              <label className="ink-check"><input type="checkbox" checked={!!eraser.whole} onChange={(e) => setEraserStyle({ whole: e.target.checked || undefined })} />Стирать линию целиком</label>
            </div>
          )}
        </>
      )}
      {!backToShapes && <>
        <div className="tsep" aria-hidden="true" data-nosort />
        <button className={`fb ${settings ? 'on' : ''}`} title="Настройки рисования" aria-label="Настройки рисования"
          aria-expanded={settings} data-nosort data-draw-settings
          onClick={() => { setEditing(false); setPicking(false); setSettings(!settings); }}>
          <PanelIcon name="settings" />
        </button>
      </>}
      {settings && (
        <div className="board-menu shape-menu drawing-settings" role="dialog" aria-label="Настройки рисования" data-nosort data-draw-settings>
          {(['pen', 'marker'] as const).map(tool => (
            <Slider key={tool} label={tool === 'pen' ? 'Сглаживание ручки' : 'Сглаживание фломастера'}
              unit="%" min={0} max={100} value={pens[tool].presets[pens[tool].active].smoothing ?? 50}
              onChange={value => editor.setDrawingSmoothing(tool, value)} />
          ))}
          <div className="menu-item">
            <button className="menu-row" role="switch" aria-checked={!!pens.scaleWithZoom}
              onClick={() => editor.setDrawingScale(!pens.scaleWithZoom)}>
              <span>Масштабирование</span>
              <Switch on={!!pens.scaleWithZoom} decorative />
            </button>
          </div>
        </div>
      )}
      {/* Measure absent preset rows without adding space to the visible rail. */}
      {missing > 0 && <span aria-hidden="true" className="draw-missing" style={{
        height: `calc(${missing} * (var(--e34) + var(--gap)) + ${set || erasing ? '0px' : 'var(--s7) + var(--gap)'})`,
      }} />}
    </div>
  );
}

export const isDrawTool = (t: Tool) => DRAW_TOOLS.includes(t);
