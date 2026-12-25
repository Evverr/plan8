/** Text formatting panel over the selected text or sticker, built from the controls of the
 *  Figma mockup (Mol / Bar). */
import { constraintButton } from './Constraints';
import { useEscape } from './useEscape';
import { swatchStyle, textSwatch } from './ColorChoices';
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Drop, FontSizeDrop } from './FormatDrop';
import { FontSizeControl } from '../labs/FontSizeControl';
import { PanelHeading } from './PanelHeading';
import { interfaceText } from '../i18n/english';
import { useLanguage } from '../labs/access';

import type { Editor } from '../editor/editor';
import { alignOf, roundTenth, itemWeight, kanbanOf, KB, DEFAULTS, MARK_COLORS, STRONG_SWATCHES, type Item, type ListKind, type TextAlign } from '../model/types';
import { FRAME_TITLE_GAP, FRAME_TITLE_H, frameTitleScale } from '../model/frame';
import { contrastInk, standaloneText, textContrastOn, textPalette } from '../labs/textContrast';
import { useDarkTheme } from '../labs/theme';
import { DOT_GAP, DOT_R, readTheme } from '../canvas/renderer';
import { boxOf, instanceBounds, type Rect } from '../canvas/geometry';
import { DEFAULT_FONT, FONTS } from '../canvas/text';
import { ColorRow } from '../labs/ContextMenu';
import { hasSlidePalette } from '../labs/slidePalette';
import { autoInk } from '../model/color';
import { canAlignVertically, type TextPanelItem } from '../labs/multi';
import { PanelIcon as Icon, type PanelIconName as IconName } from './PanelIcon';
import { useSortable } from './sortable';
import { crowds, EDGE, fitPopovers } from '../layout';
import { useLabs } from '../labs/labs';
import { ItemMenuButton } from '../labs/ContextMenu';
import { linkPartPatch, linkPatch } from '../labs/textLink';
import { baseToggle, inlinePart, styleInline, textSelection } from '../labs/inlineText';
import { openUrl } from '../labs/itemLink';
import { headingAt, paraAt, remapLinks, runColor, runFamily, runSize, runsHave, setHeading, setPara, setRun } from '../model/textLinks';
import { richActive, richAlign, richCode, richDivider, richHeading, richKind, richList, richPickedPart, richQuote, richSize, richState, richStyle, richTable } from '../labs/RichEditor';
import { customizeOn } from '../labs/customize';
import { useTransientPanelDrag, type PanelDragSession } from './transientPanelDrag';

function Btn({ icon, label, on, off, swatch, menu, onClick }: {
  icon: IconName; label: string; on?: boolean; off?: boolean; swatch?: string; menu?: boolean; onClick?: () => void;
}) {
  return (
    <button className={`fb ${on ? 'on' : ''} ${swatch ? 'sw-btn' : ''}`} title={label} aria-label={label} aria-pressed={on} disabled={off} onClick={onClick}>
      <Icon name={icon} />
      {swatch && <i className="swatch font-swatch" data-empty={icon === 'marker' && swatch === 'transparent' || undefined} style={swatchStyle(swatch)} />}
      {menu && <Icon name="drop" className="caret" />}
    </button>
  );
}

function Pick({ value, label, onClick, fitLabel }: { value: string; label: string; onClick?: () => void; fitLabel?: boolean }) {
  return (
    <button className="fpick" title={label} aria-label={`${interfaceText(label)}: ${interfaceText(value)}`} onClick={onClick}>
      {fitLabel ? <span className="fpick-label">{value}</span> : value}<Icon name="drop" className="caret" />
    </button>
  );
}

/** Part of the text being typed: where it starts and ends in it, and all of it as typed so far. */
interface Part { s: number; e: number; text: string }

