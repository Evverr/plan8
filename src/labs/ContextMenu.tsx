import { interfaceText } from '../i18n/english';
import { opacityKey } from '../editor/opacity';
import { NumberField } from '../ui/NumberField';
import { device } from '../device';
import { penWidth, restyleLine } from '../labs/paths';
import { PenWidth, WidthSlider } from '../ui/PenWidth';
import { firstInstance } from '../model/components';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Editor } from '../editor/editor';
import { styleActions } from '../editor/styleClipboard';
import type { Point } from '../canvas/geometry';
import { boxOf, hugsContents, instanceBounds, linkShape, center, hitItem, hitLink, pointInRect, toLocal, cornerCount, MAX_CORNERS, starRound } from '../canvas/geometry';
import { linkInTextAt } from '../canvas/renderer';
import { alignOf, itemWeight, DEFAULTS, FILLS, fillable, HAS_FONT, ICON_COLORS, INK_COLORS, CARD_SWATCHES, STICKY_SWATCHES, STRONG_COLORS, STRONG_SWATCHES, strokable, type Item, type LinkStyle } from '../model/types';
import { naturalTextSize, fitHeight, DEFAULT_FONT, FONT_SIZES, FONTS } from '../canvas/text';
import { PanelIcon, type PanelIconName } from '../ui/PanelIcon';
import { MIND_FILLS, MIND_STROKES, alignMindLeft, mindLeftEdge, fillOpacity, displayedMindFill, mindRoot, mindStrokeOpacityPatch, displayedMindStroke, mindOutlinesEnabled, mindWays } from '../model/mind';
import { ColorPicker } from '../ui/ColorPicker';
import { BoardVisibilityRows } from '../ui/BoardMenu';
import { Switch } from '../ui/Switch';
import { copyItemLink } from './itemLink';
import { insertLineText, moveMindInserts } from './linkJoint';
import { labOn } from './labs';
import { zoomToItems } from './zoomKeys';
import { attachPageSwipe, holdMenu } from './pageSwipe';
import { TL_FONTS, TL_STEPS, tlLeast } from '../canvas/timeline';
import { hasTidyButton, startTidy } from './tidy';
import { startComment } from './comments';

/** Where the menu opened (on the screen and the board; the panel, from its button), what it's for, and
 *  whether it shows the picked item's parameters in place of its rows. */
interface Open { x: number; y: number; w: Point; commentAt?: Point; empty?: boolean; beforeFrame?: { items: Set<string>; comments: Set<string> }; url: string | null; board: boolean; params: boolean; link?: string; from?: DOMRect; trigger?: HTMLButtonElement }

