import { device } from '../device';
import { constraintButton } from './Constraints';
import { useEscape } from './useEscape';
import { opacityKey, type Paint } from '../editor/opacity';
import { darkThemeOn } from '../labs/theme';
import { autoInk } from '../model/color';
import { asOne, type TextPanelItem } from '../labs/multi';
import { isOrdinaryFrame, isShape, resolveInk } from '../model/types';
import { frameFillKey, frameFillPatch, frameStrokeKey, frameStrokeOpacity, frameStrokePatch, SLIDE_WHITE } from '../model/frame';
import { PenWidth } from './PenWidth';
import { marginsOn, subscribeMargins, toggleMargins } from '../labs/docMargins';
import { slideStripOpen, toggleSlideStrip } from '../labs/presentation';
import { hasSlidePalette } from '../labs/slidePalette';
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { fillable, FILLS, CARD_SWATCHES, STICKY_SWATCHES, INK_COLORS, ICON_COLORS, INK_EXTRA_SWATCH, INK_LIGHT_SWATCHES, INK_STRONG_SWATCHES, LIGHT_SWATCHES, MARKER_OPACITY, STRONG_SWATCHES, strokable as canStroke, STROKE_COLORS } from '../model/types';
import { mindRoot, MIND_FILLS, MIND_STROKES, fillOpacity, displayedMindFill, displayedMindStroke } from '../model/mind';
import { colsOf, rowsOf } from '../model/table';
import { copyableLines } from '../labs/tableCopy';
import { PanelIcon, preloadTextIcons, type PanelIconName } from './PanelIcon';
import { openSwap, swapKind } from '../labs/swap';
import { useSortable } from './sortable';
import { PANEL_ORDER_DEFAULTS } from './panels/catalog';
import { swatchStyle, textSwatch } from './ColorChoices';
import { todoSwatches } from '../model/types';
import { ColorPicker } from './ColorPicker';
import { crowds, EDGE, fitPopovers, shownRects } from '../layout';
import { isLocked, labOn, useLabs } from '../labs/labs';
import { hasTidyButton } from '../labs/tidy';
import { AlignButton, LockButton, ReactButton, TidyButton } from '../labs/SelectionLabs';
import { CodeLang } from '../labs/CodeLang';
import { DocSave } from '../labs/DocSave';
import { ColorSwatches } from './ColorSwatches';
import { componentActionFor, ItemMenuButton, LinkParams } from '../labs/ContextMenu';
import { boxOf, instanceBounds } from '../canvas/geometry';
import { panelViewKey, placeOver } from './FormatPanel';
import { cellAnchor } from './cellAnchor';
import { canCrop, croppingId, subscribeCrop, toggleCrop } from '../labs/imageCrop';
import { pickedGroup } from '../labs/groups';
import { rememberSelectionPosition, usePanelNumber } from './panels/store';
import { useGrip } from './panels/grip';
import { customizeOn } from '../labs/customize';
import { FEEDBACK_SWATCHES } from '../labs/feedbackArrow';
import { arrowOpacity, arrowStroke, standaloneArrow } from '../labs/taperedArrow';
import { panelDragIdentity, useTransientPanelDrag, type PanelDragSession } from './transientPanelDrag';
import { taskColorSwatches } from '../model/task';


const same = (vals: Array<string | undefined>): string | null => (vals.length && vals.every((v) => v === vals[0]) ? vals[0] ?? null : null);