/** What's picked in the text being typed in, if anything. */
function pickedPart(editor: Editor, item: Item): Part | null {
  if (editor.editingId !== item.id) return null;
  if (item.type === 'page' && richActive()) return richPickedPart(item.id);
  if (item.type === 'text') {
    const part = textSelection();
    return part && part.s !== part.e ? part : null;
  }
  const el = document.querySelector<HTMLTextAreaElement>('textarea.text-edit');
  if (!el) return null;
  // (A task's description, nothing picked in it: all of it, a task having no link of its own.)
  if (el.selectionStart === el.selectionEnd) return item.type === 'task' && el.value ? { s: 0, e: el.value.length, text: el.value } : null;
  return { s: el.selectionStart, e: el.selectionEnd, text: el.value };
}


/** The link's menu: its address to type (Enter sets it), and to open it or take it off; for a part of
 *  the text, that part's. */
function LinkMenu({ item, part, onOpen, onSet, onClose }: {
  item: Item; part: Part | null; onOpen: (url: string) => void; onSet: (typed: string) => void; onClose: () => void;
}) {
  const links = part && remapLinks((item.type === 'task' ? item.desc : item.text) ?? '', part.text, item.links);
  const own = part ? links?.find((l) => l.s <= part.s && l.e >= part.e)?.url : item.url;
  const [typed, setTyped] = useState(own ?? '');
  return (
    <div className="tf-link">
      <PanelHeading title="Ссылка" onClose={onClose} />
      <input autoFocus type="url" placeholder="Вставьте ссылку" aria-label="Адрес ссылки" value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') onSet(typed); }} />
      <div className="tf-link-row">
        {own && <button className="tf-item" onClick={() => onOpen(own)}>Открыть</button>}
        {own && <button className="tf-item" onClick={() => onSet('')}>Убрать</button>}
        <button className="btn primary" onClick={() => onSet(typed)}>Готово</button>
      </div>
    </div>
  );
}

/** Text styles set size and weight together; "Обычный" is the type's own size and weight. */
const HEADINGS: Array<[string, number]> = [['Заголовок 1', 40], ['Заголовок 2', 30], ['Заголовок 3', 22]];
const ALIGN_ICONS: Record<TextAlign, IconName> = { left: 'align-left', center: 'align-center', right: 'align-right' };
const ALIGN_LABELS: Record<TextAlign, string> = { left: 'По левому краю', center: 'По центру', right: 'По правому краю' };
/** In a sticker or a shape, the text at its top, in its middle (unset) or at its bottom. */
const VALIGNS: Array<[Item['va'], IconName, string]> = [['top', 'align-items-top', 'Прижать кверху'], [undefined, 'align-items-middle', 'Посередине'], ['bottom', 'align-items-bottom', 'Прижать книзу']];
const LISTS: Array<[ListKind, IconName, string]> = [['bullet', 'bulleted-list', 'Маркированный список'], ['number', 'numbered-list', 'Нумерованный список']];
/** In a document typed in («Markdown в документе»): six levels of heading (their sizes in the menu as
 *  HEADING_SIZE has them, the first three as the rest's), a checklist besides the lists. */
const DOC_HEADINGS: Array<[string, number]> = [...HEADINGS, ['Заголовок 4', 20], ['Заголовок 5', 18], ['Заголовок 6', 16]];
const DOC_LISTS = [...LISTS, ['todo', 'circle-check', 'Чек-лист']] as Array<[ListKind, IconName, string]>;

const hex = (c: string | undefined, table: Record<string, string>) => (c ? (c.startsWith('#') ? c : table[c]) : undefined);

const ORDER = ['font', 'gap', 'style', 'gap2', 'size', 'gap3', 'bold', 'italic', 'underline', 'strike', 'code', 'sep', 'color', 'mark', 'sep2', 'align', 'sep3', 'list', 'link', 'constraints'];

type Menu = 'font' | 'style' | 'size' | 'color' | 'mark' | 'align' | 'list' | 'link';

/** Gap between the selected item's top dot and the text panel, and the panel's margin to the screen edge. */
const GAP = 20;

/** The room the menu's button takes at the right end. */
const MENU_BUTTON = 44;

/** How wide the text panel may be: the screen less its margins, and the tool rail beside it. */
function textRoom(): number {
  const rail = document.querySelector('.tools')?.getBoundingClientRect();
  return innerWidth - EDGE - (rail ? rail.right + EDGE : EDGE);
}