/** Anchor parameters to the visible selection, regardless of which menu opened them. */
function besideSelection(editor: Editor, el: HTMLElement, panel?: DOMRect): boolean {
  const canvas = editor.canvas?.getBoundingClientRect();
  if (!canvas) return false;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const include = (p: Point) => {
    left = Math.min(left, p.x);
    top = Math.min(top, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
  };
  for (const item of editor.selectedItems()) {
    const b = hugsContents(item) ? instanceBounds(item, editor.board.list()) : boxOf(item);
    include(b);
    include({ x: b.x + b.w, y: b.y + b.h });
  }
  for (const link of editor.selectedLinks()) {
    linkShape(link, id => editor.board.get(id))?.pts.forEach(include);
  }
  if (!Number.isFinite(left)) return false;
  const a = editor.toScreen({ x: left, y: top }), b = editor.toScreen({ x: right, y: bottom });
  const l = canvas.left + a.x, t = canvas.top + a.y, r = canvas.left + b.x, bottomEdge = canvas.top + b.y;
  const gap = 24, edge = 8, w = el.offsetWidth, h = el.offsetHeight;
  const clamp = (v: number, max: number) => Math.max(edge, Math.min(v, max - edge));
  // Prefer right, then left. On narrow screens try below and above. If none
  // fits, keep the entire popup accessible and cover as little of the selection as possible.
  const mid = (l + r - w) / 2;
  const y = panel ? (rising(panel) ? panel.top - 8 - h : panel.bottom + 8) : t;
  const candidates = [[r + gap, y], [l - gap - w, y], [mid, bottomEdge + gap], [mid, t - gap - h]];
  let best = Infinity;
  for (const [x, y] of candidates) {
    const px = clamp(x, innerWidth - w), py = clamp(y, innerHeight - h);
    const overlap = Math.max(0, Math.min(px + w, r + gap) - Math.max(px, l - gap))
      * Math.max(0, Math.min(py + h, bottomEdge + gap) - Math.max(py, t - gap));
    if (overlap >= best) continue;
    best = overlap;
    el.style.left = `${px}px`;
    el.style.top = `${py}px`;
    if (!overlap) break;
  }
  return true;
}

/** Opened from a panel low on the screen, it goes above the panel. */
const rising = (panel: DOMRect) => panel.top > innerHeight / 2;

/* Whether the menu's open from its button on the panels, for that to show. */
let menuShown = false;
const shownListeners = new Set<() => void>();
const setMenuShown = (v: boolean) => { menuShown = v; shownListeners.forEach((fn) => fn()); };
const subscribeShown = (fn: () => void) => { shownListeners.add(fn); return () => { shownListeners.delete(fn); }; };

/** Three dots at a panel's right end: the menu of the right click, for what's picked, opened from here. */
export function ItemMenuButton({ className }: { className: string }) {
  const on = useSyncExternalStore(subscribeShown, () => menuShown);
  return (
    <button className={`${className} item-menu ${on ? 'on' : ''}`} title="Действия" aria-label="Действия" aria-expanded={on} data-nosort
      onClick={(e) => window.dispatchEvent(new CustomEvent('planx:item-menu', { detail: e.currentTarget }))}>
      <PanelIcon name="more-vertical" />
    </button>
  );
}

/**
 * "Меню по правому клику": a right click on the board opens a menu there, as the board menu looks.
 * Right-click paste uses the pointer position. The panel menu uses the usual paste offset.
 * Esc, a press elsewhere or a scroll closes it.
 */
export function ContextMenu({ editor, onAI }: { editor: Editor; onAI?: () => void }) {
  const [at, setAt] = useState<Open | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  opened.current = !!at;
  useEffect(() => { setMenuShown(!!at?.from); }, [at]);
  // Where the parameters' popup was dragged to (by its top), kept till the menu opens again.
  const placed = useRef<{ left: number; top: number } | null>(null);

  useEffect(() => {
    // On the window: the editor gets its canvas after this has run.
    const open = (e: MouseEvent) => {
      const canvas = editor.canvas;
      if (!canvas || e.target !== canvas || !labOn('contextMenu')) return;
      e.preventDefault();
      if (editor.looking || editor.touch.heldForSelection) return;
      // Android can request the menu before the selection hold finishes.
      // Show it on release only if the finger neither panned nor started a selection.
      const gesture = editor.gesture;
      if (gesture?.type === 'pan' && gesture.tap) {
        gesture.deferredMenu = () => open(e);
        return;
      }
      // Pressed on a «Документ» of several pages: not till the button's let go unswiped («Листать документ правой кнопкой»).
      if (holdMenu(() => open(e))) return;
      const r = canvas.getBoundingClientRect(), w = editor.toWorld(e.clientX - r.left, e.clientY - r.top);
      const hit = hitItem(editor.shown(), w, editor.cam.z);
      // A link (where no item but a frame is over it, as a press would find it): its own menu.
      const link = hit && hit.type !== 'frame' ? null : hitLink(editor.shownLinks(), (i) => editor.board.get(i), w, editor.cam.z);
      if (link) {
        // One of several links picked: the menu's for them all.
        if (!editor.selection.has(link.id)) editor.setSelection([link.id]);
        editor.stopEditing();
        placed.current = null;
        setAt({ x: e.clientX, y: e.clientY, w, url: null, board: false, params: false, link: link.id });
        return;
      }
      const empty = !hit || (hit.type === 'frame' && !hit.fold && !hit.tl && !hit.kb
        && !hit.comp && !hit.inst && pointInRect(toLocal(hit, w), hit));
      // What's in an instance is picked with it, as a click would.
      const id = hit ? (hit.host && !editor.selection.has(hit.id) ? hit.host : hit.id) : null;
      // Opening the frame's menu picks it, but its empty interior can also start a lasso.
      const beforeFrame = empty && id && !editor.selection.has(id)
        ? { items: editor.selection, comments: editor.selectedComments }
        : undefined;
      if (id && !editor.selection.has(id)) editor.setSelection([id]);
      editor.stopEditing();
      placed.current = null;
      // On nothing, with something picked: the menu's for that, wherever it's pressed.
      const picked = editor.selectedItems();
      if (!id && !picked.length && editor.selectedLinks().length) {
        setAt({ x: e.clientX, y: e.clientY, w, url: null, board: false, params: false, empty, link: editor.selectedLinks()[0].id });
        return;
      }
      // On a link (in text, or the item's own): the way to it first.
      const own = id ? hit?.url : picked.length === 1 ? picked[0].url : undefined;
      const url = labOn('textLink') ? linkInTextAt(w) ?? own ?? null : null;
      setAt({ x: e.clientX, y: e.clientY, w, empty, beforeFrame, commentAt: !id && picked.length ? center(picked[0]) : undefined, url, board: !id && !picked.length, params: false });
    };
    // From its button on a panel: the same menu, by the panel, closed again by it. What's being typed
    // in is what it's for; the typing, and so the text panel, goes on till a row's pressed.
    const fromPanel = (e: Event) => {
      if (opened.current) { setAt(null); return; }
      const typing = editor.editingId;
      if (typing && !editor.selection.has(typing)) editor.setSelection([typing]);
      const it = editor.selectedItems()[0], link = !it ? editor.selectedLinks()[0] : undefined;
      if (!it && !link) return;
      const trigger = (e as CustomEvent<HTMLButtonElement>).detail;
      const button = trigger.getBoundingClientRect();
      const from = trigger.closest('.more-pop, .bar, .tfmt')?.getBoundingClientRect() ?? button;
      const w = it ? center(it) : editor.toWorld(from.x, from.y);
      placed.current = null;
      setAt({ x: button.left + button.width / 2, y: from.top, w, url: labOn('textLink') && editor.selection.size === 1 ? it?.url ?? null : null, board: false, params: false, link: link?.id, from, trigger });
    };
    window.addEventListener('contextmenu', open);
    window.addEventListener('planx:item-menu', fromPanel);
    const unswipe = attachPageSwipe(editor);
    return () => { window.removeEventListener('contextmenu', open); window.removeEventListener('planx:item-menu', fromPanel); unswipe(); };
  }, [editor]);

  useEffect(() => {
    if (!at) return;
    // (A press on its button is left to the button.)
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.('.item-menu')) setAt(null); };
    // (Opened from a panel, Esc only closes it: what's being typed goes on.)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (at.from) e.stopPropagation(); setAt(null); } };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('wheel', away, true); window.removeEventListener('keydown', key, true); };
  }, [at]);

  // Kept on the screen: where it would run off the right, it opens to the left of the pointer; off
  // the bottom, it moves up to the window's edge.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !at) return;
    if (placed.current) { el.style.left = `${placed.current.left}px`; el.style.top = `${placed.current.top}px`; return; }
    const place = () => {
      if (placed.current) return;
      const trigger = at.trigger ?? (at.params ? document.querySelector<HTMLElement>('.bar.panel .item-menu') : null);
      const button = trigger?.getBoundingClientRect();
      const from = (button?.width ? trigger?.closest('.more-pop, .bar, .tfmt')?.getBoundingClientRect() : undefined) ?? at.from;
      if (at.params && besideSelection(editor, el, from)) return;
      if (from) {
        // Centre the ordinary menu on the ellipsis.
        const x = button?.width ? button.left + button.width / 2 : at.x;
        const gap = 8, h = el.offsetHeight;
        el.style.left = `${Math.max(gap, Math.min(innerWidth - gap - el.offsetWidth, x - el.offsetWidth / 2))}px`;
        el.style.top = `${Math.max(gap, Math.min(innerHeight - gap - h, rising(from) ? from.top - gap - h : from.bottom + gap))}px`;
        return;
      }
      el.style.left = `${Math.max(8, at.x + el.offsetWidth > innerWidth - 8 ? at.x - el.offsetWidth : at.x)}px`;
      el.style.top = `${Math.max(8, Math.min(at.y, innerHeight - 8 - el.offsetHeight))}px`;
    };
    place();
    const sized = new ResizeObserver(place);
    sized.observe(el);
    window.addEventListener('resize', place);
    return () => { sized.disconnect(); window.removeEventListener('resize', place); };
  });

  if (!at) return null;
  /** The parameters' popup taken by its top and moved about, kept on the screen. */
  const grip = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (ev: PointerEvent) => {
      placed.current = {
        left: Math.max(8, Math.min(innerWidth - 8 - r.width, ev.clientX - dx)),
        top: Math.max(8, Math.min(innerHeight - 40, ev.clientY - dy)),
      };
      el.style.left = `${placed.current.left}px`;
      el.style.top = `${placed.current.top}px`;
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // Rising, opened above its button.
  const comes = at.from && rising(at.from) ? { '--in-y': '8px' } as React.CSSProperties : undefined;
  const gripBar = <div className="params-grip" onPointerDown={grip} title="Перетащить" aria-hidden="true" />;
  const run = (fn: () => void) => () => { fn(); setAt(null); };
  const shortcuts: Record<string, string> = {
    'Комментарий': 'C',
    'Сделать компонентом': device.apple ? '⇧⌘K' : 'Ctrl+Shift+K',
    'Копировать стиль': device.apple ? '⌥⌘C' : 'Ctrl+Alt+C',
    'Вставить стиль': device.apple ? '⌥⌘V' : 'Ctrl+Alt+V',
    'Копировать': device.apple ? '⌘C' : 'Ctrl+C',
    'Вставить': device.apple ? '⌘V' : 'Ctrl+V',
    'Удалить': device.apple ? '⌫' : 'Del',
    'Переименовать': device.apple ? '↩' : 'Enter',
    'Показать всё': labOn('zoomKeys') ? '1' : device.apple ? '⇧1' : 'Shift+1',
    'Масштаб 100%': labOn('zoomKeys') ? '2' : '3',
  };
  const row = (label: string, fn: () => void, disabled = false) => (
    <div className="menu-item">
      <button className={`menu-row ${label === 'Удалить' ? 'danger' : ''}`} role="menuitem" disabled={disabled} onClick={fn}>
        <span>{label}</span>
        {shortcuts[label] && <kbd className="menu-shortcut" aria-hidden="true" data-keys={shortcuts[label]} />}
      </button>
    </div>
  );
  const lasso = at.empty && labOn('lasso') && row('Лассо', run(() => {
    const before = at.beforeFrame;
    if (before) editor.setSelection(before.items, false, false, before.comments);
    editor.setTool('lasso');
  }));
  const paste = editor.hasClipboard() && row('Вставить', run(() => {
    if (at.from) editor.paste();
    else editor.paste(0, at.w);
  }));
  const style = at.params || at.board ? null : styleActions(editor);
  const copyStyle = style && row('Копировать стиль', () => { style.copy?.(); setAt(null); }, !style.copy);
  const pasteStyle = style?.paste && row('Вставить стиль', run(style.paste));
  const ai = onAI && editor.selection.size > 0 && row('Использовать AI', run(onAI));
  const copy = row('Копировать', run(() => editor.copy()));
  const copyFirst = !!ai && !at.url && !labOn('comments');
  const parameters = <>
    <div className="menu-line" />
    {row('Параметры', () => setAt({ ...at, params: true }))}
  </>;
  const link = at.link ? editor.board.getLink(at.link) : undefined;
  if (link) {
    const insert = labOn('linkJoint') && editor.selection.size === 1;
    const remove = row(link.mind ? 'Восстановить ветку' : 'Удалить', run(() => editor.deleteSelection()), link.mindVirtual);
    return (
      <div ref={ref} className={`board-menu context-menu ${at.params ? 'params-pop' : 'plain'}`} role={at.params ? 'dialog' : 'menu'} aria-label={at.params ? 'Параметры линии' : 'Линия'} style={comes}
        onContextMenu={(e) => e.preventDefault()}>
        {at.params ? <>{gripBar}<div className="params-body"><LinkParams editor={editor} ids={editor.selectedLinks().map((l) => l.id)} /></div></> : <>
          {lasso}
          {insert ? row('Вставить текст', run(() => insertLineText(editor, link))) : paste || copyStyle || remove}
          {ai}
          {insert && <>
            {row('Вставить объект', run(() => { editor.pickForLink = link.id; editor.requestRender(); }))}
            <div className="menu-line" />
            {paste}
          </>}
          {(insert || paste) && copyStyle}
          {pasteStyle}
          {(link.mind || insert || paste || copyStyle) && remove}
          {parameters}
        </>}
      </div>
    );
  }
  const params = paramItems(editor);
  // An instance picked (or something in one): its component brought out in its place.
  const one = editor.selection.size === 1 ? editor.selectedItems()[0] : undefined;
  const inOne = one?.host ? editor.board.get(one.host) : one, editInst = inOne?.inst && !inOne.inst.startsWith('@') ? inOne.id : null;
  const tidy = labOn('tidy') && editor.selection.size > 1 && !hasTidyButton(editor, editor.selectedItems(), labOn('align'));
  // A component picked (itself, being changed, or something in it), or its first instance (the one it
  // turned into, standing for it on the board; not the others), it not yet one of the board's objects
  // ("Объекты").
  const all = editor.board.list(), main = inOne?.inst ? all.find((c) => c.id === inOne.inst && c.comp) : undefined;
  const comp = one?.comp ? one : main && firstInstance(main, all)?.id === inOne!.id ? main : one && all.find((f) => f.comp && !f.stowed && f.members?.includes(one.id));
  const toObjects = labOn('objects') && comp && !comp.obj ? comp : null;
  if (at.params && params.length) {
    return (
      <div ref={ref} className="board-menu context-menu params-pop" role="dialog" aria-label="Параметры" style={comes} onContextMenu={(e) => e.preventDefault()}>
        {gripBar}
        <div className="params-body"><ParamsList editor={editor} items={params} /></div>
      </div>
    );
  }
  return (
    <div ref={ref} className="board-menu context-menu plain" role="menu" aria-label={at.board ? 'Доска' : 'Действия с выделенным'} style={comes} onContextMenu={(e) => e.preventDefault()}>
      {at.board ? <>
        {row('Показать всё', run(() => zoomToItems(editor, 'all')))}
        {row('Масштаб 100%', run(() => {
          // The point clicked stays where it is.
          const r = editor.canvas!.getBoundingClientRect(), sx = at.x - r.left, sy = at.y - r.top;
          editor.zoomAt(sx, sy, 1 / editor.cam.z);
        }))}
        {lasso}
        {paste}
        {labOn('comments') && row('Комментарий', run(() => startComment(at.w)))}
        <div className="menu-line" />
        <BoardVisibilityRows />
      </> : <>
        {lasso}
        {copyFirst && <>{copy}{ai}<div className="menu-line" /></>}
        {at.url && <>
          {row('Перейти по ссылке', run(() => window.open(at.url!, '_blank', 'noopener')))}
          {ai}
          <div className="menu-line" />
        </>}
        {labOn('comments') && <>
          {row('Комментарий', run(() => startComment(at.commentAt ?? at.w, editor.selectedItems()[0])))}
          {!at.url && ai}
          <div className="menu-line" />
        </>}
        {/* A frame or a component (not a timeline, kanban or instance: theirs is named elsewhere): its title typed in at once. */}
        {/* (An instance: its component's name, without going into changing it.) */}
        {one?.type === 'frame' && !one.tl && !one.kb && !one.inst?.startsWith('@') && row('Переименовать', run(() => editor.startEditing(one.id, null, 'all')))}
        {/* «Документ» (src/labs): its name over it, as a title over a kanban (no icon, grey), typed in at once;
            one there already, typed in again. */}
        {one?.type === 'page' && labOn('docPage') && row('Название документа', run(() => editor.editItemTitle(one.id, interfaceText('Документ'))))}
        {one?.code && labOn('codeBlock') && row('Заголовок', run(() => editor.editItemTitle(one.id, interfaceText('Код'))))}
        {/* «Ссылка на объект» (src/labs/itemLink.ts): a link to it, to put in a text. */}
        {one && labOn('itemLinks') && row('Ссылка на объект', run(() => void copyItemLink(one.id)))}
        {!copyFirst && copy}
        {paste}
        {copyStyle}
        {pasteStyle}
        {/* (Not for a component or an instance of one picked alone: it's one already, as on the panel.) */}
        {editor.canMakeComponent() && row('Сделать компонентом', run(() => editor.makeComponent()))}
        {editInst && row('Редактировать компонент', run(() => editor.editComponentAt(editInst)))}
        {toObjects && row('Добавить в объекты', run(() => editor.askObject(toObjects.id)))}
        {tidy && row('Авторасположение', run(() => { startTidy(editor); editor.requestRender(); }))}
        {/* «Скрыть объект» (src/labs): out of sight, or (all of them hidden) in sight again. */}
        {labOn('hideItem') && editor.selectedItems().length > 0 && (editor.selectedItems().every((i) => i.hid)
          ? row('Показать объект', run(() => editor.setHidden(false)))
          : row('Скрыть объект', run(() => editor.setHidden(true))))}
        <div className="menu-line" />
        {row('Удалить', run(() => editor.deleteSelection()))}
        {params.length > 0 && parameters}
      </>}
    </div>
  );
}