/** Rearrangeable buttons. */
/** "2 объекта", "5 объектов", "21 объект". */
const objects = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'объект' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'объекта' : 'объектов'}`;
const ORDER = [...PANEL_ORDER_DEFAULTS['planx-order-selection']];

/**
 * A palette button and the popover of colour controls it opens above it, centred on the button and
 * moved in just enough to stay 8px clear of the screen's edges and of the tool rail when level with
 * it. Every colour control of the panel sits in it.
 */
function Palette({ label, children, onOpen, icon = 'palette', className = '', more }: {
  label: string; children: ReactNode; onOpen?: () => void; icon?: PanelIconName; className?: string;
  more?: { label: string; content: ReactNode };
}) {
  const [open, setOpen] = useState<false | 'main' | 'more'>(false);
  useEscape(!!open, () => setOpen(open === 'more' ? 'main' : false));
  const ref = useRef<HTMLDivElement>(null), popRef = useRef<HTMLDivElement>(null);
  const drag = useTransientPanelDrag(popRef, `${label}:${open}`);
  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!pop) return;
    pop.style.marginLeft = '0px';
    const r = pop.getBoundingClientRect(), rail = document.querySelector('.tools')?.getBoundingClientRect();
    const min = rail && rail.bottom > r.top && rail.top < r.bottom ? rail.right + 8 : 8;
    pop.style.marginLeft = `${Math.max(0, min - r.left) - Math.max(0, r.right - (innerWidth - 8))}px`;
  });
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open]);
  return (
    <div ref={ref} className="op-wrap">
      <button className={`ib ${open ? 'on' : ''}`} title={label} aria-label={label} aria-expanded={!!open} onClick={() => { if (!open) onOpen?.(); setOpen(open ? false : 'main'); }}>
        <PanelIcon name={icon} />
      </button>
      {open && <div key={open} ref={popRef} className={`op-pop palette-pop ${className}`} data-nosort data-transient-panel
        onPointerDownCapture={drag.onPointerDownCapture} onClickCapture={drag.onClickCapture}>
        {open === 'more' && more ? more.content : <>
          {children}
          {more && <button className="ib" title={more.label} aria-label={more.label} onClick={() => setOpen('more')}>
            <PanelIcon name="more-vertical" />
          </button>}
        </>}
      </div>}
    </div>
  );
}

/** Which colours the circles set, fill or outline (a table's lines), or the text's; Shift-click picks
 *  fill and outline both (the text's goes on its own). */
function usePaint(initial: Paint = 'fill'): [Paint[], (which: Paint, shift: boolean) => void] {
  const [paint, setPaint] = useState<Paint[]>([initial]);
  return [paint, (which, shift) => {
    if (!shift || which === 'text' || paint.includes('text')) setPaint([which]);
    else if (!paint.includes(which)) setPaint([...paint, which]);
    else if (paint.length > 1) setPaint(paint.filter((p) => p !== which));
  }];
}

/** The text colours use the same strong row as outlines; old automatic/black values select graphite. */
const TEXT_SWATCHES: Array<[string, string]> = STRONG_SWATCHES;
const NONE_SWATCH: [string, string] = ['none', ''];
const strongKey = (color: string | null) => (!color || color === 'ink' || color === 'black' ? 'graphite' : color);

/** The fill/outline/text switch, each showing its colour now (outline and text where there are), and a
 *  line after it. */
function PaintSwitch({ paint, pick, fill, stroke, fillLabel, strokeLabel, down, downLabel, text }: {
  paint: Paint[]; pick: (which: Paint, shift: boolean) => void; fill?: string | null; stroke?: string | null; fillLabel: string; strokeLabel?: string;
  /** A table's: the lines down between its columns, a second outline circle. */
  down?: string | null; downLabel?: string; text?: string;
}) {
  const fillLook = !fill ? 'var(--line)' : fill.startsWith('#') ? fill : fill === 'none' ? 'transparent' : FILLS[fill] ?? FILLS.blue;
  const lineLook = (c: string | null | undefined) => !c || c === 'none' ? 'var(--line)' : c.startsWith('#') ? c
    : c === 'ink' ? 'var(--ink)' : STROKE_COLORS[c] || INK_COLORS[c] || 'var(--shape-stroke)';
  const strokeLook = lineLook(stroke);
  return (
    <>
      <div className="sw-group paint-target">
        {fill !== undefined && <button className={`ib ${paint.includes('fill') ? 'on' : ''}`} title={`${fillLabel} (с Shift — вместе)`} aria-label={fillLabel}
          aria-pressed={paint.includes('fill')} onClick={(e) => pick('fill', e.shiftKey)}>
          <span className={`paint-fill ${fill === 'none' ? 'none' : ''}`} style={swatchStyle(fillLook)} />
        </button>}
        {stroke !== undefined && (
          <button className={`ib ${paint.includes('stroke') ? 'on' : ''}`} title={`${strokeLabel} (с Shift — вместе)`} aria-label={strokeLabel}
            aria-pressed={paint.includes('stroke')} onClick={(e) => pick('stroke', e.shiftKey)}>
            <span className="paint-stroke" style={{ borderColor: strokeLook }} />
          </button>
        )}
        {down !== undefined && (
          <button className={`ib ${paint.includes('down') ? 'on' : ''}`} title={`${downLabel} (с Shift — вместе)`} aria-label={downLabel}
            aria-pressed={paint.includes('down')} onClick={(e) => pick('down', e.shiftKey)}>
            <span className="paint-stroke" style={{ borderColor: lineLook(down) }} />
          </button>
        )}
        {text !== undefined && (
          <button className={`ib ${paint.includes('text') ? 'on' : ''}`} title="Цвет текста" aria-label="Цвет текста"
            aria-pressed={paint.includes('text')} onClick={(e) => pick('text', e.shiftKey)}>
            {/* (As the text panel's: its icon over a bar in the colour.) */}
            <PanelIcon name="color" /><i className="swatch font-swatch" style={swatchStyle(text)} />
          </button>
        )}
      </div>
      <div className="sep" />
    </>
  );
}

/** Colour circles (the picked one marked) and any colour from the browser's own picker. */
function Swatches({ swatches, current, onPick, label, noneLabel, editor, showCustom = true, pickerHex }: {
  swatches: Array<[string, string]>; current: string | null; onPick: (c: string) => void; label: string; noneLabel: string; editor: Editor; showCustom?: boolean; pickerHex?: string;
}) {
  const custom = current?.startsWith('#') && !swatches.some(([k]) => k === current) ? current : null;
  const selectedHex = pickerHex ?? swatches.find(([key]) => key === current)?.[1] ?? INK_COLORS[current ?? ''];
  // Any colour: the picker opens over its circle; a press anywhere else closes it.
  const [picking, setPicking] = useState(false);
  useEscape(picking, () => setPicking(false));
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!picking) return;
    const close = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setPicking(false); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [picking]);
  return (
    <>
      {swatches.map(([k, v]) => (
        <button key={k} className={`sw ${k === 'none' ? 'none' : ''} ${current === k ? 'on' : ''}`} style={swatchStyle(v)}
          aria-label={k === 'none' ? noneLabel : `${label} ${k}`} onClick={() => onPick(k)} />
      ))}
      {showCustom && <div ref={wrap} className="cp-wrap">
        <button className={`sw custom ${custom || picking ? 'on' : ''}`} style={custom ? swatchStyle(custom) : undefined} aria-label="Свой цвет"
          aria-expanded={picking} onClick={() => setPicking(!picking)} />
        {picking && <ColorPicker value={custom ?? (selectedHex?.startsWith('#') ? selectedHex : STRONG_SWATCHES[0][1])} onChange={onPick} onStart={() => editor.beginChange()} onEnd={() => editor.endChange()} />}
      </div>}
    </>
  );
}

// A named colour means a light fill but a strong stroke or text colour.
// Keep native keys for those cases and use the exact HEX for the opposite row.
function paintValue(row: Array<[string, string]>, hex: string) {
  return row.find(([, value]) => value.toLowerCase() === hex.toLowerCase())?.[0] ?? hex;
}

function DoubleSwatches({ editor, target, current, onPick, allowNone, light, strong }: {
  editor: Editor; target: 'fill' | 'stroke' | 'text'; current: string | null;
  onPick: (hex: string) => void; allowNone: boolean;
  light: Array<[string, string]>; strong: Array<[string, string]>;
}) {
  const native = target === 'fill' ? light : strong;
  const hex = native.find(([key]) => key === current)?.[1] ?? current ?? '';
  const top = paintValue(light, hex), bottom = paintValue(strong, hex);
  const inLight = top !== hex;
  const none = target === 'stroke' || (target === 'fill' && allowNone);
  const label = target === 'fill' ? 'Цвет' : target === 'stroke' ? 'Цвет обводки' : 'Цвет текста';
  return (
    <div className="ink-palette-rows">
      <div className="ink-palette-row">
        <Swatches editor={editor} swatches={none ? [...light, NONE_SWATCH] : light}
          current={inLight || hex === 'none' ? top : null} showCustom={false}
          onPick={key => onPick(key === 'none' ? key : FILLS[key])}
          label={target === 'fill' ? label : label + ' (светлый)'} noneLabel={target === 'fill' ? 'Без заливки' : 'Без обводки'} />
      </div>
      <div className="ink-palette-row">
        <Swatches editor={editor} swatches={strong} current={inLight ? null : bottom}
          pickerHex={hex.startsWith('#') ? hex : undefined}
          onPick={key => onPick(strong.find(([name]) => name === key)?.[1] ?? key)}
          label={target === 'fill' ? 'Контрастная заливка' : label} noneLabel="" />
      </div>
    </div>
  );
}

/** The opacity slider with its percent, after a line; dragging it is one change. */
function OpacitySlider({ editor, value, onChange, targets }: { editor: Editor; value: number; onChange: (v: number) => void; targets?: Paint[] }) {
  useLayoutEffect(() => {
    if (!targets) return;
    editor.opacityTargets = targets;
    return () => { if (editor.opacityTargets === targets) editor.opacityTargets = undefined; };
  }, [editor, targets]);
  const pct = Math.round(value * 100);
  return (
    <>
      <div className="sep" />
      <input type="range" min={0} max={100} value={pct} onKeyDown={e => opacityKey(e, v => editor.board.transact(() => onChange(v)))} aria-label="Прозрачность, %" style={{ '--p': `${pct}%` } as React.CSSProperties}
        onPointerDown={() => { editor.beginChange(); window.addEventListener('pointerup', () => editor.endChange(), { once: true }); }}
        onChange={(e) => onChange(Number(e.target.value) / 100)} />
      <span>{pct}%</span>
    </>
  );
}

function InkSwatches({ editor, current, strong, onPick, outline = false }: {
  editor: Editor; current: string | null; strong: Array<[string, string]>; onPick: (color: string) => void; outline?: boolean;
}) {
  const label = outline ? 'Цвет обводки' : 'Цвет рисунка';
  return (
    <div className="ink-palette-rows">
      <div className="ink-palette-row"><Swatches editor={editor} swatches={[...INK_LIGHT_SWATCHES, INK_EXTRA_SWATCH, ...(outline ? [NONE_SWATCH] : [])]}
        current={current} onPick={onPick} label={label} noneLabel="Без обводки" showCustom={false} /></div>
      <div className="ink-palette-row"><Swatches editor={editor} swatches={strong} current={current}
        onPick={onPick} label={label} noneLabel="" /></div>
    </div>
  );
}

function ItemColors({ editor, items, selection }: { editor: Editor; items: Item[]; selection: Item[] }) {
  const callout = selection.length === 1 ? editor.feedbackView().cards.get(selection[0].id) : undefined;
  const [paint, pick] = usePaint(callout || items.every(i => i.smartShape) ? 'stroke' : 'fill');
  const slide = hasSlidePalette(editor, editor.selection);
  const darkInk = !slide && darkThemeOn();
  const colorable = items.filter(fillable), icons = items.filter((i) => i.type === 'icon' || i.type === 'formula');
  // (A kanban, «Канбан», src/labs: its fill and how opaque only; a «Титул», its icon's colour and how opaque.)
  const strokable = items.filter((i) => (i.type === 'mind' || canStroke(i)) && !i.kb && !i.hd), texted = !colorable.every((i) => i.kb || i.hd || i.todo || (i.host && editor.cardParts(editor.board.get(i.host))));
  const get = (id: string) => editor.board.get(id);
  const canFill = colorable.some(i => i.type !== 'mind' || !mindRoot(i, get).mnb);
  const fill = same(colorable.map(i => i.type === 'mind' ? displayedMindFill(i, get) : i.hd ? strongKey(i.color ?? 'blue') : i.color));
  const smart = strokable.filter(i => i.smartShape);
  const stroke = same(strokable.map(i => isOrdinaryFrame(i) ? frameStrokeKey(i) : i.type === 'mind' ? displayedMindStroke(i, get)
    : i.smartShape ? resolveInk(i.sc ?? 'ink', darkInk) : i.sc ?? 'gray'));
  // Fill targets can include empty shapes and card backgrounds. Read the actual text targets, as T does.
  const textItem: TextPanelItem | null = !texted ? null : selection.length > 1 ? asOne(selection, get) : selection[0];
  const text = textSwatch(!textItem || textItem.mixedText?.has('tc') ? null : textItem.tc ?? autoInk(textItem, get, undefined, darkInk) ?? 'ink');
  const shown = paint.filter((p) => (p !== 'fill' || canFill) && (p !== 'stroke' || strokable.length) && (p !== 'text' || texted));
  const targets: Paint[] = shown.length ? shown : [canFill ? 'fill' : 'stroke'];
  const target = targets.includes('fill') ? 'fill' : targets.includes('stroke') ? 'stroke' : 'text', both = targets.length > 1;
  const mind = colorable.some(i => i.type === 'mind');
  const shapes = colorable.length > 0 && colorable.every(i => isShape(i) && !(i.host && editor.cardParts(get(i.host))));
  const twoRows = mind || shapes;
  const lightRow = mind && target !== 'text' ? MIND_FILLS : LIGHT_SWATCHES;
  const strongRow = mind && target !== 'text' ? MIND_STROKES : STRONG_SWATCHES;
  const setColor = (c: string) => {
    editor.beginChange();
    if (twoRows && !slide) {
      const strong = paintValue(strongRow, c);
      if (targets.includes('stroke')) editor.setStroke(strong);
      if (targets.includes('fill')) editor.setColor(paintValue(lightRow, c));
      if (targets.includes('text')) editor.setTextStyle({ tc: strong });
      editor.endChange();
      return;
    }
    // Frames restore their paired outline when the fill is applied last.
    if (targets.includes('stroke')) {
      const color = both && c !== 'none' && FILLS[c] ? FILLS[c] : c;
      if (callout && color !== 'none') editor.setInkColor(color, [callout]);
      else editor.setStroke(color, c);
    }
    if (targets.includes('fill')) editor.setColor(c);
    // A text colour given turns the one by itself off; "by itself" back on.
    if (targets.includes('text')) editor.setTextStyle({ tc: c === 'ink' ? undefined : c });
    editor.endChange();
  };
  const titles = colorable.length > 0 && colorable.every(i => i.hd);
  const allowNone = colorable.every((i) => i.type !== 'sticky' && !i.hd);
  // Tasks use the light grey swatch instead of graphite.
  const lists = colorable.length > 0 && colorable.every(i => i.todo);
  const openingPaint = lists || callout ? 'stroke' : mind && canFill ? 'fill' : undefined;
  const cards = colorable.length > 0 && colorable.every(i => i.host && editor.cardParts(get(i.host))?.shape.id === i.id);
  const stickers = colorable.length > 0 && colorable.every((i) => i.type === 'sticky');
  const tasks = colorable.some((i) => i.type === 'task');
  const swatches: Array<[string, string]> = target === 'text' ? TEXT_SWATCHES : titles ? STRONG_SWATCHES : target === 'fill'
    ? [...(tasks ? taskColorSwatches() : stickers ? STICKY_SWATCHES : cards ? CARD_SWATCHES : LIGHT_SWATCHES), ...(allowNone ? [NONE_SWATCH] : [])]
    : [...STRONG_SWATCHES, NONE_SWATCH];
  const opacity = Number(same(target === 'fill' ? colorable.map((i) => String(fillOpacity(i))) : target === 'text' ? colorable.map((i) => String(i.to ?? 1))
    : strokable.map((i) => String(isOrdinaryFrame(i) ? (frameStrokeKey(i) === 'none' ? 0 : frameStrokeOpacity(i))
      : (i.type === 'mind' ? displayedMindStroke(i, get) : i.sc) === 'none' ? 0 : i.so ?? 1))) ?? 1);
  const iconColor = same(icons.map((i) => strongKey(i.color ?? 'ink'))), inks = items.filter((i) => i.type === 'ink'), inkColor = same(inks.map((i) => resolveInk(i.color ?? 'ink', darkInk)));
  const lines = inks.filter(i => i.sharp);
  const inkStrong = inks.every(i => i.feedbackCard) ? FEEDBACK_SWATCHES : INK_STRONG_SWATCHES;
  const inkOpacity = <OpacitySlider editor={editor} value={Number(same(inks.map((i) => String(i.fo ?? (i.hl ? MARKER_OPACITY : 1)))) ?? 1)} onChange={(v) => editor.setOpacity('icon', v)} />;
  if (items.length && items.every(standaloneArrow)) {
    const edge = same(items.map(arrowStroke));
    const outline = !paint.includes('fill');
    const change = (color: string) => editor.board.transact(() => {
      if (paint.includes('fill')) editor.setInkColor(color);
      if (paint.includes('stroke')) editor.setStroke(outline ? color : INK_COLORS[color] ?? color);
    });
    return (
      <Palette label="Цвет" className="ink-palette-pop">
        <PaintSwitch paint={paint} pick={pick} fill={inkColor && (INK_COLORS[inkColor] ?? inkColor)} stroke={edge}
          fillLabel="Заливка" strokeLabel="Обводка" />
        {slide ? <ColorSwatches editor={editor} slide label={outline ? 'Обводка' : 'Заливка'} none={outline}
          colors={outline ? STROKE_COLORS : INK_COLORS} current={outline ? edge : inkColor} onColor={change} />
        : outline ? <DoubleSwatches editor={editor} light={LIGHT_SWATCHES} strong={STRONG_SWATCHES}
          target="stroke" current={edge} allowNone onPick={hex => change(paintValue(STRONG_SWATCHES, hex))} />
        : <InkSwatches editor={editor} current={inkColor} strong={inkStrong} onPick={change} />}
        <OpacitySlider editor={editor} targets={paint} value={Number(same(items.map(i => String(outline ? arrowOpacity(i) : i.fo ?? 1))) ?? 1)}
          onChange={v => paint.forEach(t => { if (t === 'fill' || t === 'stroke') editor.setOpacity(t, v); })} />
      </Palette>
    );
  }
  if (items.length && items.every(i => i.type === 'frame')) {
    const slides = items.every(it => it.slides?.length);
    const fills: Array<[string, string]> = slides ? [[SLIDE_WHITE, SLIDE_WHITE], ...LIGHT_SWATCHES.slice(1)] : LIGHT_SWATCHES;
    const light = same(items.map(i => i.frameContrast ? undefined : frameFillKey(i)));
    const strong = same(items.map(i => i.frameContrast ? i.color : undefined));
    const paintFrame = (color: string, contrast = false) => editor.board.transact(() => {
      for (const it of colorable) {
        if (!isOrdinaryFrame(it)) {
          if (targets.includes('fill')) editor.setItemFill(it, color, contrast);
          continue;
        }
        editor.updateAppearance(it, {
          ...(targets.includes('fill') && frameFillPatch(it, color, contrast, slide)),
          ...(targets.includes('stroke') && frameStrokePatch(it, color)),
        });
      }
    });
    return (
      <Palette label="Цвет" className="ink-palette-pop">
        {strokable.length > 0 && <PaintSwitch paint={targets} pick={pick} fill={same(colorable.map(frameFillKey))}
          stroke={stroke} fillLabel="Заливка" strokeLabel="Обводка" />}
        {slide ? <ColorSwatches editor={editor} slide none label={target === 'stroke' ? 'Обводка' : 'Заливка'}
          colors={target === 'stroke' || strong ? STROKE_COLORS : FILLS} current={target === 'stroke' ? stroke : strong ?? light}
          onColor={c => paintFrame(c)} />
        : target === 'stroke' ? <DoubleSwatches editor={editor} light={LIGHT_SWATCHES} strong={STRONG_SWATCHES}
          target="stroke" current={strongKey(stroke)} allowNone onPick={hex => paintFrame(paintValue(STRONG_SWATCHES, hex))} />
        : <div className="ink-palette-rows">
          <div className="ink-palette-row">
            <Swatches editor={editor} swatches={[...fills, NONE_SWATCH]} current={light}
              onPick={c => paintFrame(c)} label="Светлый фрейм" noneLabel="Без заливки" showCustom={false} />
          </div>
          <div className="ink-palette-row">
            <Swatches editor={editor} swatches={STRONG_SWATCHES} current={strong ?? (light?.startsWith('#') && !(slides && light === SLIDE_WHITE) ? light : null)}
              onPick={c => paintFrame(c, !c.startsWith('#'))} label="Контрастный фрейм" noneLabel="" />
          </div>
        </div>}
        <OpacitySlider editor={editor} targets={targets} value={opacity}
          onChange={v => targets.forEach(t => { if (t === 'fill' || t === 'stroke') editor.setOpacity(t, v); })} />
      </Palette>
    );
  }
  const seeThrough = (list: Item[]) => Number(same(list.map((i) => String(fillOpacity(i)))) ?? 1);
  return (
    <Palette label="Цвет" onOpen={openingPaint ? () => pick(openingPaint, false) : undefined} className={slide || twoRows || inks.length > 0 || callout ? 'ink-palette-pop' : ''}>
      {colorable.length > 0 && <>
        {/* (Nothing but a fill to colour, a kanban's or a «Титул»'s icon: no switch, the colour picked shows it.) */}
        {(strokable.length > 0 || texted) && <PaintSwitch paint={targets} pick={pick} fill={canFill ? fill : undefined} stroke={strokable.length ? stroke : undefined} fillLabel="Заливка" strokeLabel={callout ? 'Стрелка и обводка' : 'Обводка'} text={texted ? text.color : undefined} />}
        {callout && target === 'stroke' ? <InkSwatches editor={editor} outline strong={FEEDBACK_SWATCHES} onPick={setColor}
          current={stroke === 'none' ? 'none' : resolveInk(callout.color ?? 'ink', darkInk)} />
        : slide ? <ColorSwatches editor={editor} slide colors={Object.fromEntries(swatches)} onColor={setColor}
          current={target === 'fill' ? fill : target === 'stroke' ? stroke : text.key}
          label={target === 'fill' ? 'Заливка' : target === 'stroke' ? 'Обводка' : 'Цвет текста'} />
        : twoRows
          ? <DoubleSwatches editor={editor} light={lightRow} strong={strongRow} target={target} allowNone={allowNone} onPick={setColor}
              current={target === 'fill' ? fill : target === 'stroke' ? strongKey(stroke) : text.key} />
          : <Swatches editor={editor} swatches={lists ? todoSwatches(swatches) : swatches} current={target === 'fill' ? fill : target === 'stroke' ? strongKey(stroke) : text.key} onPick={setColor}
              label={target === 'fill' ? 'Цвет' : target === 'stroke' ? 'Цвет обводки' : 'Цвет текста'} noneLabel={target === 'fill' ? 'Без заливки' : 'Без обводки'} />}
        {target === 'stroke' && smart.length > 0 && <PenWidth editor={editor} lines={smart} />}
        <OpacitySlider editor={editor} targets={targets} value={opacity} onChange={(v) => targets.forEach((t) => t !== 'down' && editor.setOpacity(t, v))} />
      </>}
      {/* Icons and drawings: their colour, any too, and how see-through. */}
      {colorable.length > 0 && icons.length > 0 && <div className="sep" />}
      {icons.length > 0 && <>
        {slide ? <ColorSwatches editor={editor} slide colors={ICON_COLORS} current={iconColor} onColor={c => editor.setIconColor(c)}
          label={icons[0].type === 'formula' ? 'Цвет формулы' : 'Цвет иконки'} />
        : <Swatches editor={editor} swatches={Object.entries(ICON_COLORS).map(([k, v]) => [k, v || 'var(--ink)'])} current={iconColor}
          onPick={(c) => editor.setIconColor(c)} label={icons[0].type === 'formula' ? 'Цвет формулы' : 'Цвет иконки'} noneLabel="" />}
        <OpacitySlider editor={editor} value={seeThrough(icons)} onChange={(v) => editor.setOpacity('icon', v)} />
      </>}
      {(colorable.length > 0 || icons.length > 0) && inks.length > 0 && <div className="sep" />}
      {inks.length > 0 && <>
        {slide ? <ColorSwatches editor={editor} slide label="Цвет рисунка" colors={INK_COLORS} current={inkColor} onColor={c => editor.setInkColor(c)} />
        : <InkSwatches editor={editor} current={inkColor} strong={inkStrong} onPick={c => editor.setInkColor(c)} />}
        {lines.length ? <>
          <div className="sep" />
          <div className="pen-controls">
            <PenWidth editor={editor} lines={lines} />
            <div><span>Непрозрачность</span>{inkOpacity}</div>
          </div>
        </> : inkOpacity}
      </>}
    </Palette>
  );
}

/**
 * The colours of a selected table: fill for its picked cells (every cell when none is picked) or
 * colours for its lines, with the switch at the start (Shift picks both), and their opacity.
 */
function TableColors({ editor, table, cells }: { editor: Editor; table: Item; cells: number[] }) {
  const [paint, pick] = usePaint();
  const slide = hasSlidePalette(editor, [table.id]);
  // Cells picked (others than before): back on their fill.
  const cellKey = cells.join();
  useEffect(() => { if (cellKey) pick('fill', false); }, [cellKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = colsOf(table).length * rowsOf(table).length, mine = cells.length ? cells : Array.from({ length: n }, (_, i) => i);
  const own = (i: number, k: string) => table.cellFmt?.[i]?.[k];
  const fill = same(mine.map((i) => { const v = own(i, 'bg'); return typeof v === 'string' ? v : 'none'; }));
  const stroke = table.sc ?? 'gray', down = table.vc ?? stroke;
  const target = paint.includes('fill') ? 'fill' : paint.includes('stroke') ? 'stroke' : 'down';
  const swatches: Array<[string, string]> = target === 'fill' ? [...LIGHT_SWATCHES, NONE_SWATCH]
    : [...STRONG_SWATCHES, NONE_SWATCH];
  const setColor = (c: string) => {
    editor.beginChange();
    if (paint.includes('fill')) editor.setCellFill(c);
    // Together, the lines take the fill's colour itself.
    const line = paint.includes('fill') && c !== 'none' && FILLS[c] ? FILLS[c] : c;
    if (paint.includes('stroke')) editor.setTableLines({ sc: line });
    if (paint.includes('down')) editor.setTableLines({ vc: line });
    editor.endChange();
  };
  const opacity = target === 'fill' ? Number(same(mine.map((i) => String(own(i, 'bgo') ?? 1))) ?? 1) : target === 'stroke' ? table.so ?? 1 : table.vo ?? table.so ?? 1;
  return (
    <Palette label={cells.length ? 'Цвет ячеек и линий' : 'Цвет таблицы и линий'} className={slide ? 'ink-palette-pop' : ''}>
      <PaintSwitch paint={paint} pick={pick} fill={fill} stroke={stroke} fillLabel="Заливка ячеек" strokeLabel="Линии и край"
        down={down} downLabel="Вертикальные линии" />
      {slide ? <ColorSwatches editor={editor} slide none label={target === 'fill' ? 'Цвет ячеек' : 'Цвет линий'}
        colors={target === 'fill' ? FILLS : STROKE_COLORS} current={target === 'fill' ? fill : target === 'stroke' ? stroke : down} onColor={setColor} />
      : <Swatches editor={editor} swatches={swatches} current={target === 'fill' ? fill : target === 'stroke' ? strongKey(stroke) : strongKey(down)} onPick={setColor}
        label={target === 'fill' ? 'Цвет ячеек' : 'Цвет линий'} noneLabel={target === 'fill' ? 'Без заливки' : 'Без линий'} />}
      <OpacitySlider editor={editor} targets={paint} value={opacity} onChange={(v) => {
        if (paint.includes('fill')) editor.setCellOpacity(v);
        if (paint.includes('stroke')) editor.setTableLines({ so: v });
        if (paint.includes('down')) editor.setTableLines({ vo: v });
      }} />
    </Palette>
  );
}


/** How long the panel over what's picked takes to fade out going to its other side, and back in there
 *  (as long as panels take to go). */
const FLIP = 80;

/** The room the menu's button takes at the right end. */
const MENU_BUTTON = 44;

/** How wide the panel may be: the screen less its margins and the tool rail. */
function selectionRoom(): number {
  const rail = document.querySelector('.tools')?.getBoundingClientRect();
  return innerWidth - EDGE * 2 - (rail ? rail.width + EDGE : 0);
}

/** «Перестроение панели»: how long the panel takes going from where it was and coming in by what's picked
 *  next, in ms (to be tuned). */
const SWAP_OUT = 80, SWAP_IN = 120;
/** The panel over what's picked going over to something else: a copy of it where it is fading out, it
 *  fading in (before it's put by the new one). */
function swapFade(el: HTMLElement): void {
  const ghost = el.cloneNode(true) as HTMLElement;
  // (As one gone: not faded again by ui/leaving.ts once taken away, its own coming in not played.)
  ghost.classList.add('gone');
  ghost.style.setProperty('animation', 'none', 'important');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  el.parentNode?.insertBefore(ghost, el);
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SWAP_OUT, easing: 'ease-out', fill: 'forwards' }).finished.then(() => ghost.remove(), () => ghost.remove());
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SWAP_IN, easing: 'ease-out' });
}

export function SelectionPanel({ editor, items, cells, linkCount, docked, over, after, session, onText }: { editor: Editor; items: Item[]; cells: number[]; linkCount: number; docked: boolean;
  /** The second one, over what's picked as the text panel is over what's typed in ("Панель над элементом", src/labs). */
  over?: boolean;
  /** (That one) coming in where the text panel is going: once it's gone. */
  after?: boolean;
  session: PanelDragSession;
  /** "Кнопка T" (src/labs): turns the panel into the text panel. */
  onText?: () => void }) {
  // Hooks come before the early return; buttons can be rearranged by holding them.
  const sort = useSortable('planx-order-selection', ORDER, 'x');
  const links = editor.selectedLinks();
  const panelDrag = useTransientPanelDrag(sort.ref, panelDragIdentity(over ? 'over' : docked ? 'docked' : 'bottom', items.map((i) => i.id), cells, links.map((l) => l.id)), () => !!over && !customizeOn(), session);
  const [savedCenter] = usePanelNumber('planx-selection-center');
  const [savedBottom] = usePanelNumber('planx-selection-bottom');
  const dragging = useRef<{ center: number; bottom: number } | null>(null);
  // The bottom toolbar moves by either end. Its buttons remain available for sorting.
  const moveEnd = {
    cursor: 'move',
    start: () => {
      const el = sort.ref.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect(), cx = rect.left + rect.width / 2;
      return {
        move(dx: number, dy: number) {
          dragging.current = { center: cx + dx, bottom: innerHeight - rect.bottom - dy };
          redraw();
        },
        done() {
          if (!dragging.current) return;
          dragging.current = null;
          const r = el.getBoundingClientRect();
          rememberSelectionPosition(r.left + r.width / 2, docked ? null : innerHeight - r.bottom);
          redraw();
        },
      };
    },
  };
  const grip = useGrip(sort.ref, over ? {} : { left: moveEnd, right: moveEnd });
  const labs = useLabs();
  // Centred at the bottom, clear of the tool rail (on whichever side); where another panel stands
  // there (wherever it's been moved), it goes up above it instead.
  const [place, setPlace] = useState<{ left: number; bottom: number | null }>({ left: 0, bottom: null });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // (Its margins button lit as they come out or go, «Поля документа».)
  useEffect(() => subscribeMargins(redraw), []);
  // Over what's picked but with no room there, it stands under it, and what opens from it opens down.
  const [down, setDown] = useState(false);
  // Whether it came in waiting for the text panel to go (as it showed up).
  const wait = useRef(false), had = useRef(false);
  // Over what's picked, it stays where it is while rows or columns are being added or taken away (the
  // table growing under it), till the pointer leaves it or the board's scrolled.
  const hold = useRef(false), flipping = useRef(false), want = useRef(false), placed = useRef(''), lastPick = useRef('');
  // What opens from it (palette, alignment, reactions) turns to its other side when there's no room
  // for it where it opens (lying over the panel, past the window's edge).
  // (Once it's there: with nothing picked it isn't.)
  const body = sort.ref.current;
  useEffect(() => { const el = sort.ref.current; return el ? fitPopovers(el, '.op-pop') : undefined; }, [body]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => subscribeCrop(redraw), []);
  const hasTextButton = !!onText;
  useEffect(() => { if (hasTextButton) preloadTextIcons(); }, [hasTextButton]);
  if (over && items.length && !had.current) wait.current = !!after;
  had.current = items.length > 0;
  // It finds its place again when the window changes size, a panel opens or closes beside the rail,
  // another panel is moved, or one has slid to a new place.
  useEffect(() => {
    const slid = (e: TransitionEvent) => { if ((e.target as Element).matches?.('.bar:not(.panel), .tools')) redraw(); };
    window.addEventListener('resize', redraw);
    window.addEventListener('planx:side-panels', redraw);
    window.addEventListener('transitionend', slid);
    const free = () => { if (hold.current) { hold.current = false; redraw(); } };
    window.addEventListener('wheel', free, { passive: true });
    return () => {
      window.removeEventListener('wheel', free);
      window.removeEventListener('resize', redraw);
      window.removeEventListener('planx:side-panels', redraw);
      window.removeEventListener('transitionend', slid);
    };
  }, []);
  useLayoutEffect(() => {
    const el = sort.ref.current;
    if (!el) return;
    if (over) {
      if (hold.current) return;
      const pick = items.map(i => i.id).join();
      const view = panelViewKey(editor, pick);
      // Changing the number of rays or corners fits a new box around the shape.
      if (view === placed.current && items.some(i => isShape(i) && editor.paramsPreview.has(i.id))) return;
      const all = editor.shown(), boxes = items.map(item => {
        const i = editor.viewItem(item.id) ?? item;
        return i.inst ? instanceBounds(i, all) : boxOf(i);
      });
      if (!boxes.length) return;
      const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
      // (A table's cells picked: by what the panels of its cells go by, see ui/cellAnchor.ts.)
      const box = items.length === 1 && items[0].type === 'table' && cells.length ? cellAnchor(editor, items[0], cells)
        : { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
      // «Перестроение панели» (src/labs): something else picked, the same panel goes by it: a copy of it
      // where it was fading out quickly, it fading in by the new one as quickly.
      if (lastPick.current && lastPick.current !== pick && labOn('panelGlide') && placed.current) swapFade(el);
      lastPick.current = pick;
      // Going over to the other side (dragged up past the top, say): it fades out where it is, then
      // comes back in on that side, as quick as panels go.
      const under = placeOver(editor, el, box, undefined, flipping.current ? down : undefined);
      want.current = under;
      // Placed for the first time (just picked, just made): on its side at once, not gliding over to it from
      // the other (a sheet taller than the screen: at the screen's bottom from the start).
      const first = !placed.current;
      placed.current = view;
      if (first) {
        if (under !== down) setDown(under);
        return;
      }
      if (under !== down && !flipping.current) {
        flipping.current = true;
        placeOver(editor, el, box, undefined, down);
        el.style.transition = `opacity ${FLIP}ms ease`;
        el.style.opacity = '0';
        setTimeout(() => {
          flipping.current = false;
          el.style.opacity = '';
          setDown(want.current);
          setTimeout(() => { if (!flipping.current) el.style.transition = ''; }, FLIP + 20);
        }, FLIP);
        return;
      }
      if (!flipping.current && under !== down) setDown(under);
      return;
    }
    // Its width, from what's in it.
    const kids = [...el.children] as HTMLElement[];
    const outer = (k: HTMLElement) => { const cs = getComputedStyle(k); return k.offsetWidth + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight); };
    const cs = getComputedStyle(el), gap = parseFloat(cs.columnGap) || 0, pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const w = kids.reduce((t, k) => t + outer(k), 0) + gap * (kids.length - 1) + pad, h = el.offsetHeight;
    // Across: centred, but clear of the tool rail and what opens beside it.
    let lo = EDGE, hi = innerWidth - EDGE - w;
    for (const r of shownRects('.tools, .tools-more, .draw-panel')) {
      if (r.left < innerWidth / 2) lo = Math.max(lo, r.right + EDGE); else hi = Math.min(hi, r.left - EDGE - w);
    }
    const centred = (innerWidth - w) / 2, base = docked ? 0 : EDGE;
    const others = shownRects('.topbar, .bar.zoom');
    const center = dragging.current?.center ?? savedCenter;
    const desired = center === null ? centred : center - w / 2;
    let left = Math.max(lo, Math.min(hi, desired));
    const maxBottom = Math.max(base, innerHeight - h - EDGE);
    const preferredBottom = docked ? 0 : dragging.current?.bottom ?? savedBottom ?? base;
    let bottom = Math.max(base, Math.min(maxBottom, preferredBottom));
    // Keep the preferred row when possible, especially when attached to the bottom edge.
    if (center !== null) {
      const candidates = [left, ...others.flatMap(r => [r.left - EDGE - w, r.right + EDGE])];
      const free = candidates.filter(x => x >= lo && x <= hi &&
        !others.some(r => crowds({ left: x, top: innerHeight - bottom - h, width: w, height: h }, r)));
      left = free.sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired))[0] ?? left;
    }
    const rows = [bottom, ...others.flatMap(r => [innerHeight - r.top + EDGE, innerHeight - r.bottom - EDGE - h])];
    const clear = rows.filter(y => y >= base && y <= maxBottom &&
      !others.some(r => crowds({ left, top: innerHeight - y - h, width: w, height: h }, r)));
    bottom = clear.sort((a, b) => Math.abs(a - bottom) - Math.abs(b - bottom))[0] ?? bottom;
    // How far off the middle it stands (moved by a shift, so it slides there and back).
    const next = { left: Math.round(left - centred), bottom: bottom === base ? null : Math.round(bottom) };
    if (next.left !== place.left || next.bottom !== place.bottom) setPlace(next);
  });
  // A changed/remounted panel keeps the screen anchor of this selection session.
  useLayoutEffect(() => { if (over) panelDrag.restoreSession(); });
  if (!items.length && (over || !linkCount)) return null;
  const pinsOnly = items.length === 1 && items[0].comp && !items[0].stowed;
  const constraints = constraintButton(editor);
  if (pinsOnly && !constraints) return null;
  const tables = items.filter((i) => i.type === 'table');
  const copy = items.length === 1 && !linkCount ? copyableLines(items[0], cells) : null;
  const copyLabel = copy?.axis === 'col'
    ? (copy.lines.length === 1 ? 'Дублировать столбец' : 'Дублировать столбцы')
    : (copy?.lines.length === 1 ? 'Дублировать строку' : 'Дублировать строки');
  const duplicateTitle = copy ? `${copyLabel} (${device.apple ? '⌘D' : 'Ctrl+D'})` : 'Дублировать (Ctrl+D)';
  // (Shapes, not blocks of code: «Без текста».)
  // A single picker can replace any number of compatible parts, including hidden card emoji.
  const swappable = (() => {
    const seen = new Set<string>(), found: Item[] = [];
    let children: Map<string, Item[]> | undefined;
    const walk = (it: Item | undefined) => {
      if (!it || seen.has(it.id) || isLocked(it) || (it.host && isLocked(editor.board.get(it.host)))) return;
      seen.add(it.id);
      if (swapKind(it) && !editor.isFeedbackEmoji(it)) found.push(it);
      it.members?.forEach(id => walk(editor.board.get(id)));
      if (!it.inst) return;
      if (!children) {
        children = new Map();
        for (const child of editor.board.list()) {
          if (!child.host) continue;
          if (!children.has(child.host)) children.set(child.host, []);
          children.get(child.host)!.push(child);
        }
      }
      children.get(it.id)?.forEach(walk);
    };
    items.forEach(walk);
    const kind = swapKind(found[0]);
    return kind && found.every(it => swapKind(it) === kind) ? found.map(it => it.id) : null;
  })();
  const instance = items.length === 1 && !linkCount && items[0].inst && !items[0].inst.startsWith('@') ? items[0] : undefined;
  const source = instance?.inst ? editor.board.get(instance.inst) : undefined;
  const frame = items.length === 1 && isOrdinaryFrame(items[0]) ? items[0] : null;
  // Older boards may still contain a folded deck. Let the user expand it first.
  const deck = labs.presentation && frame?.slides?.length && !frame.fold && !frame.host ? frame : null;
  const stripOpen = deck && slideStripOpen(editor.board, deck.id);
  const stripLabel = stripOpen ? 'Скрыть панель слайдов' : 'Показать панель слайдов';
  // (Nor a «Титул», src/labs/header.ts.)
  const shapes = items.filter((i) => (i.type === 'rect' || i.type === 'ellipse' || i.type === 'polygon') && !i.code && !i.hd && !i.webObject && !i.opinion && !i.todo), noText = shapes.length > 0 && shapes.every((s) => s.nt);
  // «Группы» (src/labs): one group picked, all of it (how many in it, and undoing it); or several picked
  // that aren't one, to be made one.
  const oneGroup = labs.groups ? pickedGroup(editor.board.list(), editor.selection) : null;
  // (Not a folded frame: drawn as a bar of its own, it has no colour to set.)
  const paintItems = items.map(item => editor.cardParts(item)?.shape ?? item);
  const colored = paintItems.some((i) => (fillable(i) && !i.code && !i.fold) || i.type === 'formula' || i.type === 'icon' || i.type === 'ink');
  const tidyButton = labs.tidy && hasTidyButton(editor, items, labs.align)
    ? <TidyButton editor={editor} mind={items.length === 1 ? items[0].id : undefined} /> : undefined;
  const modifiedClick = device.apple ? 'Command+Клик' : 'Ctrl+Клик';
  const btn = (icon: PanelIconName, title: string, fn: React.MouseEventHandler<HTMLButtonElement>, hint = title) => (
    <button className="ib" title={hint} aria-label={title} onClick={fn}><PanelIcon name={icon} /></button>
  );
  return (
    <div ref={sort.ref as React.RefObject<HTMLDivElement>} className={`bar panel sortable ${over ? `panel-over ${down ? 'opens-down' : ''} ${wait.current ? 'after-gone' : ''}` : docked ? 'docked' : ''} ${!over && place.bottom !== null ? 'raised' : ''} ${sort.sorting ? 'sorting' : ''} ${editor.quietPanel && editor.quietPanel === [...editor.selection].sort().join() ? 'quiet' : ''}`}
      style={over ? undefined : { transform: `translateX(calc(-50% + ${place.left}px))`, ...(place.bottom !== null && { bottom: place.bottom }) }}
      role="toolbar" aria-label="Выделенное" {...sort.container} data-transient-panel
      onPointerDownCapture={panelDrag.onPointerDownCapture}
      onPointerDown={(e) => { if (!panelDrag.ownsPointer(e.pointerId) && !grip.onPointerDown(e)) sort.container.onPointerDown(e); }}
      onPointerMove={(e) => { if (!sort.sorting) grip.onPointerMove(e); }}
      onClickCapture={(e) => { panelDrag.onClickCapture(e); if (!e.defaultPrevented) sort.container.onClickCapture(e); }}
      // (Half seen, picked by the «…» by its title: the pointer once on it, all of it, till something else is picked.)
      onPointerEnter={() => { if (editor.quietPanel) { editor.quietPanel = null; redraw(); } }}
      // (Over what's picked it comes in a moment after: once it starts to, it's been seen, and fades out
      // when it goes; gone before that, it goes unseen, see ui/leaving.ts.)
      onAnimationStart={(e) => { if (e.target === e.currentTarget) e.currentTarget.dataset.seen = ''; }}
      onPointerLeave={(e) => {
        grip.onPointerLeave();
        if (!hold.current) return;
        // Over the table again, gliding there.
        const el = e.currentTarget;
        hold.current = false;
        el.style.transition = 'left .2s ease, top .2s ease';
        setTimeout(() => { el.style.transition = ''; }, 220);
        redraw();
      }}>
      {sort.renderFit(pinsOnly ? { constraints } : {
        constraints,
        // A block of code's language ("Код", src/labs).
        hdIcon: swappable ? (
          <button className="ib" title="Заменить" aria-label="Заменить" onClick={e => openSwap(swappable.length === 1
            ? swappable[0]
            : { ids: swappable, anchor: e.currentTarget.getBoundingClientRect() })}><PanelIcon name="flag" /></button>
        ) : undefined,
        sepHd: swappable ? <div className="sep" /> : undefined,
        lang: labs.codeBlock && items.length === 1 && items[0].code ? <CodeLang key={items[0].id} editor={editor} item={items[0]} /> : undefined,
        sepLang: labs.codeBlock && items.length === 1 && items[0].code ? <div className="sep" /> : undefined,
        // A document saved as a file ("Документ", src/labs).
        docSave: labs.docPage && items.length === 1 && items[0].type === 'page' ? <DocSave key={items[0].id} editor={editor} item={items[0]} /> : undefined,
        // Its margins out to be dragged («Поля документа», src/labs/docMargins.ts), or away.
        margins: labs.docPage && labs.docMargins && items.length === 1 && items[0].type === 'page' ? (
          <button className={`ib ${marginsOn(items[0].id) ? 'on' : ''}`} title="Поля" aria-label="Поля" aria-pressed={marginsOn(items[0].id)}
            onClick={() => toggleMargins(editor, items[0].id)}><PanelIcon name="margins" /></button>
        ) : undefined,
        sepDoc: labs.docPage && items.length === 1 && items[0].type === 'page' ? <div className="sep" /> : undefined,
        // All the colours are under the palette: a table's own when it's selected alone.
        // (Picking something else closes the palette: the key changes with the selection.)
        colors: tables.length === 1 && items.length === 1 ? <TableColors key={tables[0].id} editor={editor} table={tables[0]} cells={cells} />
          : colored ? <ItemColors key={items.map((i) => i.id).join()} editor={editor} items={paintItems} selection={items} />
          // Links alone: their colour, opacity, dashes and arrowheads, all of them at once.
          : links.length > 0 ? <Palette key={links.map((l) => l.id).join()} label="Цвет и стрелки линий"><LinkParams editor={editor} ids={links.map((l) => l.id)} /></Palette> : undefined,
        // "Кроп картинки" (src/labs).
        crop: labs.imageCrop && items.length === 1 && canCrop(items[0]) ? (
          <button className={`ib ${croppingId() === items[0].id ? 'on' : ''}`} title="Кроп" aria-label="Кроп" aria-pressed={croppingId() === items[0].id}
            onClick={() => toggleCrop(editor)}><PanelIcon name="crop" /></button>
        ) : undefined,
        // How the selected links run: straight, in right angles, smooth; each way any of them runs lit,
        // a press sending all of them that way.
        // (With things picked too: one button, its kinds opening from it, the panel kept short.)
        lines: links.length > 0 ? (() => {
          const kinds = ([[undefined, 'line-curve', 'Плавная линия'], ['arc', 'line-arc', 'Дуга'], ['elbow', 'line-elbow', 'Линия с прямыми углами'], ['straight', 'line-straight', 'Прямая линия']] as const).map(([style, icon, title]) => (
            <button key={icon} className={`ib ${links.some((l) => l.style === style) ? 'on' : ''}`} title={title} aria-label={title}
              aria-pressed={links.some((l) => l.style === style)} onClick={() => editor.setLinkStyle(style)}><PanelIcon name={icon} /></button>
          ));
          const row = <div className="sw-group">{kinds}</div>;
          if (!items.length) return row;
          const ids = links.map(l => l.id);
          return <Palette key={ids.join()} label="Вид линий" icon="line-curve"
            more={{ label: 'Параметры линий', content: <LinkParams editor={editor} ids={ids} /> }}>{row}</Palette>;
        })() : undefined,
        editComponent: instance && source?.comp && !source.obj ? btn('component', componentActionFor(source, instance.id, editor.board.list()).label,
          () => editor.goToComponent(instance.id)) : undefined,
        // An instance can be cut loose from its component.
        detach: items.some((i) => i.inst) ? btn('component-off', 'Отвязать от компонента (Ctrl+Alt+B)', () => editor.detachInstances())
          // («Титул в объектах», src/labs: its parts, each its own.)
          : items.some((i) => i.hd && !i.tie) ? btn('component-off', 'Отвязать от объекта (Ctrl+Alt+B)', () => editor.detachHeaders()) : undefined,
        // A layer up or down past what it lies over (as Ctrl+↑, Ctrl+↓), not to the very top or bottom.
        front: items.length > 0 ? btn('to-front', 'На слой выше',
          e => e.metaKey || e.ctrlKey ? editor.bringToFront() : editor.shiftZ(1), `На слой выше (${modifiedClick} — на передний план)`) : undefined,
        back: items.length > 0 ? btn('to-back', 'На слой ниже',
          e => e.metaKey || e.ctrlKey ? editor.sendToBack() : editor.shiftZ(-1), `На слой ниже (${modifiedClick} — на задний план)`) : undefined,
        duplicate: editor.tool !== 'smart' && items.length > 0 ? btn('duplicate', duplicateTitle, () => editor.duplicate()) : undefined,
        fold: deck ? (
          <button className={stripOpen ? 'ib on' : 'ib'} title={stripLabel} aria-label={stripLabel} aria-expanded={!!stripOpen}
            onClick={() => toggleSlideStrip(editor, deck.id)}><PanelIcon name="columns-sidebar-pending-left" /></button>
        ) : frame ? btn(frame.fold ? 'arrow-right' : 'arrow-left', frame.fold ? 'Развернуть фрейм' : 'Свернуть фрейм',
          () => editor.setFolded(frame.id, !frame.fold)) : undefined,
        grouped: !labs.groups ? undefined : oneGroup ? (
          <button className="ib group-count" title="Разгруппировать (Ctrl+Shift+G)" aria-label="Разгруппировать (Ctrl+Shift+G)" onClick={() => editor.ungroup()}>
            <span>{objects(oneGroup.count)}</span>
            <PanelIcon name="ungroup" />
          </button>
        ) : items.filter((i) => !i.host).length > 1 ? btn('group', 'Сгруппировать (Ctrl+G)', () => editor.group()) : undefined,
        // (Shapes with no typing in them, «Без текста»: no text to set.)
        text: onText ? <button className="ib" title="Текст и шрифт" aria-label="Текст и шрифт" disabled={items.length === 1 && noText} onClick={onText}><PanelIcon name="text" /></button> : undefined,
        // Shapes with no typing in them: what's written stays, a double click doesn't open them for typing.
        notext: shapes.length && shapes.length === items.length ? (
          <button className={`ib ${noText ? 'on' : ''}`} title={noText ? 'Разрешить текст' : 'Без текста'} aria-label="Без текста" aria-pressed={noText}
            onClick={() => editor.board.transact(() => shapes.forEach((s) => editor.board.update(s.id, { nt: noText ? undefined : true })))}><PanelIcon name="text-off" /></button>
        ) : undefined,
        // (Several picked: «Авторасположение» in the alignment's menu, below, while that's on.)
        tidy: tidyButton,
        align: labs.align && items.length > 1 ? <AlignButton editor={editor} tidy={labs.tidy} /> : undefined,
        lock: labs.lock && items.length > 0 && (labs.lockIcon || !items.every(isLocked)) ? <LockButton editor={editor} items={items} /> : undefined,
        react: labs.reactions && items.length > 0 ? <ReactButton editor={editor} items={items} /> : undefined,
      }, selectionRoom() - (labs.contextMenu ? MENU_BUTTON : 0), over && down ? 'below' : 'above')}
      {/* The right click's menu, always at the right end ("Меню по правому клику", src/labs). */}
      {!pinsOnly && labs.contextMenu && <ItemMenuButton className="ib" />}
    </div>
  );
}