/** Geometry edits may resize the target. A different selection, camera or viewport still needs placement. */
export const panelViewKey = (editor: Editor, key: string) =>
  `${key}|${editor.cam.x},${editor.cam.y},${editor.cam.z}|${innerWidth},${innerHeight}`;

/** Puts a panel over this box on the board, if it fits under the top bar (when level with it), otherwise
 *  under it, clear of the tool rail (or, with `under` given, there whatever); gives back whether it
 *  should be under. */
export function placeOver(editor: Editor, box: HTMLElement, b: Rect, dots = DOT_GAP, under?: boolean): boolean {
  const w = box.offsetWidth, h = box.offsetHeight;
  const top = editor.toScreen({ x: b.x + b.w / 2, y: b.y });
  const bottom = editor.toScreen({ x: 0, y: b.y + b.h }).y;
  const reach = dots + DOT_R + GAP;
  let above = top.y - reach - h;
  // Keep the stage controls reachable after creating or selecting the first card.
  const picked = editor.selection.size === 1 ? editor.board.get([...editor.selection][0]) : undefined;
  if (picked?.type === 'task' && editor.gesture?.type === 'resize' &&
      editor.board.list().some(i => i.tl && i.members?.includes(picked.id))) {
    const z = editor.cam.z;
    above = Math.min(above, top.y - (FRAME_TITLE_H + FRAME_TITLE_GAP) * frameTitleScale(z) * z - EDGE - h);
  }
  const kanban = picked?.type === 'task' ? kanbanOf(editor.board.list(), picked.id) : undefined;
  if (kanban) {
    const header = editor.toScreen(kanban).y, end = header + KB.HEAD * editor.cam.z;
    if (above < end && above + h > header) above = header - h - EDGE;
  }
  const rail = document.querySelector('.tools')?.getBoundingClientRect();
  const leftAt = (y: number) => {
    const alongside = rail && rail.top < y + h && rail.bottom > y;
    const minX = alongside && rail.left < innerWidth / 2 ? rail.right + EDGE : EDGE;
    const maxX = (alongside && rail.left >= innerWidth / 2 ? rail.left : innerWidth) - w - EDGE;
    return Math.max(minX, Math.min(top.x - w / 2, maxX));
  };
  // The logo bar can be docked at the bottom. Only its actual footprint blocks the panel.
  const bar = document.querySelector('.topbar')?.getBoundingClientRect();
  const candidate = { left: leftAt(above), top: above, width: w, height: h };
  const fits = above >= EDGE && !(bar?.width && bar.height && crowds(candidate, bar));
  const over = under === undefined ? fits : !under;
  const y = over ? above : bottom + reach;
  box.style.left = `${over ? candidate.left : leftAt(y)}px`;
  // Under something taller than the screen: at the screen's bottom.
  box.style.top = `${Math.min(y, innerHeight - h - EDGE)}px`;
  return !fits;
}