/** A line's parameters: its colour (any too) and opacity, dashed or not, its arrowheads, the way it runs. */
export function LinkParams({ editor, ids }: { editor: Editor; ids: string[] }) {
  const [, redraw] = useState(0);
  // While open, the links are drawn in their colours, not the selection's blue.
  useEffect(() => {
    editor.linksAsThey = true;
    editor.requestRender();
    return () => { editor.linksAsThey = false; editor.requestRender(); };
  }, [editor]);
  // Several picked: shown as the first is, set on all of them.
  const links = ids.map((id) => editor.board.getLink(id)).filter((l): l is NonNullable<typeof l> => !!l), l = links[0];
  if (!l) return null;
  const set = (patch: Parameters<Editor['board']['updateLink']>[1]) => {
    editor.board.transact(() => links.forEach((k) => editor.board.updateLink(k.id, patch)));
    redraw((n) => n + 1);
  };
  const start = l.heads === 'start' || l.heads === 'both', end = l.heads !== 'start' && l.heads !== 'none';
  const heads = (s: boolean, e: boolean) => set({ heads: s && e ? 'both' : s ? 'start' : e ? undefined : 'none' });
  const btn = (icon: PanelIconName, label: string, on: boolean, fn: () => void) => (
    <button className={`params-btn ${on ? 'on' : ''}`} title={label} aria-label={label} aria-pressed={on} onClick={fn}><PanelIcon name={icon} /></button>
  );
  const styled = (style: LinkStyle | undefined) => { editor.board.transact(() => links.forEach((k) => editor.board.setLinkStyle(k.id, style))); redraw((n) => n + 1); };
  return (
    <div className="params-list">
      <div className="params-title">{links.length > 1 ? `Линии: ${links.length}` : 'Линия'}</div>
      <ColorRow editor={editor} label="Цвет" colors={Object.fromEntries(STRONG_SWATCHES)}
        current={!l.color || l.color === 'gray' ? 'gray' : l.color === 'ink' ? 'graphite' : l.color} opacity={l.lo ?? 1}
        onColor={(c) => set({ color: c === 'gray' && !l.mind ? undefined : c })} onOpacity={(v) => set({ lo: v })} />
      {/* How thick: from a hair to 8 px. */}
      <div className="params-group">
        <div className="params-label">Толщина</div>
        <div className="params-opacity">
          <input type="range" min={0.5} max={8} step={0.5} value={l.lw ?? 1.7} aria-label="Толщина линии, px" style={{ '--p': `${(((l.lw ?? 1.7) - 0.5) / 7.5) * 100}%` } as React.CSSProperties}
            onPointerDown={() => { editor.beginChange(); window.addEventListener('pointerup', () => editor.endChange(), { once: true }); }}
            onChange={(e) => set({ lw: Number(e.target.value) })} />
          <i>{(l.lw ?? 1.7).toLocaleString('ru')} px</i>
        </div>
      </div>
      <div className="params-group">
        <div className="params-label">Вид</div>
        <div className="params-text">
          {btn('line-curve', 'Плавная', !l.style, () => styled(undefined))}
          {btn('line-arc', 'Дуга', l.style === 'arc', () => styled('arc'))}
          {btn('line-elbow', 'С прямыми углами', l.style === 'elbow', () => styled('elbow'))}
          {btn('line-straight', 'Прямая', l.style === 'straight', () => styled('straight'))}
        </div>
      </div>
      <LineOptions dash={!!l.dash} start={start} end={end} heads={heads}
        toggleDash={() => set({ dash: l.dash ? undefined : true })} />
    </div>
  );
}

