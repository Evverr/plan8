import { useEscape } from './useEscape';
import { DEFAULT_LEFT_RAIL } from './panels/catalog';
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { SHAPE_TOOLS, type Editor, type Pens, type Tool } from '../editor/editor';
import { readFiles } from '../labs/docx';
import { DEFAULTS, STICKY_DEFAULT } from '../model/types';
import { isPoly } from '../editor/tools';
import { finishDocInk } from '../labs/docInk';
import { DrawPanel, isDrawTool } from './DrawPanel';
import { extraTool, ShapePanel, SHAPES } from './ShapePanel';
import { panelScale, usePanelSize } from './panels/size';
import { useRail } from './panels/rail';
import { PanelIcon, type PanelIconName } from './PanelIcon';
import { isSeparator, useSortable } from './sortable';
import { ToolPreview } from './ToolPreview';
import { useToolDrag } from './useToolDrag';
import { readText, writeText } from '../storage';
import { labOn, useLabs } from '../labs/labs';
import { joinDropped, railOver } from '../labs/linkJoint';
import { ObjectsMenu, OBJECTS } from '../labs/ObjectsMenu';
import { LinePanel } from '../labs/LinePanel';
import { useRailItems, useRegisterRailItems, type RailItem } from './panels/RailItemsContext';
import { useRailLayout } from './panels/railLayout';
import { hiddenToolClass, sharedRailDropOut, VerticalRailButton } from './panels/VerticalRails';
import type { RailAnchor } from './panels/railPopup';

/** Tool panel from the Figma mockup (Mol / Bar vertical). */
const TOOLS: Partial<Record<string, [Tool, PanelIconName, string]>> = {
  select: ['select', 'cursor', 'Выбор (V)'],
  hand: ['hand', 'hand', 'Рука (H)'],
  sticky: ['sticky', 'sticker', 'Заметки (N)'],
  text: ['text', 'text', 'Текст (T)'],
  task: ['task', 'circle-check', 'Задача'],
  table: ['table', 'columns', 'Таблица'],
  mind: ['mind', 'branch', 'Майнд-карта'],
  page: ['page', 'file', 'Документ'],
};

/** Buttons from the mockup that have no feature behind them yet. */
const LATER: Partial<Record<string, [PanelIconName, string]>> = {};

/** The solid versions of the rail's icons, shown while the button's on ("Сплошная выбранная иконка", src/labs);
 *  those without one stay as they are, in white. */
const SOLID: Partial<Record<PanelIconName, PanelIconName>> = {
  landscape: 'landscape-solid', star: 'star-solid', sticker: 'sticker-solid', 'circle-check': 'circle-check-solid', columns: 'columns-solid', branch: 'branch-solid',
  package: 'package-solid', 'pen-nib': 'pen-nib-solid', image: 'image-solid', smile: 'smile-solid', path: 'path-solid', comment: 'comment-solid',
};

/** Rail buttons that make something on the board when dragged off the rail, and their icons. */
const ICONS: Partial<Record<string, PanelIconName>> = { draw: 'marker', image: 'image', audio: 'microphone', smile: 'smile', frames: 'frame', oval: 'star' };

/** The "more" column at full size: its padding top and bottom, its buttons and the gap between them
 *  (scaled as the panels are, the way the styles round them). */
const MORE_COL = { pad: 15, size: 30, gap: 18 };
export const moreCol = (k: number) => ({ pad: Math.round(MORE_COL.pad * k) * 2, size: Math.round((MORE_COL.size * k) / 2) * 2, gap: Math.round(MORE_COL.gap * k) });

/** Rail buttons with variants, opened by click or hold. */
const VARIANTS = new Set(['oval', 'draw', 'objects', 'lines']);

const SHAPE_KEY = 'planx-last-shape';
function savedShape(): Tool {
  const t = readText(SHAPE_KEY) as Tool | null;
  if (t && SHAPE_TOOLS.includes(t)) return t;
  return 'star';
}