export function TextPanel({ editor, item, leaving, after, dock, session, onBack }: { editor: Editor; item: TextPanelItem; leaving?: boolean;
  /** Coming in where the panel over what's picked is going ("Панель над элементом", src/labs): once it's gone. */
  after?: boolean;
  /** Standing where the selection panel at the bottom stood ("Кнопка T", src/labs): its middle and bottom. */
  dock?: { cx: number; bottom: number };
  session: PanelDragSession;
  /** Opened from another panel ("Кнопка T"): an arrow at the start goes back to it. */
  onBack?: () => void }) {
  const [wait] = useState(!!after);
  const sort = useSortable('planx-order-text', ORDER, 'x');
  const locale = useLanguage();
  const labs = useLabs();
  const slide = hasSlidePalette(editor, editor.editingId ? [editor.editingId] : editor.selection);
  const dark = useDarkTheme() && !slide;
  const el = sort.ref;
  const panelKey = `${item.id}|${session.key}`;
  const panelDrag = useTransientPanelDrag(el, panelKey, () => !customizeOn(), session);
  const stepHold = useRef<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  useEscape(!!menu, () => setMenu(null));
  useLayoutEffect(() => {
    const box = el.current!;
    // Keep the existing screen position through text reflow, without recording a panel drag.
    if (!leaving && stepHold.current === panelViewKey(editor, panelKey)) return;
    if (stepHold.current) box.style.removeProperty('--step-label-width');
    stepHold.current = null;
    if (dock) {
      box.style.left = `${Math.max(EDGE, Math.min(dock.cx - box.offsetWidth / 2, innerWidth - box.offsetWidth - EDGE))}px`;
      box.style.top = `${dock.bottom - box.offsetHeight}px`;
      return;
    }
    // Format the inner text while keeping both panels anchored to the whole card.
    const host = item.host ? editor.board.get(item.host) : undefined;
    const anchor = host && editor.cardParts(host)?.text.id === item.id
      ? instanceBounds(host, editor.board.list()) : boxOf(item);
    placeOver(editor, box, anchor);
  });
  // Typing and the T button change the panel's contents, not its temporary screen place.
  useLayoutEffect(() => panelDrag.restoreSession());
  // Its menus turn to its other side when there's no room for them under it (see fitPopover).
  useEffect(() => (el.current ? fitPopovers(el.current, '.tf-menu, .constraint-pop') : undefined), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Its bottom stays that far over the item whatever size it turns (the panels' size, fonts coming in).
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const ro = new ResizeObserver(() => redraw());
    ro.observe(el.current!);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A menu closes on a click anywhere else, and when another item gets selected.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (el.current?.contains(e.target as Node)) return;
      if (stepHold.current) el.current?.style.removeProperty('--step-label-width');
      stepHold.current = null;
      setMenu(null);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, []);
  useEffect(() => setMenu(null), [item.id]);

  const toggle = (m: Menu) => setMenu(menu === m ? null : m);
  // The part of the text picked as the link's menu opened, while typing in it.
  const [part, setPart] = useState<Part | null>(null);
  /** Applies a change and closes the menu it came from. */
  const set = (patch: Partial<Item>, keepOpen = false) => { editor.setTextStyle(patch); if (!keepOpen) setMenu(null); };

  // (A task's for its description, as the card has it by default: Inter 14, on the left; see descLook.)
  const task = item.type === 'task', baseFont = DEFAULT_FONT;
  const fs = task && !item.mixedText ? item.dfs ?? 14 : item.fs ?? DEFAULTS[item.type].fs ?? 16;
  const bold = itemWeight(item) >= 600;
  const heading = HEADINGS.find(([, size]) => size === fs && bold);
  const align = task ? item.ta ?? 'left' : alignOf(item);
  const mixed = item.mixedText;
  // «Документ» (src/labs): with part of its text picked as it's typed in, bold, italic, underline, strike
  // and colour go on that part alone (see TextRun in model/textLinks.ts), the text as typed kept with them.
  // (Shown again as what's picked in it changes, for its buttons to show what's on it.)
  const [, reselect] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (item.type !== 'page' && item.type !== 'text') return;
    document.addEventListener('selectionchange', reselect);
    return () => document.removeEventListener('selectionchange', reselect);
  }, [item.type]);
  // (Typed in as it looks, RichEditor.tsx: on what's picked in that field, as the browser has it.)
  const rich = item.type === 'page' && editor.editingId === item.id && richActive() ? richState() : null;
  // («Markdown в документе»: its quotes, dividers, checklists, code and headings to six, while typed in.)
  const md = rich && labs.docMd ? rich : null;
  const mixedStyle = rich?.mixedStyle || mixed?.has('fs') || mixed?.has('fw');
  const mixedColor = rich?.mixedColor || mixed?.has('tc');
  const ink = rich?.color ?? item.tc ?? autoInk(item, id => editor.board.get(id), undefined, dark) ?? 'ink';
  const picked = !rich && item.type === 'page' ? pickedPart(editor, item) : inlinePart(editor, item);
  const runsOf = (p: Part) => item.type === 'text' ? editor.textRanges(item, p.text).rs : remapLinks(item.text ?? '', p.text, item.rs);
  const pickedFamily = picked && item.type === 'text' ? runFamily(runsOf(picked), picked.s, picked.e, item.ff ?? baseFont) : undefined;
  const mixedFont = pickedFamily === null || rich?.mixedFont || mixed?.has('ff');
  const family = pickedFamily ?? rich?.ff ?? item.ff ?? baseFont;
  const adaptive = textContrastOn(dark) && standaloneText(item, id => editor.board.get(id));
  const chosen = mixedColor ? null : picked ? runColor(runsOf(picked), picked.s, picked.e, ink) : ink;
  const textColor = adaptive && chosen === 'ink'
    ? { key: 'ink', color: contrastInk(item, editor.shown(), readTheme(), id => editor.board.get(id)) }
    : textSwatch(chosen);
  type TextToggle = 'b' | 'i' | 'u' | 'x';
  const partHas = (key: TextToggle, value?: string) => (rich ? rich[key]
    : !!picked && ((item.type === 'text' && baseToggle(item, key)) || runsHave(runsOf(picked), picked.s, picked.e, key, value)));
  /** Where the caret is in a document being typed in (or what's picked there). */
  const caretIn = (): Part | null => {
    const el = document.querySelector<HTMLTextAreaElement>('textarea.text-edit');
    return item.type === 'page' && el && editor.editingId === item.id ? { s: el.selectionStart, e: el.selectionEnd, text: el.value } : null;
  };
  const caret = caretIn(), level = rich ? rich.h : caret ? headingAt(caret.text, runsOf(caret), caret.s) : null;
  /** Makes the paragraphs the caret's in (or what's picked) headings of `n` (0: plain); false with no
   *  document being typed in (the whole text's style then). */
  const headPart = (n: number): boolean => {
    if (rich && richHeading(n)) { setMenu(null); return true; }
    const now = caretIn();
    if (!now) return false;
    editor.board.update(item.id, { text: now.text, rs: setHeading(now.text, runsOf(now), now.s, now.e, n) });
    setMenu(null);
    return true;
  };
  /** Sets (or takes off) a style on the part picked (as it's picked now); false with none picked (the
   *  whole text's then). */
  const stylePart = (key: TextToggle | 'c', value?: string): boolean => {
    if (styleInline(editor, item, key, value)) { setMenu(null); reselect(); return true; }
    if (rich && richStyle(key, value)) { setMenu(null); reselect(); return true; }
    const now = item.type === 'page' ? pickedPart(editor, item) : null;
    if (!now) return false;
    const runs = runsOf(now), on = key === 'c' ? value !== undefined : !runsHave(runs, now.s, now.e, key);
    editor.board.update(item.id, { text: now.text, rs: setRun(runs, now.s, now.e, key, on, value) });
    setMenu(null);
    return true;
  };
  /** Size a selection in ordinary text or a document. Documents also support paragraph sizes. */
  const sizePart = (n: number): boolean => {
    if (styleInline(editor, item, 'fs', n)) { setMenu(null); reselect(); return true; }
    if (rich && richSize(n)) { setMenu(null); reselect(); return true; }
    const now = caretIn();
    if (!now) return false;
    editor.board.update(item.id, { text: now.text, rs: now.e > now.s ? setRun(runsOf(now), now.s, now.e, 'fs', true, n) : setPara(now.text, runsOf(now), now.s, now.e, 'z', n) });
    setMenu(null);
    return true;
  };
  // A mixed selection has no single size to show.
  const partSize = roundTenth(picked && item.type === 'text' ? runSize(runsOf(picked), picked.s, picked.e, fs)
    : (rich ? rich.z : caret ? paraAt(caret.text, runsOf(caret), caret.s, 'z') : undefined) ?? fs);
  const changeSize = (size: number, step = false) => {
    // Bold text may become a heading at 22, 30 or 40. Keep the arrows under the pointer.
    if (step && !stepHold.current) {
      const label = el.current?.querySelector('.fpick-label');
      if (label) el.current?.style.setProperty('--step-label-width', `${label.getBoundingClientRect().width}px`);
    }
    if (!step) el.current?.style.removeProperty('--step-label-width');
    stepHold.current = step ? panelViewKey(editor, panelKey) : null;
    if (!sizePart(size)) set({ fs: size });
  };
  /** Aligns the paragraphs the caret's in (or what's picked) on their own; false with no document being
   *  typed in (the whole text's then). The menu stays open. */
  const alignPart = (a: TextAlign): boolean => {
    if (rich && richAlign(a)) { redraw(); return true; }
    const now = caretIn();
    if (!now) return false;
    editor.board.update(item.id, { text: now.text, rs: setPara(now.text, runsOf(now), now.s, now.e, 'a', a) });
    return true;
  };
  const partAlign = ((rich ? rich.a : caret ? paraAt(caret.text, runsOf(caret), caret.s, 'a') : undefined) ?? align) as TextAlign;
  const mark = hex(item.mk, MARK_COLORS);

  return (
    // Keep focus in the text being edited when a control is pressed. Controls can be rearranged by holding them;
    // components can't take the ref, so each sits in a wrapper.
    <div ref={sort.ref as React.RefObject<HTMLDivElement>} className={`tfmt sortable ${onBack ? 'has-back' : ''} ${sort.sorting ? 'sorting' : ''} ${leaving ? 'leaving' : ''} ${wait ? 'after-gone' : ''}`} role="toolbar" aria-label="Форматирование текста"
      {...sort.container} data-transient-panel onPointerDownCapture={panelDrag.onPointerDownCapture}
      onPointerDown={(e) => { if (!(e.target as Element).closest('input')) e.preventDefault(); if (!panelDrag.ownsPointer(e.pointerId)) sort.container.onPointerDown(e); }}
      onClickCapture={(e) => { panelDrag.onClickCapture(e); if (!e.defaultPrevented) sort.container.onClickCapture(e); }}>
      {/* (As the actions' button at the other end: as far in, its hover as big.) */}
      {onBack && <button className="fb back" title="Назад" aria-label="Назад" data-nosort onClick={onBack}><i className="pi pi-back" aria-hidden="true" /></button>}
      {sort.renderFit({
        constraints: constraintButton(editor),
        font: <span className="sort-wrap"><Drop open={menu === 'font'} menu={Object.entries(FONTS).map(([k, f]) => (
          <button key={k} className={`tf-item ${!mixedFont && family === k ? 'on' : ''}`} style={{ fontFamily: f.css }}
            onClick={() => set({ ff: k === baseFont ? undefined : k })}>{f.label}</button>
        ))}>
          <Pick value={mixedFont ? '—' : FONTS[family]?.label ?? FONTS[DEFAULT_FONT].label} label="Шрифт" onClick={() => toggle('font')} />
        </Drop></span>,
        gap: <div className="fsep" />,
        style: <span className="sort-wrap"><Drop open={menu === 'style'} menu={<>
          {/* (In a document being typed in, the caret's paragraph's: see headPart.) */}
          <button className={`tf-item ${mixedStyle || (level ?? (heading ? 1 : 0)) || md?.k === 'quote' || md?.k === 'code' ? '' : 'on'}`} onClick={() => { if (md?.k === 'quote' || md?.k === 'code') richKind(md.k); if (!headPart(0)) set({ fs: task ? undefined : DEFAULTS[item.type].fs, fw: undefined }); }}>Обычный</button>
          {(md ? DOC_HEADINGS : HEADINGS).map(([label, size], i) => (
            <button key={label} className={`tf-item ${!mixedStyle && (level !== null ? level === i + 1 : heading?.[0] === label) ? 'on' : ''}`} style={{ fontSize: Math.round(size * 0.55), fontWeight: 700 }}
              onClick={() => headPart(i + 1) || set({ fs: size, fw: 700 })}>{label}</button>
          ))}
          {/* «Markdown в документе»: a quote, a block of code, a divider where the caret is. */}
          {md && <>
            <div className="tf-menu-sep" />
            <button className={`tf-item ${md.k === 'quote' ? 'on' : ''}`} onClick={() => { richQuote(); setMenu(null); }}>Цитата</button>
            <button className={`tf-item ${md.k === 'code' ? 'on' : ''}`} onClick={() => { richKind('code'); setMenu(null); }}>Блок кода</button>
            <button className="tf-item" onClick={() => { richDivider(); setMenu(null); }}>Разделитель</button>
            {/* «Таблица в документе»: a new one in its text, after the caret's paragraph. */}
            {labs.docTable && <button className="tf-item" onClick={() => { richTable(); setMenu(null); }}>Таблица</button>}
          </>}
        </>}>
          <Pick value={mixedStyle ? '—' : level ? `Заголовок ${level}` : md?.k === 'quote' ? 'Цитата' : md?.k === 'code' ? 'Блок кода' : level !== null ? 'Обычный' : heading?.[0] ?? 'Обычный'} label="Стиль" fitLabel={labs.fontSizeSteps} onClick={() => toggle('style')} />
        </Drop></span>,
        gap2: <div className="fsep" />,
        // (In a document being typed in, the selected text: see sizePart.)
        size: <span className="sort-wrap"><FontSizeDrop open={menu === 'size'} value={partSize} onPick={changeSize}>
          {/* Several picked of different sizes (fs 0): none to show. */}
          {labs.fontSizeSteps ? <FontSizeControl key={panelKey} value={partSize} locale={locale}
            toggle={() => toggle('size')} close={() => setMenu(null)} onChange={size => changeSize(size, true)} />
            : <Pick value={partSize ? partSize.toLocaleString(locale) : '—'} label="Размер" onClick={() => toggle('size')} />}
        </FontSizeDrop></span>,
        gap3: labs.fontSizeSteps ? undefined : <div className="fsep" />,
        bold: <span className="sort-wrap"><Btn icon="bold" label="Жирный" on={picked || rich ? partHas('b') : bold} onClick={() => stylePart('b') || set({ fw: bold ? 500 : 700 })} /></span>,
        italic: <span className="sort-wrap"><Btn icon="italic" label="Курсив" on={picked || rich ? partHas('i') : item.fi} onClick={() => stylePart('i') || set({ fi: item.fi ? undefined : true })} /></span>,
        underline: <span className="sort-wrap"><Btn icon="underline" label="Подчёркнутый" on={picked || rich ? partHas('u') : item.fu} onClick={() => stylePart('u') || set({ fu: item.fu ? undefined : true })} /></span>,
        strike: <span className="sort-wrap"><Btn icon="strike" label="Зачёркнутый" on={picked || rich ? partHas('x') : item.fx} onClick={() => stylePart('x') || set({ fx: item.fx ? undefined : true })} /></span>,
        // «Markdown в документе»: code in a line, on what's picked.
        code: md ? <span className="sort-wrap"><Btn icon="code" label="Код" on={md.m} onClick={() => { richCode(); redraw(); }} /></span> : undefined,
        sep: <div className="fsep line" />,
        // The text's colour and its highlight: the same row of colours and opacity as in «Параметры».
        color: <span className="sort-wrap"><Drop open={menu === 'color'} params menu={
          <ColorRow editor={editor} slide={slide} label="Цвет текста" colors={adaptive ? textPalette : Object.fromEntries(STRONG_SWATCHES)}
            current={textColor.key ?? undefined} opacity={item.to ?? 1} mixedOpacity={mixed?.has('to')}
            onColor={(c) => stylePart('c', c) || set({ tc: c === 'ink' ? undefined : c }, true)} onOpacity={(v) => editor.setOpacity('text', v ?? 1)} />}>
          <Btn icon="color" label="Цвет текста" swatch={textColor.color} on={menu === 'color'} onClick={() => toggle('color')} />
        </Drop></span>,
        mark: <span className="sort-wrap"><Drop open={menu === 'mark'} params menu={
          <ColorRow editor={editor} label="Выделение цветом" colors={MARK_COLORS} none current={mixed?.has('mk') ? undefined : item.mk ?? 'none'} opacity={item.mo ?? 0.45} mixedOpacity={mixed?.has('mo')}
            onColor={(c) => set({ mk: c === 'none' ? undefined : c }, true)} onOpacity={(v) => editor.setOpacity('mark', v ?? 1)} />}>
          <Btn icon="marker" label="Выделение цветом" swatch={mark ?? 'transparent'} on={menu === 'mark'} onClick={() => toggle('mark')} />
        </Drop></span>,
        sep2: <div className="fsep line" />,
        align: <span className="sort-wrap"><Drop open={menu === 'align'} menu={<div className="tf-row">
          {(['left', 'center', 'right'] as TextAlign[]).map((a) => (
            // (The menu stays: across and up or down, both without opening it again.)
            // (In a document being typed in, the paragraphs picked alone: see alignPart.)
            <Btn key={a} icon={ALIGN_ICONS[a]} label={ALIGN_LABELS[a]} on={!mixed?.has('ta') && partAlign === a} onClick={() => alignPart(a) || set({ ta: a }, true)} />
          ))}
          {/* (Up and down, in what has room round its text: a sticker, a shape, a table's cell.) */}
          {canAlignVertically(item) && <>
            <div className="fsep line" />
            {VALIGNS.map(([v, icon, label]) => (
              <Btn key={label} icon={icon} label={label} on={!mixed?.has('va') && item.va === v} onClick={() => set({ va: v }, true)} />
            ))}
          </>}
        </div>}>
          <Btn icon={ALIGN_ICONS[partAlign] ?? 'align-left'} label="Выравнивание" menu on={menu === 'align'} onClick={() => toggle('align')} />
        </Drop></span>,
        sep3: <div className="fsep line" />,
        list: <span className="sort-wrap"><Drop open={menu === 'list'} menu={<div className="tf-row">
          {(md ? DOC_LISTS : LISTS).map(([kind, icon, label]) => (
            // (In a document typed in as it looks, the caret's paragraphs': see richList.)
            <Btn key={kind} icon={icon} label={label} on={rich ? rich.l === kind || ((kind as string) === 'todo' && rich.l === 'done') : item.ls === kind}
              onClick={() => { if (rich && richList(kind)) { setMenu(null); return; } set({ ls: item.ls === kind ? undefined : kind }); }} />
          ))}
        </div>}>
          <Btn icon={(rich ? rich.l : item.ls) === 'number' ? 'numbered-list' : rich && (rich.l === 'todo' || rich.l === 'done') ? 'circle-check' : 'list'} label="Список" menu on={!!(rich ? rich.l : item.ls) || menu === 'list'} onClick={() => toggle('list')} />
        </Drop></span>,
        // "Ссылка в тексте" (src/labs): an address for the item, typed in its menu.
        // A part of the text picked while typing in it: just that part; else the whole item.
        link: labs.textLink ? <span className="sort-wrap"><Drop open={menu === 'link'} menu={<LinkMenu item={item} part={part} onClose={() => setMenu(null)} onOpen={url => { setMenu(null); openUrl(editor, url, editor.board.get(item.id)); }} onSet={(typed) => {
          editor.beginChange();
          if (part) {
            const current = editor.board.get(item.id);
            if (current) editor.board.update(item.id, linkPartPatch(current, part.text, part.s, part.e, typed));
          } else for (const it of editor.styleItems('text')) editor.board.update(it.id, linkPatch(it, typed));
          editor.endChange();
          setMenu(null);
        }} />}>
          <Btn icon="link" label="Ссылка" on={!!item.url || menu === 'link'} onClick={() => { setPart(pickedPart(editor, item)); toggle('link'); }} />
        </Drop></span> : undefined,
      }, textRoom() - (labs.contextMenu ? MENU_BUTTON : 0), 'above')}
      {/* The right click's menu, always at the right end ("Меню по правому клику", src/labs). */}
      {labs.contextMenu && <ItemMenuButton className="fb" />}
    </div>
  );
}