function LineOptions({ dash, start, end, heads, toggleDash }: {
  dash: boolean; start: boolean; end: boolean;
  heads: (start: boolean, end: boolean) => void; toggleDash: () => void;
}) {
  return (
    <>
      <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={dash} onClick={() => toggleDash()}>
          <span>Пунктир</span><Switch on={dash} />
        </button>
      </div>
      <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={start} onClick={() => heads(!start, end)}>
          <span>Стрелка в начале</span><Switch on={start} />
        </button>
      </div>
      <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={end} onClick={() => heads(start, !end)}>
          <span>Стрелка в конце</span><Switch on={end} />
        </button>
      </div>
    </>
  );
}

/** What each kind of item is called in the parameters' list. */
const NAMES: Partial<Record<Item['type'], string>> = {
  sticky: 'Заметка', text: 'Текст', rect: 'Прямоугольник', ellipse: 'Эллипс', polygon: 'Фигура', task: 'Задача', mind: 'Узел майнд-карты',
  icon: 'Иконка', emoji: 'Эмодзи', ink: 'Рисунок', image: 'Картинка', frame: 'Фрейм',
};

/** The items whose parameters the popup lists: the picked, an instance by what's in it. */
export function paramItems(editor: Editor): Item[] {
  const all = editor.board.list();
  return editor.selectedItems().flatMap((it) => (it.inst ? all.filter((c) => c.host === it.id) : [it])).filter((it) => (NAMES[it.type] && (it.type !== 'frame' || fillable(it))) || it.tl);
}