const DRAW_KEY = 'planx-last-draw';
type DrawChoice = Tool | 'formula';
const DRAW_ICONS: Partial<Record<DrawChoice, PanelIconName>> = { pen: 'pen', marker: 'highlighter', eraser: 'eraser', nib: 'pen-nib', smart: 'design', formula: 'function' };
function savedDraw(): DrawChoice {
  const t = readText(DRAW_KEY) as DrawChoice | null;
  if (t === 'formula') return labOn('formula') ? t : 'pen';
  return t && isDrawTool(t) && (t !== 'nib' || labOn('nib')) ? t : 'pen';
}

export function Toolbar({ editor, tool, pens, zoom, docked, iconsOpen, onToggleIcons, recorderOpen, onToggleRecorder, onRecordAt }: {
  editor: Editor; tool: Tool; pens: Pens; zoom: number; docked: boolean; iconsOpen: boolean; onToggleIcons: () => void;
  recorderOpen: boolean; onToggleRecorder: () => void;
  /** The audio note's button dropped on the board: its recorder there, the note put there. */
  onRecordAt: (at: { x: number; y: number }) => void;
}) {
  // Formulas share the drawing shortcut, even though they open a dialog instead of a canvas tool.
  const labs = useLabs();
  const lastDraw = useRef<DrawChoice>(savedDraw());
  if (lastDraw.current === 'formula' && !labs.formula) lastDraw.current = 'pen';
  const shapeLine = editor.lineFromShapes && tool === 'nib';
  const drawing = isDrawTool(tool) && !shapeLine;
  if (drawing && lastDraw.current !== tool) {
    lastDraw.current = tool;
    writeText(DRAW_KEY, tool);
  }
  const drawIcon = DRAW_ICONS[lastDraw.current] ?? 'pen';
  // Likewise the shapes button brings back the figure used last, and shows it, the next time too.
  const lastShape = useRef<Tool>(savedShape());
  const shaping = SHAPE_TOOLS.includes(tool);
  if (shaping && lastShape.current !== tool) {
    lastShape.current = tool;
    writeText(SHAPE_KEY, tool);
  }
  if ((lastShape.current === 'cylinder' && !labs.cylinder) || (extraTool(lastShape.current) && !labs.extraShapes)) lastShape.current = 'star';
  const shapeIcon = SHAPES.find(([t]) => t === lastShape.current)?.[1] ?? 'star';
  // "Объекты" (src/labs): its button opens the menu of them; dragged off the rail, it makes the one used last.
  const lastObject = useRef<Tool>('timeline');
  const objecting = OBJECTS.some(([t]) => t === tool);
  if (objecting) lastObject.current = tool;
  // Keep the choices available until this user places an item or link.
  const [variants, setVariants] = useState<string | null>(null);
  useEscape(!!variants || editor.feedbackArrow, () => {
    setVariants(null);
    if (editor.feedbackArrow) {
      editor.setTool('select');
      editor.setSelection([]);
    }
  });
  useEffect(() => {
    if (editor.feedbackArrow && (!labs.taperedArrow || !labs.feedbackArrow)) {
      editor.setTool('select');
      setVariants(null);
    }
  }, [editor, labs.taperedArrow, labs.feedbackArrow]);
  useEffect(() => {
    if (!variants) return;
    const off = editor.board.onLocalInsert(() => {
      if (variants === 'oval' && editor.feedbackArrow) return;
      // A drawing in a document is still in progress after the first stroke.
      if (variants !== 'draw' || !editor.docDrawingId) setVariants(null);
    });
    const onFormulaOpen = (event: Event) => {
      if (variants === 'draw' && !(event as CustomEvent).detail?.id) {
        lastDraw.current = 'formula';
        writeText(DRAW_KEY, 'formula');
        // Keep the tools available on cancel. The insert listener closes them on success.
        return;
      }
      setVariants(null);
    };
    window.addEventListener('planx:formula', onFormulaOpen);
    const close = (e: PointerEvent) => {
      if (e.target === editor.canvas && variants !== 'objects') return;
      if (variants === 'draw' && (e.target as Element | null)?.closest?.('.formula-layer, .formula-help')) return;
      if (!(e.target as Element | null)?.closest?.(`.draw-panel, .objects-menu, [data-key="${variants}"], [data-more-key="${variants}"]`)) setVariants(null);
    };
    window.addEventListener('pointerdown', close, true);
    return () => {
      off();
      window.removeEventListener('planx:formula', onFormulaOpen);
      window.removeEventListener('pointerdown', close, true);
    };
  }, [variants, editor]);
  const toggleVariants = (key: string, next: Tool) => {
    const closing = variants === key;
    const target = closing ? 'select' : next;
    if (tool !== target || shapeLine) editor.setTool(target);
    setVariants(closing ? null : key);
  };
  // The emoji popup goes as another of the rail's buttons is pressed: what's open is the last pressed.
  useEffect(() => {
    if (!iconsOpen) return;
    const close = (e: PointerEvent) => {
      const b = (e.target as Element | null)?.closest?.('.tools [data-key], .tools-more [data-more-key]'), key = b?.getAttribute('data-key') ?? b?.getAttribute('data-more-key');
      if (key && key !== 'smile') onToggleIcons();
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [iconsOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const filePicker = useRef<HTMLInputElement>(null);
  /** Where pictures from the file dialog go: a drop point when the picture button was dragged onto the board. */
  const pictureAt = useRef<{ x: number; y: number } | undefined>(undefined);

  // A button dragged off the rail turns into what it makes and lands on the board there; buttons
  // that make nothing to preview stay an icon (and the picture button opens its dialog for that spot).
  const toolOf = (key: string): Tool | null =>
    key === 'sticky' ? (tool === 'pad' && labs.stickyPad ? 'pad' : 'sticky') :
    key === 'frames' ? 'frame' : key === 'oval' ? lastShape.current : key === 'objects' ? lastObject.current : ['text', 'task', 'table', 'mind', 'page'].includes(key) ? key as Tool : null;
  const dropOut = {
    // (Only what makes something on the board, or opens for it there: the pen, the eraser… never go out.)
    can: (key: string) => !!toolOf(key) || key === 'image' || key === 'audio',
    preview: (key: string) => {
      const t = toolOf(key), icon = TOOLS[key]?.[1] ?? ICONS[key];
      return (t && <ToolPreview editor={editor} tool={t} zoom={zoom} />) || (icon ? <span className="tp-icon"><PanelIcon name={icon} /></span> : null);
    },
    // Holding still also opens the choices without starting a drag.
    // («Стопка стикеров», src/labs: the sticker's too, a sticker or a pad of them.)
    hold: (key: string) => { if (!VARIANTS.has(key) && !(key === 'sticky' && labOn('stickyPad'))) return false; setVariants(key); return true; },
    // Over the board, a line picked: its middles show and take what this would make ("Узел на линии", src/labs).
    over: (key: string, at: { x: number; y: number } | null) => {
      const t = toolOf(key), d = t ? DEFAULTS[(isPoly(t) ? 'polygon' : t) as keyof typeof DEFAULTS] : undefined;
      if (labOn('linkJoint')) railOver(editor, at && d ? at : null, d ? { w: d.w, h: d.h } : null);
    },
    drop: (key: string, at: { x: number; y: number }) => {
      const t = toolOf(key);
      // A line picked: dropped on its middle, what's made goes into it ("Узел на линии", src/labs).
      const sel = [...editor.selection], line = labOn('linkJoint') && sel.length === 1 && editor.board.getLink(sel[0]) ? sel[0] : null;
      if (t === 'sticky') editor.addSticky(STICKY_DEFAULT, at);
      else if (t) editor.dropItem(t, at);
      if (t && line) joinDropped(editor, line, editor.selectedItems()[0]);
      else if (key === 'image') { pictureAt.current = at; filePicker.current?.click(); }
      else if (key === 'audio') onRecordAt(at);
    },
  };

  const makeItem = (key: string, active: boolean, title: string, icon: PanelIconName, onClick: (anchor: RailAnchor) => void, disabled = false, expanded?: boolean): RailItem => {
    const solid = active && labs.solidTool;
    const item: RailItem = {
      id: key,
      source: 'tools',
      icon: solid ? SOLID[icon] ?? icon : icon,
      solid,
      title,
      active,
      disabled,
      expanded,
      onClick,
    };
    if (dropOut.can?.(key)) {
      item.onDropToBoard = (at) => dropOut.drop(key, at);
      item.preview = dropOut.preview(key);
    }
    if (dropOut.hold) item.hold = () => dropOut.hold?.(key) ?? false;
    if (dropOut.over) item.over = (at) => dropOut.over?.(key, at);
    return item;
  };
  const ownItem = (key: string): RailItem | null => {
    const t = TOOLS[key], later = LATER[key];
    if (key === 'sticky' && labs.stickyPad) return makeItem(key, tool === 'sticky' || tool === 'pad', tool === 'pad' ? 'Стопка стикеров' : 'Заметки (N)', tool === 'pad' ? 'collection' : 'sticker', () => toggleVariants(key, tool === 'pad' ? 'pad' : 'sticky'), false, variants === key);
    if (t) return makeItem(key, tool === t[0], t[2], t[1], () => editor.setTool(t[0]), key === 'page' && !labs.docPage);
    if (key === 'frames') return makeItem(key, tool === 'frame', 'Фрейм (F)', 'frame', () => { if (!editor.frameSelection()) editor.setTool('frame'); });
    if (key === 'oval') return makeItem(key, shaping || shapeLine, 'Фигуры', shapeLine ? 'shape-line' : shapeIcon, () => toggleVariants(key, lastShape.current), false, variants === 'oval');
    if (key === 'draw') {
      const writing = editor.docDrawingId && (tool === 'pen' || tool === 'marker');
      return makeItem(key, drawing, writing ? 'Продолжить печатать под рисунком' : lastDraw.current === 'formula' ? 'Формулы' : 'Рисование (P)', drawIcon,
        () => {
          if (finishDocInk(editor)) setVariants(null);
          else toggleVariants(key, lastDraw.current === 'formula' ? 'select' : lastDraw.current);
        }, false, variants === 'draw');
    }
    if (key === 'lines') return makeItem(key, tool === 'link', 'Линия', 'path', () => toggleVariants(key, 'link'), labs.linkTool, variants === 'lines');
    if (key === 'objects') return makeItem(key, objecting || variants === 'objects', 'Объекты', 'package', () => setVariants(variants === 'objects' ? null : 'objects'), !labs.objects, variants === 'objects');
    if (key === 'image') return makeItem(key, false, 'Картинка', 'image', () => { pictureAt.current = undefined; filePicker.current?.click(); });
    if (key === 'audio') return makeItem(key, recorderOpen, 'Аудиозаметка', 'microphone', onToggleRecorder, false, recorderOpen);
    if (key === 'smile') return makeItem(key, iconsOpen, 'Эмодзи, стикеры и иконки (I)', 'smile', onToggleIcons, false, iconsOpen);
    if (later) return makeItem(key, false, `${later[1]} (скоро)`, later[0], () => {}, true);
    return null;
  };
  const ownItems: Record<string, RailItem> = {};
  DEFAULT_LEFT_RAIL.forEach((key) => {
    const item = ownItem(key);
    if (item) ownItems[key] = item;
  });
  useRegisterRailItems('tools', ownItems);
  const registered = useRailItems(), items = { ...registered, ...ownItems }, layout = useRailLayout();
  const leftOrder = [...layout.left];
  leftOrder.splice(leftOrder.includes('hand') ? leftOrder.indexOf('hand') + 1 : Math.min(2, leftOrder.length), 0, 'sep');
  // Hold a button to lift it, then drag it up or down the rail; the others make way.
  const sort = useSortable('planx-tools-order', leftOrder, 'y', { ellipse: 'task', frame: 'table' }, sharedRailDropOut());
  const present = (key: string) => isSeparator(key) || !!items[key] && !items[key].disabled;

  // On a screen too short for the whole rail, the buttons that don't fit go under a "more" button
  // at its end, which opens them in a row beside it.
  const all = sort.visible(present);
  const rail = useRail(sort, all);
  const fit = rail.fit;
  const [panelSize] = usePanelSize();
  const [moreOpen, setMoreOpen] = useState(false);
  useEscape(moreOpen, () => setMoreOpen(false));
  const moreRef = useRef<HTMLButtonElement>(null), menuRef = useRef<HTMLDivElement | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    window.addEventListener('resize', redraw);
    return () => window.removeEventListener('resize', redraw);
  }, []);
  const main = sort.visible(present, fit);
  const hidden = all.filter((k) => !main.includes(k) && !isSeparator(k));
  // A press anywhere but the row and its button closes it.
  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !moreRef.current?.contains(t)) setMoreOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [moreOpen]);
  if (moreOpen && !hidden.length) setMoreOpen(false);
  // The "more" panel stands level with the rail's bottom edge, as tall as fits under the top bar;
  // further buttons go into more columns.
  const railBottom = sort.ref.current?.getBoundingClientRect().bottom ?? innerHeight / 2;
  const col = moreCol(panelSize === 'l' ? 1 : panelScale());
  const morePadding = col.pad - 2 * 4; // The tools overflow rail trims 4px at each end.
  const moreRows = Math.max(1, Math.min(hidden.length, Math.floor((railBottom - rail.clear - morePadding + col.gap) / (col.size + col.gap))));
  // The selection panel keeps clear of what opens beside the rail.
  useEffect(() => { window.dispatchEvent(new Event('planx:side-panels')); }, [moreOpen, variants]);
  // The variants stand level with the button they open from (on the rail or in "more"), kept within
  // the rail's height (their top or bottom even with its, taller ones from its top); first put there
  // at once, then gliding as they change size.
  const placed = useRef<string | null>(null);
  const lineAnchorY = useRef(0);
  useLayoutEffect(() => {
    if (!variants) { placed.current = null; return; }
    const linePanel = variants === 'oval' && shapeLine;
    const btn = document.querySelector(`:is(.tools, .tools-more) [data-key="${variants}"]`)?.getBoundingClientRect();
    const el = document.querySelector<HTMLElement>('.draw-panel');
    if (!el || (!btn && !linePanel)) return;
    const rail = sort.ref.current?.getBoundingClientRect();
    const lo = rail ? rail.top : 12, hi = rail ? rail.bottom : innerHeight - 12;
    // Anchor drawing tools using the tallest variant. Changing the visible
    // preset count then moves only the bottom edge, even during transitions.
    const drawingPanel = variants === 'draw';
    const h = el.offsetHeight + (drawingPanel ? el.querySelector<HTMLElement>('.draw-missing')?.offsetHeight ?? 0 : 0);
    // Keep the first line tool where the user clicked, even in a scrolled or reordered Shapes rail.
    const lineButton = linePanel && el.querySelector<HTMLElement>(':scope > .fb');
    const y = lineButton ? lineAnchorY.current - lineButton.offsetTop - lineButton.offsetHeight / 2 + h / 2
      : !btn || h >= hi - lo ? lo + h / 2 : Math.max(lo + h / 2, Math.min(hi - h / 2, btn.top + btn.height / 2));
    const bottom = linePanel ? Math.min(hi, innerHeight - 8) : innerHeight - 8;
    const top = Math.max(8, Math.min(y - h / 2, bottom - h));
    const panel = linePanel ? 'shape-line' : variants;
    const first = placed.current !== panel;
    if (first) el.style.transition = 'none';
    el.style.transform = drawingPanel ? 'none' : '';
    el.style.top = `${drawingPanel ? top : variants === 'oval' ? top + h / 2 : y}px`;
    if (first) { void el.offsetHeight; el.style.transition = ''; }
    placed.current = panel;
  });
  // Held and then pulled away, the button is dragged, and its variants close.
  if (variants && sort.sorting) setVariants(null);

  const moreZone = sort.moreZone(hidden);
  const item = (key: string, inMenu = false) => {
    if (isSeparator(key)) return <div key={key} {...sort.item(key)} className={`tsep ${sort.lifted(key) ? 'lifted' : ''}`} />;
    const railItem = items[key];
    if (!railItem || railItem.disabled) return null;
    const element = <VerticalRailButton item={railItem} onUsed={inMenu ? () => setMoreOpen(false) : undefined} />;
    return inMenu ? sort.placeMore(key, element) : sort.place(key, element);
  };

  return (
    <>
    <nav ref={sort.ref} className={`tools sortable ${docked ? 'docked' : ''} ${sort.sorting ? 'sorting' : ''}`} aria-label="Инструменты"
      {...sort.container}
      style={rail.style}
      onPointerDown={(e) => { if (!rail.grip.onPointerDown(e)) sort.container.onPointerDown(e); }}
      onPointerMove={(e) => { if (!sort.sorting) rail.grip.onPointerMove(e); }}
      onPointerLeave={rail.grip.onPointerLeave}>
      {main.map((k) => item(k))}
      {hidden.length > 0 && (
        <button ref={moreRef} className={`fb ${moreOpen ? 'on' : ''} ${hiddenToolClass(hidden, items)}`} title="Ещё" aria-label="Ещё" aria-expanded={moreOpen} data-nosort
          onClick={() => setMoreOpen(!moreOpen)}>
          <PanelIcon name="more" />
        </button>
      )}
    </nav>
    {moreOpen && hidden.length > 0 && (
      <div {...moreZone} ref={(el) => { menuRef.current = el; moreZone.ref(el); }} className={`tools-more sortable ${sort.sorting ? 'sorting' : ''}`}
        role="toolbar" aria-label="Ещё инструменты" aria-orientation="vertical"
        style={{ bottom: innerHeight - railBottom, gridTemplateRows: `repeat(${moreRows}, ${col.size}px)` }}>
        {hidden.map((k) => item(k, true))}
      </div>
    )}
    {variants === 'draw' && <DrawPanel editor={editor} tool={tool} pens={pens} onFinish={() => setVariants(null)} />}
    {variants === 'lines' && <LinePanel editor={editor} tool={tool} />}
    {variants === 'objects' && <ObjectsMenu editor={editor} tool={tool} onPick={(t) => { editor.setTool(t); setVariants(null); }} onClose={() => setVariants(null)} />}
    {variants === 'oval' && (shapeLine
      ? <DrawPanel editor={editor} tool={tool} pens={pens} backToShapes={() => editor.setTool(lastShape.current)} />
      : <ShapePanel editor={editor} tool={tool} zoom={zoom} onLine={button => {
          const rect = button.getBoundingClientRect();
          lineAnchorY.current = rect.top + rect.height / 2;
          editor.setTool('nib', 'shapes');
        }} />)}
    {/* «Стопка стикеров» (src/labs): a sticker or a pad of them. */}
    {variants === 'sticky' && <StickerPanel editor={editor} tool={tool} />}
    <input ref={filePicker} type="file" accept={labs.docx ? 'image/*,.docx' : 'image/*'} multiple hidden
      onChange={(e) => { const at = pictureAt.current; void readFiles(e.target.files ?? []).then((pics) => editor.addPictures(pics, at)); e.target.value = ''; }} />
    {sort.ghost}
    </>
  );
}

function StickerPanel({ editor, tool }: { editor: Editor; tool: Tool }) {
  const drag = useToolDrag(editor);
  return (
    <div className="draw-panel shape-panel" role="toolbar" aria-label="Стикеры" style={{ touchAction: 'none' }} {...drag.panel}>
      {([['sticky', 'sticker', 'Стикер'], ['pad', 'collection', 'Стопка стикеров']] as const).map(([t, icon, label]) => (
        <button key={t} className={`fb ${tool === t ? 'on' : ''}`} title={label} aria-label={label} aria-pressed={tool === t}
          {...drag.button(t)}><PanelIcon name={icon} /></button>
      ))}
      {drag.preview}
    </div>
  );
}