/** Each item's parameters, one after another under its name, a line between. */
function ParamsList({ editor, items }: { editor: Editor; items: Item[] }) {
  const [, redraw] = useState(0);
  return (
    <div className="params-list">
      {items.map((it, i) => {
        const now = editor.board.get(it.id) ?? it;
        const host = now.type === 'emoji' && now.host ? editor.board.get(now.host) : undefined;
        const card = editor.cardParts(host) ? host : undefined;
        const set = (patch: Partial<Item>) => {
          const align = patch.mindLeftAlign;
          if (align && now.type === 'mind' && !now.parent) {
            const moves = alignMindLeft(now.id, editor.board.list(), align);
            editor.board.transact(() => {
              editor.board.update(it.id, patch);
              moveMindInserts(editor, moves);
              moves.forEach((point, id) => editor.board.update(id, point));
            });
          } else editor.board.update(it.id, patch);
          redraw((n) => n + 1);
        };
        const snippet = now.text?.trim() ? ` «${now.text.trim().slice(0, 18)}${now.text.trim().length > 18 ? '…' : ''}»` : '';
        return (
          <div key={it.id} className="params-item">
            {i > 0 && <div className="menu-line" />}
            <div className="params-title">{now.tl ? 'Таймлайн' : now.doodle ? 'Стикер' : NAMES[now.type]}{now.nm ? ` ${now.nm}` : ''}{now.tl ? '' : snippet}</div>
            <ItemParams editor={editor} it={now} set={set}
              configureMind={patch => {
                if (patch.mindLeftAlign) set(patch);
                else { editor.board.configureMind(now.id, patch); redraw(n => n + 1); }
              }}
              onFill={c => { editor.setItemFill(now, c); redraw(n => n + 1); }} />
            {card && (
              <div className="menu-item">
                <button className="menu-row card-emoji-toggle" role="menuitemcheckbox" aria-checked={!card.hideCardEmoji}
                  onClick={() => {
                    editor.board.update(card.id, { hideCardEmoji: card.hideCardEmoji ? undefined : true });
                    redraw(n => n + 1);
                  }}>
                  <span>Показывать эмодзи</span><Switch on={!card.hideCardEmoji} />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** How an item's text looks, set from the parameters: a text item measured again to fit (a copy in
 *  an instance keeping that height as its own, as typing does). */
function restyle(it: Item, patch: Partial<Item>): Partial<Item> {
  if (it.type !== 'text') return patch;
  if (it.autoWidth) return { ...patch, ...naturalTextSize({ ...it, ...patch }) };
  const h = fitHeight({ ...it, ...patch });
  return { ...patch, ...(h && { h }), ...(h && it.host && !it.ovr?.includes('h') && { ovr: [...(it.ovr ?? []), 'h'] }) };
}

/** A colour row: the colours to pick from (the one now marked), any colour, and how see-through. */
export function ColorRow({ editor, label, colors, current, none, twoRows, penWidth, opacity, onColor, onOpacity }: {
  editor: Editor; label: string; colors: Record<string, string>; current: string | undefined; none?: boolean;
  twoRows?: boolean; penWidth?: React.ReactNode; opacity: number; onColor: (c: string) => void; onOpacity: (v: number | undefined) => void;
}) {
  const [picking, setPicking] = useState(false);
  const custom = current?.startsWith('#') && !colors[current] ? current : null, pct = Math.round(opacity * 100);
  // Any colour floats under its circle (over it when there's no room below), past the popup's edges
  // if it must; a press elsewhere or the popup scrolled puts it away.
  const swatch = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ x: number; y: number; above: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!picking) { setSpot(null); return; }
    const picker = box.current!;
    // Keep menu event handling and theme inheritance, but escape its transform and scroll clipping.
    if (typeof picker.showPopover === 'function') {
      picker.popover = 'manual';
      picker.showPopover();
    }
    const b = swatch.current!.getBoundingClientRect(), f = picker.getBoundingClientRect(), gap = 8;
    const x = Math.max(gap, Math.min(innerWidth - f.width - gap, b.left + b.width / 2 - f.width / 2));
    const above = b.bottom + gap + f.height > innerHeight - gap && b.top - gap - f.height >= gap;
    const y = above ? b.top - gap - f.height : b.bottom + gap;
    setSpot({ x: Math.round(x), y: Math.round(Math.max(gap, Math.min(innerHeight - gap - f.height, y))), above });
    const away = (e: Event) => { const t = e.target as Node; if (!box.current?.contains(t) && !swatch.current?.contains(t)) setPicking(false); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('scroll', away, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('scroll', away, true); };
  }, [picking]);
  return (
    <div className="params-group">
      <div className="params-label">{label}</div>
      <div className={`params-colors ${twoRows ? 'two-rows' : ''}`}>
        {Object.entries(colors).map(([k, v]) => (
          <button key={k} className={`sw ${k === 'none' ? 'none' : ''} ${current === k ? 'on' : ''}`} style={{ background: v || 'var(--ink)' }}
            aria-label={`${label}: ${k}`} onClick={() => onColor(k)} />
        ))}
        {none && <button className={`sw none ${current === 'none' ? 'on' : ''}`} aria-label={`${label}: нет`} onClick={() => onColor('none')} />}
        <button ref={swatch} className={`sw custom ${custom || picking ? 'on' : ''}`} style={custom ? { background: custom } : undefined} title="Свой цвет" aria-label={`${label}: свой цвет`}
          onClick={() => setPicking(!picking)} />
      </div>
      {picking && <ColorPicker value={custom ?? (current && colors[current]?.startsWith('#') ? colors[current] : STRONG_COLORS.graphite)} onChange={onColor} onStart={() => editor.beginChange()} onEnd={() => editor.endChange()} at={spot} box={box} />}
      <div className={penWidth ? "pen-controls" : undefined}>
        <div className="params-opacity">
          {penWidth && <span>Прозрачность</span>}
          <input type="range" min={0} max={100} value={pct} onKeyDown={e => opacityKey(e, onOpacity)} aria-label={penWidth ? 'Прозрачность, %' : `${label}: непрозрачность, %`} style={{ '--p': `${pct}%` } as React.CSSProperties}
            onPointerDown={() => { editor.beginChange(); window.addEventListener('pointerup', () => editor.endChange(), { once: true }); }}
            onChange={(e) => onOpacity(Number(e.target.value) >= 100 ? undefined : Number(e.target.value) / 100)} />
          {penWidth ? <span>{pct}%</span> : <i>{pct}%</i>}
        </div>
        {penWidth && <div className="params-opacity">{penWidth}</div>}
      </div>
    </div>
  );
}


/** A central topic's parameters' tabs: «Цвет» and «Конфигурация». */
function MindTabs({ tab, setTab }: { tab: 'color' | 'ways'; setTab: (t: 'color' | 'ways') => void }) {
  return (
    <div className="labs-seg params-tabs" role="tablist" aria-label="Параметры узла">
      <button role="tab" aria-selected={tab === 'color'} className={tab === 'color' ? 'on' : ''} onClick={() => setTab('color')}>Цвет</button>
      <button role="tab" aria-selected={tab === 'ways'} className={tab === 'ways' ? 'on' : ''} onClick={() => setTab('ways')}>Конфигурация</button>
    </div>
  );
}

/** «Конфигурация»: which ways a central topic grows branches by its "+" (right unless set). */
function MindWays({ it, set }: { it: Item; set: (patch: Partial<Item>) => void }) {
  const on = mindWays(it), all = [['right', 'Вправо'], ['left', 'Влево'], ['up', 'Вверх'], ['down', 'Вниз']] as const;
  const alignRight = mindLeftEdge(it) === 'right';
  return (
    <div className="params-group">
      {all.map(([way, label]) => {
        const has = on.includes(way), next = has ? on.filter((w) => w !== way) : [...on, way];
        return (
          <div key={way} className="menu-item">
            <button className="menu-row" role="menuitemcheckbox" aria-checked={has} onClick={() => set({ mw: next })}>
              <span>{label}</span><Switch on={has} />
            </button>
          </div>
        );
      })}
      {labOn('mindLeftAlignment') && <>
        <div className="menu-line" />
        <div className="menu-item">
          <button className="menu-row" role="menuitemcheckbox" aria-checked={alignRight}
            onClick={() => set({ mindLeftAlign: alignRight ? 'left' : 'right' })}>
            <span>Выравнивание левых ветвей справа</span><Switch on={alignRight} />
          </button>
        </div>
      </>}
      {/* How its nodes look, all of them: their strip, their card (without, the text alone). */}
      <div className="menu-line" />
      {/* (A strip and round ends don't go together: either switched on switches the other off.) */}
      {([['mns', 'Боковая полоса'], ['mnb', 'Бэкграунд'], ['hideMindOutline', 'Обводка'], ['hideMindColors', 'Цветные элементы']] as const).map(([key, label]) => {
        const offByDefault = key === 'hideMindOutline' || key === 'hideMindColors';
        const checked = offByDefault ? it[key] === false : !it[key];
        return (
          <div key={key} className="menu-item">
            <button className="menu-row" role="menuitemcheckbox" aria-checked={checked}
              onClick={() => set({ [key]: checked || (offByDefault ? false : undefined), ...(key === 'mns' && !checked && { mrd: undefined }) })}>
              <span>{label}</span><Switch on={checked} />
            </button>
          </div>
        );
      })}
      <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={!!it.mrd} onClick={() => set(it.mrd ? { mrd: undefined } : { mrd: true, mns: true })}>
          <span>Круглые края</span><Switch on={!!it.mrd} />
        </button>
      </div>
    </div>
  );
}

/** An item's parameters: its fill and outline (or colour), each with its opacity, its text as the
 *  text panel sets it (font, size, style, alignment, list, colour), and a rectangle's or figure's
 *  rounding. */
function ItemParams({ editor, it, set, configureMind, onFill }: { configureMind: (patch: Partial<Item>) => void; editor: Editor; it: Item; set: (patch: Partial<Item>) => void; onFill: (color: string) => void }) {
  const [tab, setTab] = useState<'color' | 'ways'>('color');
  // Its text's parameters once it has some (not a new rectangle's).
  const canFill = fillable(it) && (it.type !== 'mind' || !mindRoot(it, id => editor.board.get(id)).mnb), canStroke = it.type === 'mind' ? mindOutlinesEnabled(mindRoot(it, id => editor.board.get(id))) : strokable(it) && !it.hd, texted = HAS_FONT.includes(it.type) && it.type !== 'table' && !!it.text?.trim();
  const corners = it.type === 'polygon' ? cornerCount(it) : undefined;
  const countLabel = it.shape === 'star' ? 'Количество лучей' : 'Количество углов';
  const cardShape = it.host && editor.cardParts(editor.board.get(it.host))?.shape.id === it.id;
  const fills = cardShape ? Object.fromEntries(CARD_SWATCHES) : it.type === 'sticky' ? Object.fromEntries(STICKY_SWATCHES) : it.hd ? ICON_COLORS : it.type === 'mind' ? Object.fromEntries(MIND_FILLS) : FILLS;
  const get = (id: string) => editor.board.get(id);
  const fill = it.type === 'mind' ? displayedMindFill(it, get) : it.hd ? (it.color === 'ink' ? 'graphite' : it.color ?? 'blue') : it.color ?? (it.type === 'frame' ? 'gray' : undefined);
  const stroke = it.type === 'mind' ? displayedMindStroke(it, get) : it.sc ?? 'gray';
  const own = it.type === 'icon' ? ICON_COLORS : it.type === 'ink' ? INK_COLORS : null;
  const fs = it.fs ?? DEFAULTS[it.type].fs ?? 16, bold = itemWeight(it) >= 600, align = alignOf(it);
  const text = (patch: Partial<Item>) => set(restyle(it, patch));
  // A timeline: its step, and the size of its months and day numbers (or growing as it's zoomed out).
  if (it.tl) return (
    <>
      <div className="params-group">
        <div className="params-label">Шаг</div>
        <div className="labs-seg" role="radiogroup" aria-label="Шаг">
          {TL_STEPS.map((k) => (
            <button key={k} role="radio" aria-checked={(it.ts ?? 1) === k} className={(it.ts ?? 1) === k ? 'on' : ''} onClick={() => editor.setTimelineStep(it.id, k)}>{k}x</button>
          ))}
        </div>
      </div>
      <div className="params-group">
        <div className="params-label">Шрифт</div>
        <div className="labs-seg" role="radiogroup" aria-label="Шрифт">
          {TL_FONTS.map((k) => (
            <button key={k} role="radio" aria-checked={(it.tfs ?? 1) === k} className={(it.tfs ?? 1) === k ? 'on' : ''} onClick={() => set({ tfs: k === 1 ? undefined : k, h: Math.max(it.h, tlLeast(k)) })}>{k}x</button>
          ))}
        </div>
      </div>
      <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={!!it.tfa} onClick={() => set({ tfa: it.tfa ? undefined : true })}>
          <span>Адаптивный текст</span><Switch on={!!it.tfa} />
        </button>
      </div>
    </>
  );
  const toggle = (icon: PanelIconName, label: string, on: boolean, patch: Partial<Item>) => (
    <button className={`params-btn ${on ? 'on' : ''}`} title={label} aria-label={label} aria-pressed={on} onClick={() => text(patch)}><PanelIcon name={icon} /></button>
  );
  // A mind map's central topic: its colour, or which ways it grows ("Конфигурация").
  const root = it.type === 'mind' && !it.parent;
  if (root && tab === 'ways') return <><MindTabs tab={tab} setTab={setTab} /><MindWays it={it} set={configureMind} /></>;
  return (
    <>
      {root && <MindTabs tab={tab} setTab={setTab} />}
      {canFill && <ColorRow editor={editor} label={it.hd ? 'Цвет иконки' : 'Заливка'} colors={fills} none={it.type === 'mind'} current={fill} opacity={fillOpacity(it)}
        onColor={onFill} onOpacity={(v) => set({ fo: v ?? (it.type === 'mind' || it.type === 'frame' ? 1 : undefined) })} />}
      {it.type === 'image' && !it.doodle && <ColorRow editor={editor} label="Обводка"
        colors={STRONG_COLORS} none current={it.sc ?? 'none'} opacity={!it.sc || it.sc === 'none' ? 0 : it.so ?? 1}
        onColor={sc => set({ sc, ...(it.so === 0 && sc !== 'none' && { so: undefined }) })}
        onOpacity={so => set({ so, ...((!it.sc || it.sc === 'none') && so !== 0 && { sc: 'graphite' }) })}
        penWidth={<WidthSlider editor={editor} label="Толщина обводки, px" value={it.sw ?? 2}
          change={sw => set({ sw, ...((!it.sc || it.sc === 'none') && { sc: 'graphite', so: undefined }) })} />} />}
      {canStroke && <ColorRow editor={editor} label="Обводка" colors={Object.fromEntries(it.type === 'mind' ? MIND_STROKES : STRONG_SWATCHES)} none
        current={stroke === 'ink' ? 'graphite' : stroke} opacity={stroke === 'none' ? 0 : it.so ?? 1}
        onColor={(c) => set({ sc: c === 'gray' && it.type !== 'mind' ? undefined : c, ...(it.sc === 'none' && c !== 'none' && { so: undefined }) })}
        onOpacity={(v) => set(it.type === 'mind' ? mindStrokeOpacityPatch(it, get, v ?? 1) : { so: v, ...(it.sc === 'none' && v !== 0 && { sc: undefined }) })} />}
      {own && <ColorRow editor={editor} label="Цвет" colors={own} current={it.type === 'icon' && (!it.color || it.color === 'ink') ? 'graphite' : it.color ?? 'ink'} opacity={it.fo ?? 1} twoRows={it.type === 'ink'}
        penWidth={it.type === 'ink' && it.sharp ? <PenWidth editor={editor} lines={[it]} set={set} /> : undefined}
        onColor={(c) => set({ color: c })} onOpacity={(v) => set({ fo: v })} />}
      {it.type === 'ink' && it.sharp && (
        <LineOptions dash={!!it.inkDash}
          start={it.inkHeads === 'start' || it.inkHeads === 'both'}
          end={!!it.smartArrow || it.inkHeads === 'end' || it.inkHeads === 'both'}
          toggleDash={() => set({ inkDash: it.inkDash ? undefined : true })}
          heads={(start, end) => set({
            ...(it.smartArrow ? restyleLine(it, penWidth(it)) : {}),
            inkHeads: start && end ? 'both' : start ? 'start' : end ? 'end' : undefined,
          })} />
      )}
      {!canFill && !own && !texted && (
        <div className="params-group">
          <div className="params-label">{it.type === 'image' && !it.doodle ? 'Непрозрачность картинки' : 'Непрозрачность'}</div>
          <div className="params-opacity">
            <input type="range" min={0} max={100} value={Math.round((it.fo ?? 1) * 100)} onKeyDown={e => opacityKey(e, fo => set({ fo }))} aria-label={it.type === 'image' && !it.doodle ? 'Непрозрачность картинки, %' : 'Непрозрачность, %'} style={{ '--p': `${Math.round((it.fo ?? 1) * 100)}%` } as React.CSSProperties}
              onChange={(e) => set({ fo: Number(e.target.value) >= 100 ? undefined : Number(e.target.value) / 100 })} />
            <i>{Math.round((it.fo ?? 1) * 100)}%</i>
          </div>
        </div>
      )}
      {texted && (
        <div className="params-group">
          <div className="params-label">Текст</div>
          <div className="params-text">
            <span className="select-field"><select aria-label="Шрифт" value={it.ff ?? DEFAULT_FONT} onChange={(e) => text({ ff: e.target.value === DEFAULT_FONT ? undefined : e.target.value })}>
              {Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
            </select></span>
            <span className="select-field"><select aria-label="Размер" value={fs} onChange={(e) => text({ fs: Number(e.target.value) })}>
              {!FONT_SIZES.includes(fs) && <option hidden disabled value={fs}>{fs}</option>}
              {FONT_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select></span>
          </div>
          <div className="params-text">
            {toggle('bold', 'Жирный', bold, { fw: bold ? 500 : 700 })}
            {toggle('italic', 'Курсив', !!it.fi, { fi: it.fi ? undefined : true })}
            {toggle('underline', 'Подчёркнутый', !!it.fu, { fu: it.fu ? undefined : true })}
            {toggle('strike', 'Зачёркнутый', !!it.fx, { fx: it.fx ? undefined : true })}
            <span className="params-gap" />
            {toggle('align-left', 'По левому краю', align === 'left', { ta: 'left' })}
            {toggle('align-center', 'По центру', align === 'center', { ta: 'center' })}
            {toggle('align-right', 'По правому краю', align === 'right', { ta: 'right' })}
            <span className="params-gap" />
            {toggle('bulleted-list', 'Маркированный список', it.ls === 'bullet', { ls: it.ls === 'bullet' ? undefined : 'bullet' })}
            {toggle('numbered-list', 'Нумерованный список', it.ls === 'number', { ls: it.ls === 'number' ? undefined : 'number' })}
          </div>
        </div>
      )}
      {texted && <ColorRow editor={editor} label="Цвет текста" colors={Object.fromEntries(STRONG_SWATCHES)}
        current={!it.tc || it.tc === 'ink' || it.tc === 'black' ? 'graphite' : it.tc} opacity={it.to ?? 1}
        onColor={(c) => set({ tc: c })} onOpacity={(v) => set({ to: v })} />}
      {(it.type === 'rect' || (it.type === 'polygon' && it.shape !== 'cloud')) && (
        <div className="params-group params-inline params-geometry">
          {corners !== undefined && <>
              <div className="params-label">{countLabel}</div>
              <NumberField smart={editor.tool === 'smart'} label={countLabel} min={3} max={MAX_CORNERS} value={corners}
                onChange={value => set({ corners: Math.round(value) })} />
          </>}
          <div className="params-label">Скругление</div>
          <NumberField smart={editor.tool === 'smart'} label="Скругление углов" min={0} max={200} unit="px" value={it.rad ?? (it.type === 'rect' ? 8 : it.shape === 'star' ? starRound(it) : 0)}
            onChange={rad => set({ rad })} />
        </div>
      )}
    </>
  );
}
