import { linkFrozen, toggleLinkFreeze } from './freezeTextLink';
import { changeLinkAddress, instanceLinkAt, normalUrl } from './textLink';
import { useEscape } from '../ui/useEscape';
import { MONTH_NAMES, readMonth, switchMonth } from '../model/calendar';
import { currentLocale, interfaceText } from '../i18n/english';
import { offlineApp } from '../offline';
import { opacityKey } from '../editor/opacity';
import { canUnframe, frameFormatOptions, membersOf } from '../editor/frames';
import { DASH_MAX, dashValue } from './dashPattern';
import type { DashPattern } from '../model/types';
import { NumberField } from '../ui/NumberField';
import { LineSpacing } from './LineSpacing';
import { device } from '../device';
import { parameters as itemParameters, sharedGroups, sharedValue, type ParamGroup } from './sharedParams';
import { geometryControl } from './shapeGeometry';
import { similarLinkIds, similarShapeIds } from './selectSimilar';
import { penWidth, restyleLine, withLineStyle, withPenWidth } from '../labs/paths';
import { chooseTip, hasTip, inkEndPatch, inkLineEnds, linkHeads, tipPercent, tipTypes, type LineEnds, type TipSide } from './lineTips';
import { WidthSlider } from '../ui/PenWidth';
import { firstInstance } from '../model/components';
import { FRAME_RADIUS, frameFillPatch, frameStrokeKey, frameStrokeOpacity, frameStrokePatch } from '../model/frame';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Editor } from '../editor/editor';
import { downloadCsv } from './exportCsv';
import { styleActions } from '../editor/styleClipboard';
import type { Point } from '../canvas/geometry';
import { boxOf, hugsContents, instanceBounds, linkShape, center, hitItem, cornerCount, changeCornerCount, MAX_CORNERS, starRound } from '../canvas/geometry';
import type { TextLink } from '../model/textLinks';
import { linkRectAt } from '../canvas/renderer';
import { alignOf, roundTenth, isOrdinaryFrame, isShape, itemWeight, DEFAULTS, EDITABLE, FILLS, fillable, ICON_COLORS, INK_COLORS, CARD_SWATCHES, STICKY_SWATCHES, STRONG_COLORS, STRONG_SWATCHES, type Item, type LinkStyle } from '../model/types';
import { naturalTextSize, fitHeight, DEFAULT_FONT, FONTS } from '../canvas/text';
import { FontSizeDrop } from '../ui/FormatDrop';
import { PanelIcon, type PanelIconName } from '../ui/PanelIcon';
import { MIND_FILLS, alignMindLeft, mindLeftEdge, fillOpacity, displayedMindFill, mindWays } from '../model/mind';
import { standaloneText, textContrastOn, textPalette } from './textContrast';
import { useDarkTheme } from './theme';
import { swatchStyle, textSwatch } from '../ui/ColorChoices';
import { todoSwatches, LIGHT_SWATCHES, paddingLimit, textInsets } from '../model/types';
import { ColorPicker } from '../ui/ColorPicker';
import { useFloatingPicker } from '../ui/useFloatingPicker';
import { BoardVisibilityRows } from '../ui/BoardMenu';
import { Switch } from '../ui/Switch';
import { resizeGroup, setGroupResize } from './multi';
import { insideInstance } from './groups';
import { copyItemLink, openUrl } from './itemLink';
import { richPickedPart } from './RichEditor';
import { selectedTextAnchor } from './docLinks';
import { insertLineText, moveMindInserts } from './linkJoint';
import { withCellFormats } from '../model/table';
import { tablePaint, withGridStyle } from './tableGrid';
import { TableSize } from './TableSize';
import { requestWebObject } from './embed';
import { canConvertFlowchart, convertFlowchart } from './flowchart';
import { isLocked, labOn } from './labs';
import { chartsAsImages } from './presentation';
import { chartColumns, chartKinds, initialColumns } from './tableChart';
import { chartWarning } from './drawTableChart';
import { TableChartDialog } from './TableChartDialog';
import { shadowSettings, SHADOW_LIMIT } from './shapeShadow';
import { zoomToItems } from './zoomKeys';
import { attachPageSwipe, holdMenu } from './pageSwipe';
import { TL_FONTS, TL_STEPS, tlLeast } from '../canvas/timeline';
import { hasTidyButton, startTidy } from './tidy';
import { startComment } from './comments';
import { PAGE_RATIOS, PAPER_FORMATS } from './docFormats';
import { setPageFormat } from './docObjects';

/** Where the menu opened (on the screen and the board; the panel, from its button), what it's for, and
 *  whether it shows the picked item's parameters in place of its rows. */
interface Open { sampleId?: string; part?: TextLink & { itemId: string }; x: number; y: number; w: Point; commentAt?: Point; unlockId?: string; beforePick?: { items: Set<string>; comments: Set<string> }; url: string | null; board: boolean; params: boolean; link?: string; from?: DOMRect; trigger?: HTMLButtonElement; textAnchor?: string }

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

/** The closed component is edited at its first instance. Copies lead back to it. */
export function componentActionFor(source: Item | undefined, instanceId: string, items: Item[]) {
  const first = !!source && firstInstance(source, items)?.id === instanceId;
  return { first, label: first && source?.stowed ? 'Редактировать компонент' : 'Перейти к компоненту' };
}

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

type PopupPosition = { left: number; top: number } | null;

/** Both parameter windows move by their top grip, independently of their anchors. */
function ParamsGrip({ placed }: { placed: React.MutableRefObject<PopupPosition> }) {
  const offset = useRef({ x: 0, y: 0 });
  return <div className="params-grip" aria-hidden="true"
    onPointerDown={e => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      const r = e.currentTarget.parentElement!.getBoundingClientRect();
      offset.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId) || !e.isPrimary) return;
      const el = e.currentTarget.parentElement!;
      const left = Math.max(8, Math.min(innerWidth - 8 - el.offsetWidth, e.clientX - offset.current.x));
      const top = Math.max(8, Math.min(innerHeight - 8 - el.offsetHeight, e.clientY - offset.current.y));
      placed.current = { left, top };
      el.style.left = left + 'px';
      el.style.top = top + 'px';
    }} />;
}

/**
 * "Меню по правому клику": a right click on the board opens a menu there, as the board menu looks.
 * Right-click paste uses the pointer position. The panel menu uses the usual paste offset.
 * Esc, a press elsewhere or a scroll closes it.
 */
export function ContextMenu({ editor, onAI }: { editor: Editor; onAI?: () => void }) {
  const [chartId, setChartId] = useState<string>();
  const [at, setAt] = useState<Open | null>(null);
  useEscape(!!at, () => setAt(null));
  const ref = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  opened.current = !!at;
  useEffect(() => { setMenuShown(!!at?.from); }, [at]);
  // Keep the initial geometry popup position or the user's drag position until the next opening.
  const placed = useRef<PopupPosition>(null);

  useEffect(() => {
    // On the window: the editor gets its canvas after this has run.
    const open = (e: MouseEvent) => {
      const canvas = editor.canvas;
      if (!canvas || e.target !== canvas) return;
      const menu = labOn('contextMenu');
      if (!menu && labOn('lockIcon')) return;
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
      const direct = hitItem(editor.shown(), w, editor.cam.z);
      const linkedCopy = instanceLinkAt(editor, direct, w);
      const hit = linkedCopy ?? direct;
      // Only a direct context click can release a hidden lock, even with regular menus disabled.
      const owner = hit?.host && !isLocked(hit) ? editor.board.get(hit.host) : hit ?? undefined;
      const unlockId = !labOn('lockIcon') && isLocked(owner) ? owner?.id : undefined;
      if (!menu && !unlockId) return;
      // The same visible connector as a normal click opens its own menu.
      const link = unlockId || linkedCopy ? null : editor.linkAt(w, hit);
      // Lasso starts with the selection from before the right click, including comments.
      const siblings = insideInstance(hit?.host, editor.selection, id => editor.board.get(id));
      const id = link?.id ?? unlockId ?? linkedCopy?.id ?? (hit ? (hit.host && !siblings && !editor.selection.has(hit.id) ? hit.host : hit.id) : null);
      const beforePick = id && (!editor.selection.has(id) || (linkedCopy && editor.selection.size > 1))
        ? { items: editor.selection, comments: editor.selectedComments }
        : undefined;
      if (id && beforePick) editor.setSelection([id], !linkedCopy);
      editor.stopEditing();
      placed.current = null;
      if (link) {
        setAt({ x: e.clientX, y: e.clientY, w, beforePick, url: null, board: false, params: false, link: link.id });
        return;
      }
      // On nothing, with something picked: the menu's for that, wherever it's pressed.
      const picked = editor.selectedItems();
      if (!id && !picked.length && editor.selectedLinks().length) {
        setAt({ x: e.clientX, y: e.clientY, w, url: null, board: false, params: false, link: editor.selectedLinks()[0].id });
        return;
      }
      // On a link (in text, or the item's own): the way to it first.
      const own = id ? hit : picked.length === 1 ? picked[0] : undefined;
      const rect = hit?.links?.length ? linkRectAt(w, hit.id) : null;
      const range = rect && hit?.links?.[rect.index];
      const part = range ? { ...range, itemId: rect.itemId } : undefined;
      const frozen = linkFrozen(part ? part.frozen : own?.urlFrozen);
      const url = labOn('textLink') && !frozen ? part?.url ?? own?.url ?? null : null;
      setAt({ x: e.clientX, y: e.clientY, w, part, beforePick, unlockId, sampleId: hit?.id, commentAt: !id && picked.length ? center(picked[0]) : undefined, url, board: !id && !picked.length, params: false });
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
      const part = it?.type === 'page' && typing === it.id && labOn('docLinks') ? richPickedPart(it.id) : null;
      setAt({ x: button.left + button.width / 2, y: from.top, w, url: labOn('textLink') && !linkFrozen(it?.urlFrozen) && editor.selection.size === 1 ? it?.url ?? null : null, board: false, params: e.type === 'planx:item-params', link: link?.id, from, trigger,
        textAnchor: part ? selectedTextAnchor(part) : undefined });
    };
    window.addEventListener('contextmenu', open);
    window.addEventListener('planx:item-menu', fromPanel);
    window.addEventListener('planx:item-params', fromPanel);
    const unswipe = attachPageSwipe(editor);
    return () => {
      window.removeEventListener('contextmenu', open);
      window.removeEventListener('planx:item-menu', fromPanel);
      window.removeEventListener('planx:item-params', fromPanel);
      unswipe();
    };
  }, [editor]);

  useEffect(() => {
    if (!at) return;
    // (A press on its button is left to the button.)
    const away = (e: Event) => {
      if (ref.current?.contains(e.target as Node) || (e.target as Element).closest?.('.item-menu')) return;
      // Commit the draft before removing the input, which would skip its blur handler.
      ref.current?.querySelector<HTMLInputElement>('.params-spacing input:focus')?.blur();
      setAt(null);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('wheel', away, true); };
  }, [at]);

  // Kept on the screen: where it would run off the right, it opens to the left of the pointer; off
  // the bottom, it moves up to the window's edge.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !at) return;
    const place = () => {
      if (placed.current) {
        // Keep expanded formats within the viewport.
        el.style.left = Math.max(8, Math.min(placed.current.left, innerWidth - el.offsetWidth - 8)) + 'px';
        el.style.top = Math.max(8, Math.min(placed.current.top, innerHeight - el.offsetHeight - 8)) + 'px';
        return;
      }
      const trigger = at.trigger ?? (at.params ? document.querySelector<HTMLElement>('.bar.panel .item-menu') : null);
      const button = trigger?.getBoundingClientRect();
      const from = (button?.width ? trigger?.closest('.more-pop, .bar, .tfmt')?.getBoundingClientRect() : undefined) ?? at.from;
      if (at.params && besideSelection(editor, el, from)) {
        // Frame formats and polygon controls change the selection bounds under the pointer.
        if (el.querySelector('.frame-format-toggle, .params-count')) {
          placed.current = { left: parseFloat(el.style.left), top: parseFloat(el.style.top) };
        }
        return;
      }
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

  if (chartId) return <TableChartDialog editor={editor} id={chartId} close={() => setChartId(undefined)} />;
  if (!at) return null;
  // Rising, opened above its button.
  const comes = at.from && rising(at.from) ? { '--in-y': '8px' } as React.CSSProperties : undefined;
  const gripBar = <ParamsGrip placed={placed} />;
  const run = (fn: () => void) => () => { fn(); setAt(null); };
  const shortcuts: Record<string, string> = {
    'Лассо': 'L',
    'Комментарий': 'C',
    'Убрать фрейм': device.apple ? '⇧⌘G' : 'Ctrl+Shift+G',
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
  const aiLabel = 'Использовать AI';
  const row = (label: string, fn: () => void, disabled = false) => (
    <div className="menu-item">
      <button className={`menu-row ${label === 'Удалить' ? 'danger' : ''}`} role="menuitem" disabled={disabled} onClick={fn}>
        <span>{label === aiLabel
          ? <>{interfaceText(label).replace(/AI$/, '')}<span className="menu-ai">AI</span></>
          : label}</span>
        {!offlineApp && shortcuts[label] && <kbd className="menu-shortcut" aria-hidden="true" data-keys={shortcuts[label]} />}
      </button>
    </div>
  );
  const lasso = labOn('lasso') && row('Лассо', run(() => {
    const before = at.beforePick;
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
  const ai = onAI && editor.selection.size > 0 && row(aiLabel, run(onAI));
  const copy = row('Копировать', run(() => editor.copy()));
  const one = editor.selection.size === 1 ? editor.selectedItems()[0] : undefined;
  const target = at.part ? editor.board.get(at.part.itemId) : one;
  const editLabel = labOn('textLink') && labOn('linkAddress') && target && (at.part || target.url)
    && EDITABLE.includes(target.type) && target.type !== 'table' && !target.todo && !target.nt && !target.form
    && !target.poll && !target.webObject && !target.opinion && !isLocked(target) && !isLocked(target.host ? editor.board.get(target.host) : undefined)
    ? row('Редактировать текст', run(() => editor.startEditing(target.id, target.type === 'task' && at.part ? 0 : null, at.part ?? 'all')))
    : null;
  const linkMenu = !!at.url || !!editLabel;
  const copyFirst = !!ai && !linkMenu && !labOn('comments');
  const parameters = <>
    {row('Параметры', () => setAt({ ...at, params: true }))}
    <div className="menu-line" />
  </>;
  const link = at.link ? editor.board.getLink(at.link) : undefined;
  // A right click can select an entire group. Use the member under the pointer as the sample.
  const sample = at.sampleId ? editor.board.get(at.sampleId) : one;
  const similar = at.params || !labOn('selectSimilar') ? []
    : link ? similarLinkIds(link, editor.shownLinks(), id => editor.board.get(id))
    : sample ? similarShapeIds(sample, editor.shown()) : [];
  const selectSimilar = similar.length > 1 && row(interfaceText('Выбрать подобное'), run(() => editor.setSelection(similar, false)));
  if (link) {
    const insert = labOn('linkJoint') && editor.selection.size === 1;
    const remove = row(link.mind ? 'Восстановить ветку' : 'Удалить', run(() => editor.deleteSelection()), link.mindVirtual);
    return (
      <div ref={ref} className={`board-menu context-menu ${at.params ? 'params-pop' : 'plain'}`} role={at.params ? 'dialog' : 'menu'} aria-label={at.params ? 'Параметры линии' : 'Линия'} style={comes}
        onContextMenu={(e) => e.preventDefault()}>
        {at.params ? <>{gripBar}<div className="params-body"><LinkParamList editor={editor} ids={editor.selectedLinks().map((l) => l.id)} /></div></> : <>
          {parameters}
          {selectSimilar}
          {insert ? <>
            {row('Вставить текст', run(() => insertLineText(editor, link)))}
            {row('Вставить объект', run(() => { editor.pickForLink = link.id; editor.requestRender(); }))}
          </> : paste || copyStyle || remove}
          {ai}
          {insert && <>
            {lasso}
            <div className="menu-line" />
            {paste}
          </>}
          {(insert || paste) && copyStyle}
          {pasteStyle}
          {!insert && lasso}
          {(link.mind || insert || paste || copyStyle) && remove}
        </>}
      </div>
    );
  }
  const unlock = at.unlockId && !labOn('lockIcon') && row('Разблокировать', run(() => {
    const locked = editor.selectedItems().filter(isLocked);
    if (!locked.some(item => item.id === at.unlockId)) return;
    editor.board.transact(() => locked.forEach(item => editor.board.update(item.id, { lock: undefined })));
  }));
  if (unlock && !labOn('contextMenu')) return (
    <div ref={ref} className="board-menu context-menu plain" role="menu">{unlock}</div>
  );
  const group = resizeGroup(editor);
  const params = group ? [] : paramItems(editor);
  // An instance picked (or something in one): its component brought out in its place.
  const inOne = one?.host ? editor.board.get(one.host) : one, editInst = inOne?.inst && !inOne.inst.startsWith('@') ? inOne.id : null;
  const tidy = labOn('tidy') && editor.selection.size > 1 && !hasTidyButton(editor, editor.selectedItems(), labOn('align'));
  // A component picked (itself, being changed, or something in it), or its first instance (the one it
  // turned into, standing for it on the board; not the others), it not yet one of the board's objects
  // ("Объекты").
  const all = editor.board.list(), main = inOne?.inst ? all.find((c) => c.id === inOne.inst && c.comp) : undefined;
  const action = editInst && main && !main.obj && componentActionFor(main, editInst, all);
  // A measured height alone isn't a user edit. Don't offer a whole-copy reset on a child.
  const canResetCopy = action && one?.id === editInst && !isLocked(one)
    && all.some(i => i.host === editInst && i.ovr?.some(k => k !== 'h'));
  const snug = one?.comp && one.air && !one.fold ? instanceBounds({ ...one, air: undefined }, all) : null;
  const canFit = one && snug && (Math.abs(snug.x - one.x) > 0.5 || Math.abs(snug.y - one.y) > 0.5
    || Math.abs(snug.w - one.w) > 0.5 || Math.abs(snug.h - one.h) > 0.5);
  const comp = one?.comp ? one : action && action.first ? main : one && all.find((f) => f.comp && !f.stowed && f.members?.includes(one.id));
  const toObjects = labOn('objects') && comp && !comp.obj ? comp : null;
  if (at.params && (group || params.length)) {
    return (
      <div ref={ref} className="board-menu context-menu params-pop" role="dialog" aria-label="Параметры" style={comes} onContextMenu={(e) => e.preventDefault()}>
        {gripBar}
        <div className="params-body">{group ? (
          <div className="params-list">
            <div className="params-title">{interfaceText('Группа')}</div>
            <div className="menu-item">
              <button className="menu-row" role="switch" aria-checked={group.on}
                onClick={() => setGroupResize(editor, group.id, !group.on)}>
                <span>{interfaceText('Изменять размер всей группы')}</span><Switch on={group.on} decorative />
              </button>
            </div>
          </div>
        ) : <ParamsList editor={editor} items={params} part={at.part} />}</div>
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
        {(group || params.length > 0) && parameters}
        {selectSimilar}
        {copyFirst && <>{copy}{ai}<div className="menu-line" /></>}
        {linkMenu && <>
          {at.url && row('Перейти по ссылке', run(() => openUrl(editor, at.url!, one)))}
          {editLabel}
          {ai}
          <div className="menu-line" />
        </>}
        {labOn('comments') && <>
          {row('Комментарий', run(() => startComment(at.commentAt ?? at.w, editor.selectedItems()[0])))}
          {!linkMenu && ai}
          <div className="menu-line" />
        </>}
        {ai && lasso}
        {unlock}
        {/* A frame or a component (not a timeline, kanban or instance: theirs is named elsewhere): its title typed in at once. */}
        {/* (An instance: its component's name, without going into changing it.) */}
        {one?.type === 'frame' && !one.tl && !one.kb && !one.inst?.startsWith('@') && row('Переименовать', run(() => editor.startEditing(one.id, null, 'all')))}
        {one && canUnframe(one) && membersOf(editor.board, one, all).length > 0 && row('Убрать фрейм', run(() => editor.unframe()))}
        {/* «Документ» (src/labs): its name over it, as a title over a kanban (no icon, grey), typed in at once;
            one there already, typed in again. */}
        {one?.type === 'page' && labOn('docPage') && row('Название документа', run(() => editor.editItemTitle(one.id, interfaceText('Документ'))))}
        {one?.type === 'table' && !one.calendar && !one.inDoc && row('Заголовок', run(() => editor.editItemTitle(one.id, interfaceText('Таблица'))))}
        {one && !editor.looking && canConvertFlowchart(one) &&
          row(interfaceText('Преобразовать в объекты'), run(() => void convertFlowchart(editor, one)))}
        {one?.type === 'table' && labOn('tableChart') && initialColumns(chartColumns(one)) &&
          row('Конвертация в график', run(() => setChartId(one.id)))}
        {one?.chart?.source && labOn('tableChart') && editor.board.get(one.chart.source) && !isLocked(one) &&
          row('Изменить график', run(() => setChartId(one.id)))}
        {one?.type === 'table' && !one.calendar && labOn('csvExport') && row('Экспорт в CSV', run(() => downloadCsv(editor, one)))}
        {one?.code && labOn('codeBlock') && row('Заголовок', run(() => editor.editItemTitle(one.id, interfaceText('Код'))))}
        {/* «Ссылка на объект» (src/labs/itemLink.ts): a link to it, to put in a text. */}
        {one && labOn('itemLinks') && row(at.textAnchor ? 'Ссылка на текст' : 'Ссылка на объект', run(() => void copyItemLink(one, at.textAnchor)))}
        {!ai && lasso}
        {!copyFirst && copy}
        {paste}
        {copyStyle}
        {pasteStyle}
        {/* (Not for a component or an instance of one picked alone: it's one already, as on the panel.) */}
        {editor.canMakeComponent() && row('Сделать компонентом', run(() => editor.makeComponent()))}
        {editInst && action && row(action.label, run(() => editor.goToComponent(editInst)))}
        {editInst && canResetCopy && row('Сбросить изменения', run(() => editor.resetCopy(editInst)))}
        {one && canFit && row('Ограничить по содержимому', run(() => editor.fitComponent(one.id)))}
        {toObjects && row('Добавить в объекты', run(() => editor.askObject(toObjects.id)))}
        {tidy && row('Авторасположение', run(() => { startTidy(editor); editor.requestRender(); }))}
        {/* Keep a way to recover objects hidden on older boards. */}
        {labOn('hideItem') && editor.selectedItems().some(i => i.hid) &&
          row('Показать объект', run(() => editor.setHidden(false)))}
        <div className="menu-line" />
        {row('Удалить', run(() => editor.deleteSelection()))}
      </>}
    </div>
  );
}

/** Sample used in the button that clears both endings. */
function TipPreview({ start, end, startTip, endTip, tipScale }: ReturnType<typeof linkHeads>) {
  const scale = Math.sqrt(tipPercent(tipScale) / 100);
  const marker = (kind: typeof endTip) => {
    switch (kind) {
      case 'dot':
      case 'ring': return <circle cx="3" cy="0" r="2.5" strokeWidth={kind === 'ring' ? 1 / scale : 1} fill={kind === 'dot' ? 'currentColor' : 'none'} />;
      case 'bar': return <path d="M0 -3V3" strokeWidth={1 / scale} />;
      case 'triangle': return <path d="M0 0L5 -3V3Z" fill="currentColor" />;
      default: return <path d="M4 -3L0 0L4 3" />;
    }
  };
  return (
    <svg className="tip-preview" aria-hidden="true" viewBox="0 0 36 12" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <line x1={start && startTip === 'ring' ? 1 + 5.5 * scale : 1} y1="6"
        x2={end && endTip === 'ring' ? 35 - 5.5 * scale : 35} y2="6" />
      {start && <g transform={`translate(1 6) scale(${scale})`}>{marker(startTip)}</g>}
      {end && <g transform={`translate(35 6) scale(${-scale} ${scale})`}>{marker(endTip)}</g>}
    </svg>
  );
}

const tipLabels = { start: 'Начало линии', end: 'Конец линии' };

/** A line's parameters: its colour (any too) and opacity, dashed or not, its arrowheads, the way it runs. */
function SharedFilter({ active, onChange }: { active: boolean; onChange: (next: boolean) => void }) {
  return <button type="button" className="params-shared" aria-pressed={active}
    onClick={() => onChange(!active)}>Совпадающие</button>;
}

function LinkParamList({ editor, ids }: { editor: Editor; ids: string[] }) {
  // Links already open with all selected lines editable together.
  const [shared, setShared] = useState(true);
  if (ids.length < 2 || !labOn('sharedParams')) return <LinkParams editor={editor} ids={ids} />;
  return <>
    <SharedFilter active={shared} onChange={setShared} />
    {shared ? <LinkParams editor={editor} ids={ids} /> : ids.map((id, i) =>
      <LinkParams key={id} editor={editor} ids={[id]} index={i + 1} />)}
  </>;
}

export function LinkParams({ editor, ids, index }: { editor: Editor; ids: string[]; index?: number }) {
  const [, redraw] = useState(0);
  // While open, the links are drawn in their colours, not the selection's blue.
  useLayoutEffect(() => {
    editor.linkParamsOpen = true;
    editor.requestRender();
    return () => { editor.linkParamsOpen = false; editor.requestRender(); };
  }, [editor]);
  // Several picked: shown as the first is, set on all of them.
  const links = ids.map((id) => editor.board.getLink(id)).filter((l): l is NonNullable<typeof l> => !!l), l = links[0];
  if (!l) return null;
  const edit = (change: (link: typeof l) => void) => {
    editor.previewLinkStyle();
    editor.board.transact(() => links.forEach(change));
    redraw((n) => n + 1);
  };
  const set = (patch: Parameters<Editor['board']['updateLink']>[1]) =>
    edit(k => editor.board.updateLink(k.id, patch));
  const { start, end } = linkHeads(l);
  const heads = (s: boolean, e: boolean) => edit(k => {
    const existing = linkHeads(k);
    const a = s !== start ? s : existing.start, b = e !== end ? e : existing.end;
    editor.board.updateLink(k.id, { heads: a && b ? 'both' : a ? 'start' : b ? undefined : 'none' });
  });
  const styled = (style: LinkStyle | undefined) => edit(k => editor.board.setLinkStyle(k.id, style));
  const tips = labOn('lineTips');
  return (
    <div className="params-list">
      <div className="params-title">{links.length > 1 ? `Линии: ${links.length}` : 'Линия'}{index && ` ${index}`}</div>
      <ColorRow editor={editor} label="Цвет" colors={Object.fromEntries(STRONG_SWATCHES)}
        current={sharedValue(links, k => k.color === 'ink' ? 'graphite' : k.color ?? 'gray')} opacity={l.lo ?? 1}
        mixedOpacity={links.some(k => (k.lo ?? 1) !== (l.lo ?? 1))}
        onColor={c => edit(k => editor.board.updateLink(k.id, { color: c === 'gray' && !k.mind ? undefined : c }))} onOpacity={(v) => set({ lo: v })} />
      {/* How thick: from a hair to 8 px. */}
      <div className="params-group line-thickness">
        <div className="params-label">Толщина</div>
        <div className="params-opacity">
          <input type="range" min={0.5} max={8} step={0.5} value={l.lw ?? 1.7} aria-label="Толщина линии, px" style={{ '--p': `${(((l.lw ?? 1.7) - 0.5) / 7.5) * 100}%` } as React.CSSProperties}
            onPointerDown={() => { editor.beginChange(); window.addEventListener('pointerup', () => editor.endChange(), { once: true }); }}
            onChange={(e) => set({ lw: Number(e.target.value) })} />
          <i>{roundTenth(l.lw ?? 1.7).toLocaleString(currentLocale())} px</i>
        </div>
      </div>
      <LineStyleRow editor={editor} lines={links} style={l.style} styled={styled}
        editTips={change => edit(k => editor.board.updateLink(k.id, change(k)))} />
      <LineOptions editor={editor} lines={links} setPattern={set} dash={!!l.dash} start={start} end={end} heads={heads} customStart={tips && !!l.startTip} customEnd={tips && !!l.endTip}
        gaps={!l.noGaps} toggleGaps={links.some(k => k.mind) ? undefined : () => set({ noGaps: l.noGaps ? undefined : true })}
        toggleDash={() => set({ dash: l.dash ? undefined : true })} />
      {labOn('lineScale') && <div className="menu-item">
        <button className="menu-row" role="switch" aria-checked={!!l.scaleWithZoom}
          onClick={() => set({ scaleWithZoom: !l.scaleWithZoom })}>
          <span>Масштабирование</span><Switch on={!!l.scaleWithZoom} decorative />
        </button>
      </div>}
    </div>
  );
}

/** The same style picker and independent end controls for connectors and two-point lines. */
function LineStyleRow({ editor, lines, style, styled, editTips }: {
  editor: Editor; lines: LineEnds[]; style?: LinkStyle;
  styled: (style?: LinkStyle) => void;
  editTips: (change: (line: LineEnds) => LineEnds) => void;
}) {
  const [side, setSide] = useState<TipSide>('end');
  const tips = labOn('lineTips'), l = lines[0];
  const btn = (icon: PanelIconName, label: string, on: boolean, fn: () => void) => (
    <button className={`params-btn ${on ? 'on' : ''}`} aria-label={label} aria-pressed={on} onClick={fn}><PanelIcon name={icon} /></button>
  );
  const pickTip = (tip: LineEnds['endTip'], enabled: boolean) =>
    editTips(k => chooseTip(k, tip, side, enabled));
  return (
    <div className={tips ? 'params-group line-style-row' : 'params-group'}>
      <div>
        <div className="params-label">Вид</div>
        <div className="params-text">
          {btn('line-curve', 'Плавная', !style, () => styled(undefined))}
          {btn('line-arc', 'Дуга', style === 'arc', () => styled('arc'))}
          {btn('line-elbow', 'С прямыми углами', style === 'elbow', () => styled('elbow'))}
          {btn('line-straight', 'Прямая', style === 'straight', () => styled('straight'))}
        </div>
      </div>
      {tips && <div className="line-tips" data-side={side} role="group" aria-label={tipLabels[side]}>
        <div className="params-label tip-sides">
          <button aria-pressed={side === 'start'} onClick={() => setSide('start')}>Начало</button>
          <button type="button" className="tip-reset" aria-label="Убрать оба наконечника" title="Убрать оба наконечника"
            onClick={() => editTips(() => ({ heads: 'none', startTip: undefined, endTip: undefined }))}>
            <TipPreview {...linkHeads(l)} />
          </button>
          <button aria-pressed={side === 'end'} onClick={() => setSide('end')}>Конец</button>
        </div>
        <div className="params-text">
          {tipTypes.map(([type, icon, label]) => {
            const selected = lines.every(k => hasTip(k, type, side));
            return (
              <button key={icon} className={`params-btn ${selected ? 'on' : ''}`}
                aria-label={label} aria-pressed={selected} onClick={() => pickTip(type, !selected)}>
                <PanelIcon name={icon} />
              </button>
            );
          })}
          <TipSettings editor={editor} value={tipPercent(l.tipScale)}
            change={v => editTips(() => ({ tipScale: v === 100 ? undefined : v }))} />
        </div>
      </div>}
    </div>
  );
}

function LineOptions({ editor, lines, setPattern, dash, start, end, heads, toggleDash, gaps, toggleGaps, customStart, customEnd }: {
  editor: Editor; lines: DashPattern[]; setPattern: (patch: DashPattern) => void;
  dash: boolean; start: boolean; end: boolean; customStart?: boolean; customEnd?: boolean;
  gaps: boolean; toggleGaps?: () => void;
  heads: (start: boolean, end: boolean) => void; toggleDash: () => void;
}) {
  const field = (key: keyof DashPattern, label: string) => {
    const value = sharedValue(lines, line => dashValue(line, key));
    return <NumberField editor={editor} label={interfaceText(label)} hideSteps min={1} max={DASH_MAX}
      value={value ?? dashValue(lines[0], key)} mixed={value === undefined} onChange={n => setPattern({ [key]: n })} />;
  };
  return (
    <>
      <div className="menu-item dash-row">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={dash} onClick={toggleDash}>
          <span>Пунктир</span><Switch on={dash} />
        </button>
        {dash && labOn('dashPattern') && <>
          {field('dashLength', 'Длина штриха')}
          {field('dashGap', 'Длина промежутка')}
        </>}
      </div>
      {toggleGaps && <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={gaps} onClick={toggleGaps}>
          <span>Разрывы на пересечениях</span><Switch on={gaps} />
        </button>
      </div>}
      <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={start} onClick={() => heads(!start, end)}>
          <span>{customStart ? 'Наконечник в начале' : 'Стрелка в начале'}</span><Switch on={start} />
        </button>
      </div>
      <div className="menu-item">
        <button className="menu-row" role="menuitemcheckbox" aria-checked={end} onClick={() => heads(start, !end)}>
          <span>{customEnd ? 'Наконечник в конце' : 'Стрелка в конце'}</span><Switch on={end} />
        </button>
      </div>
    </>
  );
}

/** What each kind of item is called in the parameters' list. */
const NAMES: Partial<Record<Item['type'], string>> = {
  page: 'Документ', sticky: 'Заметка', text: 'Текст', rect: 'Прямоугольник', ellipse: 'Эллипс', polygon: 'Фигура', task: 'Задача', mind: 'Узел майнд-карты',
  formula: 'Формула', icon: 'Иконка', emoji: 'Эмодзи', ink: 'Рисунок', image: 'Картинка', frame: 'Фрейм', chart: 'График',
};

/** The items whose parameters the popup lists: the picked, an instance by what's in it. */
export function paramItems(editor: Editor): Item[] {
  const all = editor.board.list();
  return editor.selectedItems().flatMap((it) => (it.inst ? all.filter((c) => c.host === it.id) : [it])).filter(it => {
    if (it.type === 'chart') return !!it.chart && labOn('tableChart');
    return (NAMES[it.type] && (it.type !== 'frame' || fillable(it))) || it.tl || !!it.calendar || (it.type === 'table' && labOn('tableSize'));
  });
}

type Apply = (change: (item: Item) => void) => void;
type SetParam = (patch: Partial<Item> | ((it: Item) => Partial<Item>)) => void;

function LinkAddress({ address, part, page, set }: { address: string; part?: TextLink; page: boolean; set: SetParam }) {
  const [draft, setDraft] = useState(address);
  const url = normalUrl(draft, page);
  const canApply = !!url && url !== address && !/^(javascript|data|vbscript):/i.test(url);
  const save = () => {
    if (canApply) set(it => changeLinkAddress(it, part, address, url));
  };
  return (
    <div className="params-group">
      <div className="params-label">Адрес ссылки</div>
      <div className="params-link-address">
        <input className="input-compact" type="url" aria-label="Адрес ссылки" placeholder="Вставьте ссылку"
          value={draft} autoComplete="off" spellCheck={false} onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Escape') e.stopPropagation();
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) save();
          }} />
        <button className="btn primary" disabled={!canApply} onClick={save}>Применить</button>
      </div>
    </div>
  );
}

function CalendarParams({ editor, it, apply }: { editor: Editor; it: Item; apply: Apply }) {
  const { year, month } = readMonth(it.calendar!);
  const choose = (monthIndex?: number, yearStep = 0) => {
    const titles = editor.board.list().filter(h => h.hd && h.tie);
    editor.cells = [];
    editor.cellAnchor = null;
    editor.pickedLines = [];
    apply(item => {
      const before = readMonth(item.calendar!);
      const y = before.year + yearStep, m = monthIndex ?? before.month;
      if (y < 1000 || y > 9999 || (before.year === y && before.month === m)) return;
      const title = titles.find(h => h.tie === item.id);
      editor.board.update(item.id, switchMonth(item, y, m));
      if (title) editor.board.update(title.id, { text: MONTH_NAMES[m] });
    });
    editor.emit();
  };
  return <div className="params-group calendar-month">
    <div className="calendar-year">
      <button className="params-btn" aria-label="Предыдущий год" disabled={year <= 1000} onClick={() => choose(undefined, -1)}><PanelIcon name="chevron-left" /></button>
      <span aria-live="polite">{year}</span>
      <button className="params-btn" aria-label="Следующий год" disabled={year >= 9999} onClick={() => choose(undefined, 1)}><PanelIcon name="chevron-left" /></button>
    </div>
    <div className="doc-formats doc-ratios" role="group" aria-label="Месяц">
      {MONTH_NAMES.map((name, i) => <button key={name} className={`params-btn${month === i ? ' on' : ''}`}
        aria-pressed={month === i} onClick={() => choose(i)}>{name}</button>)}
    </div>
  </div>;
}

/** Each item's parameters, one after another under its name, a line between. */
function ParamsList({ editor, items, part }: { editor: Editor; items: Item[]; part?: Open['part'] }) {
  const [, redraw] = useState(0);
  // The list expands a card into editable parts, but the selection belongs to the whole card.
  useLayoutEffect(() => {
    const ids = editor.selectedItems().filter(it =>
      (it.type === 'image' && !it.doodle) || isShape(it) || isOrdinaryFrame(it)
      || it.type === 'sticky' || it.type === 'text' || (it.type === 'table' && !it.calendar && labOn('tableSize')) || editor.cardParts(it)
    ).map(it => it.id);
    if (!ids.length) return;
    ids.forEach(id => editor.paramsPreview.add(id));
    editor.requestRender();
    return () => {
      ids.forEach(id => editor.paramsPreview.delete(id));
      editor.requestRender();
    };
  }, [editor, editor.selection]);
  const [shared, setShared] = useState(false);
  const selected = editor.selectedItems();
  const canShare = labOn('sharedParams') && selected.length > 1;
  const together = canShare && shared;
  const get = (id: string) => editor.board.get(id);
  const groups = items.map(item => {
    const it = get(item.id) ?? item;
    const emoji = it.type === 'emoji' && it.host && editor.cardParts(get(it.host));
    return { targets: [it], keys: itemParameters(it, get, !!emoji) };
  });
  // A single selected instance may supply several controls, but is still one object.
  const parts = new Map<string, ParamGroup[]>();
  if (together) for (const group of groups) {
    const it = group.targets[0];
    const owner = it.host && editor.selection.has(it.host) ? it.host : it.id;
    if (!parts.has(owner)) parts.set(owner, []);
    parts.get(owner)!.push(group);
  }
  const rows = together ? sharedGroups(selected.map(it => parts.get(it.id) ?? [])) : groups;
  return (
    <div className="params-list">
      {canShare && <SharedFilter active={together} onChange={setShared} />}
      {together && <div className="params-title">{interfaceText('Объекты')} · {selected.length}</div>}
      {!rows.length && <div className="params-group params-label">Нет общих параметров</div>}
      {rows.map(({ targets, keys }, i) => {
        const now = targets[0];
        const range = part?.itemId === now.id ? now.links?.find(l => l.s === part.s && l.e === part.e) : undefined;
        const address = together ? undefined : part ? range?.url : now.url;
        const canFreeze = address && labOn('freezeTextLink');
        const frozen = !!(range ? range.frozen : now.urlFrozen);
        const apply: Apply = change => {
          editor.board.transact(() => {
            for (const target of targets) {
              const item = get(target.id);
              if (item) change(item);
            }
          });
          redraw(n => n + 1);
        };
        const set: SetParam = change => apply(item => {
          const patch = typeof change === 'function' ? change(item) : change;
          if (patch.mindLeftAlign && item.type === 'mind' && !item.parent) {
            const moves = alignMindLeft(item.id, editor.board.list(), patch.mindLeftAlign);
            editor.board.update(item.id, patch);
            moveMindInserts(editor, moves);
            moves.forEach((point, id) => editor.board.update(id, point));
          } else if ('color' in patch || 'fo' in patch || 'sc' in patch || 'so' in patch || 'sw' in patch || 'tc' in patch || 'to' in patch) {
            editor.updateAppearance(item, patch);
          } else editor.board.update(item.id, patch);
        });
        const text = (patch: Partial<Item>) => {
          if (targets.length > 1 || (now.type === 'text' && ('fs' in patch || 'lh' in patch))) {
            // The editor remeasures each text object after updating the selection.
            editor.setTextStyle(patch, targets);
            redraw(n => n + 1);
          } else set(restyle(now, patch));
        };
        const cells = keys.has('tableSize') && editor.selection.size === 1 && editor.selection.has(now.id) ? editor.cells : [];
        const snippet = now.text?.trim() ? ` «${now.text.trim().slice(0, 18)}${now.text.trim().length > 18 ? '…' : ''}»` : '';
        return (
          <div key={together ? `shared-${now.id}-${i}` : now.id} className="params-item">
            {i > 0 && <div className="menu-line" />}
            {!together && <div className="params-title">{now.opinion ? 'Мнение' : now.calendar ? 'Календарь' : now.type === 'table' ? (cells.length ? 'Выбранные ячейки' : 'Таблица') : now.webObject ? (now.webObject.kind === 'embed' ? 'Встраивание' : 'Текстовая диаграмма') : now.tl ? 'Таймлайн' : now.doodle ? 'Стикер' : NAMES[now.type]}{now.nm ? ` ${now.nm}` : ''}{now.tl || now.type === 'page' ? '' : snippet}</div>}
            {address && labOn('linkAddress') && (
              <LinkAddress key={address} address={address} part={range} page={now.type === 'page'} set={set} />
            )}
            {canFreeze && (
              <div className="menu-item">
                <button className="menu-row card-emoji-toggle" role="menuitemcheckbox" aria-checked={frozen}
                  onClick={() => set(item => toggleLinkFreeze(item, range))}>
                  <span>Заморозить ссылку</span><Switch on={frozen} />
                </button>
              </div>
            )}
            {now.webObject && !together && labOn(now.webObject.kind) && (
              <button className="menu-row" onClick={() => requestWebObject(editor, { kind: now.webObject!.kind, id: now.id })}>
                {interfaceText(now.webObject.kind === 'embed' ? 'Изменить адрес' : 'Изменить код')}
              </button>
            )}
            {keys.has('chartKind') ? <ChartParams editor={editor} targets={targets} apply={apply} /> :
            keys.has('tableSize') ? <>
              <TableColors editor={editor} targets={targets} cells={cells} apply={apply} />
              {!cells.length && <TableSize editor={editor} targets={targets} apply={apply} />}
            </> : now.opinion ? (
              <div className="menu-item">
                <button className="menu-row card-emoji-toggle" role="menuitemcheckbox" aria-checked={!!now.opinionAvatars}
                  onClick={() => set({ opinionAvatars: now.opinionAvatars ? undefined : true })}>
                  <span>Юзерпики</span><Switch on={!!now.opinionAvatars} />
                </button>
              </div>
            ) : now.calendar ? <CalendarParams editor={editor} it={now} apply={apply} /> :
            keys.has('format') && !keys.has('frame') ? <SheetFormats editor={editor} targets={targets} apply={apply} /> :
            <ItemParams editor={editor} targets={targets} keys={keys} set={set} text={text} apply={apply} />}
            {keys.has('cardEmoji') && (
              <div className="menu-item">
                <button className="menu-row card-emoji-toggle" role="menuitemcheckbox" aria-checked={!get(now.host!)?.hideCardEmoji}
                  onClick={() => {
                    const hide = get(now.host!)?.hideCardEmoji ? undefined : true;
                    apply(item => editor.board.update(item.host!, { hideCardEmoji: hide }));
                  }}>
                  <span>Показывать эмодзи</span><Switch on={!get(now.host!)?.hideCardEmoji} />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SheetFormats({ editor, targets, apply }: { editor: Editor; targets: Item[]; apply: Apply }) {
  const fits = new Map(targets.map(it => [it.id, isOrdinaryFrame(it) ? frameFormatOptions(editor.board, it) : null]));
  const option = (format: { label: string; w: number; h: number }, dimensions?: string) => {
    const { label, w, h } = format;
    const patches = new Map(targets.map(it => [it.id, fits.get(it.id)?.(format, !!dimensions)]));
    const disabled = targets.some(it => patches.get(it.id) === null);
    const active = targets.every(it => {
      const current = it.fold ?? it;
      return dimensions ? current.w === w && current.h === h : Math.abs(current.w * h - current.h * w) < 0.01;
    });
    return <button key={label} className={`params-btn${active ? ' on' : ''}`} aria-pressed={active}
      disabled={disabled} title={disabled ? 'Содержимое фрейма не помещается в этот формат' : undefined}
      data-format={label} onClick={() => apply(item => {
        const patch = patches.get(item.id);
        if (patch) editor.board.update(item.id, patch);
        else if (item.type === 'page') setPageFormat(editor.board, item, format);
      })}>
      {dimensions ? <>{label}<small>{dimensions}</small></> : <>
        <i aria-hidden="true" style={{ width: 22 * w / Math.max(w,h), height: 22 * h / Math.max(w,h) }} />
        {label}
      </>}
    </button>;
  };
  return <>
    <div className="params-group">
      <div className="params-label">Формат бумаги, мм</div>
      <div className="doc-formats" role="group" aria-label="Формат бумаги, мм">
        {PAPER_FORMATS.map(f => option(f, Math.round(f.mmW) + ' × ' + Math.round(f.mmH)))}
      </div>
    </div>
    <div className="params-group">
      <div className="params-label">Соотношение сторон</div>
      <div className="doc-formats doc-ratios" role="group" aria-label="Соотношение сторон">
        {PAGE_RATIOS.map(f => option(f))}
      </div>
    </div>
  </>;
}

/** How an item's text looks, set from the parameters: a text item measured again to fit (a copy in
 *  an instance keeping that height as its own, as typing does). */
function restyle(it: Item, patch: Partial<Item>): Partial<Item> {
  if (it.type !== 'text') return patch;
  if (it.autoWidth) return { ...patch, ...naturalTextSize({ ...it, ...patch }) };
  const h = fitHeight({ ...it, ...patch });
  return { ...patch, ...(h && { h }), ...(h && it.host && !it.ovr?.includes('h') && { ovr: [...(it.ovr ?? []), 'h'] }) };
}

function ParamsFontSize({ size: rawSize, onChange }: { size?: number; onChange: (size: number) => void }) {
  const { picking, setPicking, anchor, box, spot } = useFloatingPicker();
  const size = rawSize == null ? undefined : roundTenth(rawSize);
  const label = size?.toLocaleString(currentLocale()) ?? '—';
  return (
    <FontSizeDrop open={picking} value={size ?? 0} floating={{ box, spot }} onPick={fs => {
      onChange(fs);
      setPicking(false);
      anchor.current?.focus({ preventScroll: true });
    }}>
      <button ref={anchor} className="select-field params-size" aria-label={`${interfaceText('Размер')}: ${label}`}
        aria-haspopup="menu" aria-expanded={picking} onClick={() => setPicking(!picking)}>{label}</button>
    </FontSizeDrop>
  );
}

/** A colour row: the colours to pick from (the one now marked), any colour, and how see-through. */
export function ColorRow({ editor, label, colors, current, none, twoRows, penWidth, opacity, mixedOpacity, onColor, onOpacity }: {
  editor: Editor; label: string; colors: Record<string, string>; current: string | undefined; none?: boolean;
  twoRows?: boolean; penWidth?: React.ReactNode; opacity: number; mixedOpacity?: boolean; onColor: (c: string) => void; onOpacity: (v: number | undefined) => void;
}) {
  const { picking, setPicking, anchor: swatch, box, spot } = useFloatingPicker();
  const custom = current?.startsWith('#') && !colors[current] ? current : null, pct = Math.round(opacity * 100);
  return (
    <div className="params-group">
      <div className="params-label">{label}</div>
      <div className={`params-colors ${twoRows ? 'two-rows' : ''}`}>
        {Object.entries(colors).map(([k, v]) => (
          <button key={k} className={`sw ${k === 'none' ? 'none' : ''} ${current === k ? 'on' : ''}`} style={swatchStyle(v || 'var(--ink)')}
            aria-label={colors === textPalette && k === 'ink' ? interfaceText('Цвет текста: авто')
              : colors === textPalette && k === '#FFFFFF' ? interfaceText('Цвет текста: белый') : `${label}: ${k}`} onClick={() => onColor(k)} />
        ))}
        {none && <button className={`sw none ${current === 'none' ? 'on' : ''}`} aria-label={`${label}: нет`} onClick={() => onColor('none')} />}
        <button ref={swatch} className={`sw custom ${custom || picking ? 'on' : ''}`} style={custom ? swatchStyle(custom) : undefined} aria-label={`${label}: свой цвет`}
          onClick={() => setPicking(!picking)} />
      </div>
      {picking && <ColorPicker value={custom ?? (current && colors[current]?.startsWith('#') ? colors[current] : STRONG_COLORS.graphite)} onChange={onColor} onStart={() => editor.beginChange()} onEnd={() => editor.endChange()} at={spot} box={box} />}
      <div className={penWidth ? "pen-controls" : undefined}>
        <div className="params-opacity">
          {penWidth && <span>Прозрачность</span>}
          <input type="range" min={0} max={100} value={pct} onKeyDown={e => opacityKey(e, onOpacity)} aria-label={penWidth && label !== 'Обводка' ? 'Прозрачность, %' : `${label}: непрозрачность, %`} style={{ '--p': `${pct}%` } as React.CSSProperties}
            onPointerDown={() => { editor.beginChange(); window.addEventListener('pointerup', () => editor.endChange(), { once: true }); }}
            onChange={(e) => onOpacity(Number(e.target.value) >= 100 ? undefined : Number(e.target.value) / 100)} />
          {penWidth ? <span>{mixedOpacity ? '—' : `${pct}%`}</span> : <i>{mixedOpacity ? '—' : `${pct}%`}</i>}
        </div>
        {penWidth && <div className="params-opacity">{penWidth}</div>}
      </div>
    </div>
  );
}


function ChartParams({ editor, targets, apply }: { editor: Editor; targets: Item[]; apply: Apply }) {
  const current = sharedValue(targets, it => it.chart?.kind);
  const locked = (it: Item) => isLocked(it) || !!(it.host && isLocked(editor.board.get(it.host)));
  const blocked = targets.some(locked);
  return <div className="check-menu chart-kind" role="menu" aria-label={interfaceText('Тип графика')}>
    {chartKinds.map(([kind, , label]) => {
      const warning = kind === 'pie' || kind === 'radar'
        ? targets.map(it => it.chart && chartWarning({ ...it.chart, kind })).find(Boolean) : undefined;
      const checked = current === kind;
      return <div key={kind} className="menu-item" role="none">
        <button type="button" value={kind} className={`menu-row task-check${checked ? ' on' : ''}`} role="menuitemradio"
          aria-checked={checked} disabled={blocked || !!warning} title={warning} onClick={() => apply(it => {
            if (!it.chart || it.chart.kind === kind || locked(it)) return;
            // Keep the other series so switching back from a pie restores all of them.
            editor.board.update(it.id, { chart: { ...it.chart, kind } });
          })}>
          <span>{interfaceText(label)}</span>
          <PanelIcon name="check-m" style={checked ? undefined : { visibility: 'hidden' }} />
        </button>
      </div>;
    })}
  </div>;
}

const tableColors = [
  ['vertical', 'Вертикальные линии', STRONG_COLORS],
  ['horizontal', 'Горизонтальные линии', STRONG_COLORS],
  ['fill', 'Фон ячеек', Object.fromEntries(LIGHT_SWATCHES)],
] as const;

function TableColors({ editor, targets, cells, apply }: { editor: Editor; targets: Item[]; cells: number[]; apply: Apply }) {
  const locked = (it: Item) => isLocked(it) || !!(it.host && isLocked(editor.board.get(it.host)));
  return <fieldset className="table-colors" disabled={targets.some(locked)}>
    {tableColors.map(([axis, label, colors]) => {
      const { color, opacity, faintInk } = tablePaint(targets, cells, axis);
      const change = (value: { color: string; opacity?: number } | { opacity: number }) => apply(it => {
        if (it.type !== 'table' || it.calendar || locked(it)) return;
        const patch = axis === 'fill' ? withCellFormats(it, cells, 'color' in value
          ? { bg: value.color === 'none' ? undefined : value.color }
          : { bgo: value.opacity === 1 ? undefined : value.opacity }) : withGridStyle(it, cells, axis, value);
        editor.board.update(it.id, patch);
      });
      return <ColorRow key={axis} editor={editor} label={interfaceText(label)} colors={colors} none
        current={color === 'ink' ? 'graphite' : color} opacity={opacity ?? 1} mixedOpacity={opacity === undefined}
        onColor={color => change(faintInk ? { color, opacity: 1 } : { color })} onOpacity={value => change({ opacity: value ?? 1 })} />;
    })}
  </fieldset>;
}

const shadowFields = [
  ['shadowBlur', 'Размытие', 0],
  ['shadowX', 'Смещение по X', -SHADOW_LIMIT],
  ['shadowY', 'Смещение по Y', -SHADOW_LIMIT],
] as const;

function useParamsChild(editor: Editor, it?: Item) {
  const [open, setOpen] = useState(false);
  const link = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  const placed = useRef<PopupPosition>(null);
  const close = () => {
    setOpen(false);
    link.current?.focus({ preventScroll: true });
  };
  useEscape(open, close);
  useLayoutEffect(() => {
    const button = link.current, popup = box.current;
    if (!open || !button || !popup) return;
    // The parameters list scrolls. Keep the flyout in the same menu but outside its clip.
    if (typeof popup.showPopover === 'function') {
      popup.popover = 'manual';
      popup.showPopover();
    }
    const menu = button.closest('.params-pop, .palette-pop')!;
    placed.current = null;
    const place = () => {
      if (placed.current) return;
      const r = menu.getBoundingClientRect(), b = button.getBoundingClientRect(), gap = 8;
      const rail = document.querySelector('.tools')?.getBoundingClientRect();
      const minX = rail && rail.left < innerWidth / 2 ? rail.right + gap : gap;
      const maxX = rail && rail.left >= innerWidth / 2 ? rail.left - gap : innerWidth - gap;
      popup.style.width = '';
      const w = popup.offsetWidth;
      const left = r.right + gap + w > maxX && r.left - minX > maxX - r.right;
      let x = left ? r.left - gap - w : r.right + gap;
      // Keep the edited shape visible when the two panels cannot fit on the same side.
      let opposite = false;
      if (it) {
        const shape = boxOf(editor.board.get(it.id) ?? it);
        const origin = editor.canvas?.getBoundingClientRect().left ?? 0;
        const start = origin + editor.toScreen(shape).x, end = start + shape.w * editor.cam.z;
        opposite = x < end && x + w > start;
        if (opposite) x = left ? start - w - 24 : end + 24;
      }
      const stacked = x < minX || x + w > maxX;
      if (stacked) {
        // Leave a strip of the parent visible even if the shadow panel overlaps the shape.
        const edge = left ? r.right - 28 : r.left + 28;
        const available = left ? edge - minX : maxX - edge;
        if (available < w) popup.style.width = available + 'px';
        x = left ? Math.max(minX, edge - w) : edge;
      }
      const y = stacked ? r.top - 18 : opposite ? r.top : b.top - gap;
      popup.style.left = x + 'px';
      popup.style.top = Math.max(gap, Math.min(y, innerHeight - gap - popup.offsetHeight)) + 'px';
      popup.classList.toggle('leftward', left);
    };
    const away = (e: Event) => {
      if (!popup.contains(e.target as Node) && !button.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    place();
    popup.focus({ preventScroll: true });
    window.addEventListener('pointerdown', away, true);
    menu.addEventListener('scroll', away, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      menu.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', place);
    };
  }, [open, editor, it?.id]);
  return { open, setOpen, link, box, placed, close };
}

function TipSettings({ editor, value, change }: {
  editor: Editor; value: number; change: (v: number) => void;
}) {
  const { open, setOpen, link, box, placed, close } = useParamsChild(editor);
  const title = 'Настройки наконечника', label = 'Масштаб обоих наконечников';
  return (
    <div className="tip-settings">
      <button ref={link} className={`params-btn ${open ? 'on' : ''}`} title={title}
        aria-label={title} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <PanelIcon name="settings" />
      </button>
      {open && <div ref={box} className="board-menu context-menu params-child tip-pop" role="dialog" tabIndex={-1} aria-label={title} data-no-panel-drag>
        <ParamsGrip placed={placed} />
        <div className="shadow-header">
          <span>{title}</span>
          <button className="params-btn" aria-label="Закрыть" onClick={close}><PanelIcon name="cross" /></button>
        </div>
        <div className="params-group shadow-field">
          <div className="params-label">{label}</div>
          <div className="params-opacity">
            <input type="range" aria-label={label} min={50} max={200} value={value} aria-valuetext={value + '%'}
              style={{ '--p': `${(value - 50) * 100 / 150}%` } as React.CSSProperties}
              onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); editor.beginChange(); }}
              onLostPointerCapture={() => editor.endChange()} onChange={e => change(e.currentTarget.valueAsNumber)} />
            <NumberField editor={editor} label={label} min={50} max={200} unit="%" value={value} onChange={change} />
          </div>
        </div>
      </div>}
    </div>
  );
}

function ShadowControl({ editor, it, set }: { editor: Editor; it: Item; set: (patch: Partial<Item>) => void }) {
  const { open, setOpen, link, box, placed, close } = useParamsChild(editor, it);

  const values = shadowSettings(it);
  const change = (patch: Partial<Item>) => set({ shadow: true, ...patch });
  return (
    <>
      <div className="menu-row shadow-control">
        <button ref={link} className="shadow-link" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
          Тень
        </button>
        <button className="shadow-toggle" role="switch" aria-label="Тень" aria-checked={!!it.shadow}
          onClick={() => set({ shadow: it.shadow ? undefined : true })}>
          <Switch on={!!it.shadow} decorative />
        </button>
      </div>
      {open && (
        <div ref={box} className="board-menu context-menu params-child shadow-pop" role="dialog" tabIndex={-1} aria-label="Тень">
          <ParamsGrip placed={placed} />
          <div className="shadow-header">
            <span>Тень</span>
            <button className="params-btn" aria-label="Закрыть" onClick={close}><PanelIcon name="cross" /></button>
          </div>
          {shadowFields.map(([field, label, min]) => (
            <div className="params-group shadow-field" key={field}>
              <div className="params-label">{label}</div>
              <div className="params-opacity">
                <input type="range" aria-label={label} min={min} max={SHADOW_LIMIT} value={values[field]}
                  style={{ '--p': `${(values[field] - min) * 100 / (SHADOW_LIMIT - min)}%` } as React.CSSProperties}
                  onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); editor.beginChange(); }}
                  onLostPointerCapture={() => editor.endChange()} onChange={e => change({ [field]: e.currentTarget.valueAsNumber })} />
                <NumberField editor={editor} label={label} min={min} max={SHADOW_LIMIT} unit="px"
                  value={values[field]} onChange={v => change({ [field]: v })} />
              </div>
            </div>
          ))}
          <ColorRow editor={editor} label="Цвет тени" colors={STRONG_COLORS} current={values.shadowColor} opacity={values.shadowOpacity}
            onColor={shadowColor => change({ shadowColor })} onOpacity={v => change({ shadowOpacity: v ?? 1 })} />
        </div>
      )}
    </>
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
      {([['mns', 'Боковая полоса'], ['mnb', 'Бэкграунд'], ['hideMindColors', 'Цветные элементы']] as const).map(([key, label]) => {
        const offByDefault = key === 'hideMindColors';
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
const inkStart = (it: Item) => it.inkHeads === 'start' || it.inkHeads === 'both';
const inkEnd = (it: Item) => !!it.smartArrow || it.inkHeads === 'end' || it.inkHeads === 'both';
const strokeKey = (it: Item) => isOrdinaryFrame(it) ? frameStrokeKey(it) : it.sc ?? (it.type === 'image' ? 'none' : 'gray');
const strokeOpacity = (it: Item) => strokeKey(it) === 'none' ? 0 : isOrdinaryFrame(it) ? frameStrokeOpacity(it) : it.so ?? 1;
const strokeWidth = (it: Item) => it.sw ?? 2;
const radius = (it: Item) => it.rad ?? (isOrdinaryFrame(it) ? FRAME_RADIUS : it.type === 'rect' ? 8 : it.shape === 'star' ? starRound(it) : 0);

function ShapePadding({ editor, targets, set }: { editor: Editor; targets: Item[]; set: SetParam }) {
  const axes = [
    ['textPaddingX', 'По горизонтали', 'w', 'left', 'right'],
    ['textPaddingY', 'По вертикали', 'h', 'top', 'bottom'],
  ] as const;
  const custom = targets.some(t => t.textPaddingX != null || t.textPaddingY != null);
  const pads = targets.map(textInsets);
  return (
    <div className="params-group shape-padding" role="group" aria-label="Отступы текста">
      <div className="padding-heading">
        <span>Отступы текста</span>
        {custom && <button type="button" data-no-panel-drag onClick={() => set({ textPaddingX: undefined, textPaddingY: undefined })}>Сбросить</button>}
      </div>
      {axes.map(([key, label, size, a, b]) => {
        const read = (p: typeof pads[number]) => roundTenth((p[a] + p[b]) / 2);
        const value = sharedValue(pads, read);
        return <div key={key}>
          <div className="params-label">{label}</div>
          <NumberField editor={editor} label={label} unit="px" min={0} max={Math.min(...targets.map(t => paddingLimit(t[size])))}
            value={value ?? read(pads[0])} mixed={value === undefined} onChange={n => set({ [key]: n })} />
        </div>;
      })}
    </div>
  );
}

function ItemParams({ editor, targets, keys, set, text, apply }: ParamGroup & { editor: Editor; set: SetParam; text: (patch: Partial<Item>) => void; apply: Apply }) {
  const [tab, setTab] = useState<'color' | 'ways'>('color');
  const [formatsOpen, setFormatsOpen] = useState(false);
  const it = targets[0], get = (id: string) => editor.board.get(id);
  const same = <T,>(read: (item: Item) => T) => sharedValue(targets, read);
  const ordinary = targets.every(t => standaloneText(t, get));
  const dark = useDarkTheme();
  const adaptive = textContrastOn(dark) && ordinary;
  const canFill = keys.has('fill') || keys.has('iconFill'), texted = keys.has('text');
  const corners = keys.has('corners') || keys.has('rays') ? cornerCount(it) : undefined;
  const geometry = geometryControl(it);
  const frame = keys.has('frame'), rounding = keys.has('rounding'), shadow = keys.has('shadow');
  const presentation = frame && targets.every(t => t.slides?.length) && labOn('presentation');
  const slidePictures = presentation && targets.every(t => t.pptxSlidesAsImages);
  const chartPictures = presentation && (slidePictures || targets.every(chartsAsImages));
  const image = targets.every(t => t.type === 'image' && !t.doodle);
  const adaptToDark = image && targets.every(t => t.adaptToDark);
  const countLabel = keys.has('rays') ? 'Количество лучей' : 'Количество углов';
  const cardShape = targets.every(t => t.host && editor.cardParts(get(t.host))?.shape.id === t.id);
  const todo = targets.every(t => t.todo), sticky = targets.every(t => t.type === 'sticky'), mind = targets.every(t => t.type === 'mind');
  const fills = todo ? { ...Object.fromEntries(todoSwatches(LIGHT_SWATCHES)), none: 'transparent' } : cardShape ? Object.fromEntries(CARD_SWATCHES)
    : sticky ? Object.fromEntries(STICKY_SWATCHES) : it.hd ? ICON_COLORS : mind ? Object.fromEntries(MIND_FILLS)
    : targets.some(t => t.type === 'sticky') ? Object.fromEntries(LIGHT_SWATCHES) : FILLS;
  const fill = same(t => t.type === 'mind' ? displayedMindFill(t, get) : t.hd ? (t.color === 'ink' ? 'graphite' : t.color ?? 'blue') : t.color ?? (t.type === 'frame' ? 'gray' : undefined));
  const stroke = same(t => strokeKey(t) === 'ink' ? 'graphite' : strokeKey(t));
  const own = keys.has('color') ? targets.every(t => t.type === 'ink') ? INK_COLORS : ICON_COLORS : null;
  const italic = targets.every(t => t.fi), underline = targets.every(t => t.fu), strike = targets.every(t => t.fx);
  const list = same(t => t.ls);
  const fs = same(t => t.fs ?? DEFAULTS[t.type].fs ?? 16), face = same(t => t.ff ?? DEFAULT_FONT);
  const bold = targets.every(t => itemWeight(t) >= 600), align = same(alignOf);
  const configureMind = (patch: Partial<Item>) => {
    if (patch.mindLeftAlign) set(patch);
    else apply(t => editor.board.configureMind(t.id, patch));
  };
  // A timeline: its step, and the size of its months and day numbers (or growing as it's zoomed out).
  if (it.tl) return (
    <>
      <div className="params-group">
        <div className="params-label">Шаг</div>
        <div className="labs-seg" role="radiogroup" aria-label="Шаг">
          {TL_STEPS.map((k) => (
            <button key={k} role="radio" aria-checked={(it.ts ?? 1) === k} className={(it.ts ?? 1) === k ? 'on' : ''} onClick={() => apply(t => editor.setTimelineStep(t.id, k))}>{k}x</button>
          ))}
        </div>
      </div>
      <div className="params-group">
        <div className="params-label">Шрифт</div>
        <div className="labs-seg" role="radiogroup" aria-label="Шрифт">
          {TL_FONTS.map((k) => (
            <button key={k} role="radio" aria-checked={(it.tfs ?? 1) === k} className={(it.tfs ?? 1) === k ? 'on' : ''} onClick={() => set(t => ({ tfs: k === 1 ? undefined : k, h: Math.max(t.h, tlLeast(k)) }))}>{k}x</button>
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
  const root = keys.has('mind');
  if (root && tab === 'ways') return <><MindTabs tab={tab} setTab={setTab} /><MindWays it={it} set={configureMind} /></>;
  return (
    <>
      {root && <MindTabs tab={tab} setTab={setTab} />}
      {canFill && <ColorRow editor={editor} label={it.hd ? 'Цвет иконки' : 'Заливка'} colors={fills} none={mind} current={fill}
        opacity={fillOpacity(it)} mixedOpacity={same(fillOpacity) === undefined}
        onColor={c => apply(t => {
          if (isOrdinaryFrame(t)) editor.updateAppearance(t, frameFillPatch(t, c));
          else editor.setItemFill(t, c);
        })}
        onOpacity={v => set(t => ({ fo: v ?? (t.type === 'mind' || t.type === 'frame' ? 1 : undefined) }))} />}
      {keys.has('stroke') && <ColorRow editor={editor} label="Обводка" colors={todo ? Object.fromEntries(todoSwatches(STRONG_SWATCHES)) : STRONG_COLORS} none
        current={stroke} opacity={strokeOpacity(it)} mixedOpacity={same(strokeOpacity) === undefined}
        onColor={c => set(t => {
          if (isOrdinaryFrame(t)) return frameStrokePatch(t, c);
          if (t.type === 'image') return { sc: c, ...(t.so === 0 && c !== 'none' && { so: undefined }) };
          return { sc: c === 'gray' && t.type !== 'mind' ? undefined : c, ...(t.sc === 'none' && c !== 'none' && { so: undefined }) };
        })}
        onOpacity={v => set(t => ({ so: isOrdinaryFrame(t) ? v ?? 1 : v, ...(strokeKey(t) === 'none' && v !== 0 &&
          { sc: t.type === 'image' ? 'graphite' : isOrdinaryFrame(t) ? 'gray' : undefined }) }))}
        penWidth={keys.has('strokeWidth') && <WidthSlider editor={editor} label="Толщина обводки, px" value={strokeWidth(it)}
          mixed={same(strokeWidth) === undefined}
          change={sw => set(t => ({ sw, ...(strokeKey(t) === 'none' && { sc: t.type === 'image' ? 'graphite' : undefined, so: undefined }) }))} />} />}
      {own && <ColorRow editor={editor} label="Цвет" colors={own} current={same(t => t.type !== 'ink' && (!t.color || t.color === 'ink') ? 'graphite' : t.color ?? 'ink')}
        opacity={it.fo ?? 1} mixedOpacity={same(t => t.fo ?? 1) === undefined} twoRows={own === INK_COLORS}
        penWidth={keys.has('ink') && <WidthSlider editor={editor} value={penWidth(it)} label="Толщина линии, px"
          change={width => set(t => withPenWidth(t, width))} />}
        onColor={c => set({ color: c })} onOpacity={fo => set({ fo })} />}
      {keys.has('ink') && targets.every(t => t.shapeLine) && (
        <LineStyleRow editor={editor} lines={targets.map(inkLineEnds)}
          style={it.inkStyle === 'curve' ? undefined : it.inkStyle ?? 'straight'}
          styled={style => set(t => withLineStyle(t, style === 'straight' ? undefined : style ?? 'curve'))}
          editTips={change => set(t => inkEndPatch(change(inkLineEnds(t))))} />
      )}
      {keys.has('ink') && (
        <LineOptions editor={editor} lines={targets} setPattern={set} dash={!!it.inkDash} customStart={labOn('lineTips') && !!it.startTip} customEnd={labOn('lineTips') && !!it.endTip}
          gaps={!it.noGaps} toggleGaps={() => set({ noGaps: it.noGaps ? undefined : true })}
          start={inkStart(it)} end={inkEnd(it)}
          toggleDash={() => set({ inkDash: it.inkDash ? undefined : true })}
          heads={(start, end) => set(t => {
            const a = start !== inkStart(it) ? start : inkStart(t), b = end !== inkEnd(it) ? end : inkEnd(t);
            return { ...(t.smartArrow ? restyleLine(t, penWidth(t)) : {}),
              inkHeads: a && b ? 'both' : a ? 'start' : b ? 'end' : undefined };
          })} />
      )}
      {keys.has('opacity') && (
        <div className={image ? 'params-group params-image-opacity' : 'params-group'}>
          <div className="params-label">{image ? 'Непрозрачность картинки' : 'Непрозрачность'}</div>
          <div className="params-opacity">
            <input type="range" min={0} max={100} value={Math.round((it.fo ?? 1) * 100)} onKeyDown={e => opacityKey(e, fo => set({ fo }))} aria-label={image ? 'Непрозрачность картинки, %' : 'Непрозрачность, %'} style={{ '--p': `${Math.round((it.fo ?? 1) * 100)}%` } as React.CSSProperties}
              onChange={(e) => set({ fo: Number(e.target.value) >= 100 ? undefined : Number(e.target.value) / 100 })} />
            <i>{same(t => t.fo ?? 1) === undefined ? '—' : `${Math.round((it.fo ?? 1) * 100)}%`}</i>
          </div>
        </div>
      )}
      {texted && (
        <div className="params-group">
          <div className="params-label">Текст</div>
          <div className="params-text">
            <span className="select-field"><select aria-label="Шрифт" value={face ?? ''} onChange={(e) => text({ ff: e.target.value === DEFAULT_FONT ? undefined : e.target.value })}>
              {!face && <option value="" disabled>—</option>}
              {Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
            </select></span>
            <ParamsFontSize size={fs} onChange={fs => text({ fs })} />
            {ordinary && labOn('lineSpacing') && <LineSpacing editor={editor} targets={targets} onChange={lh => text({ lh })} />}
          </div>
          <div className="params-text">
            {toggle('bold', 'Жирный', bold, { fw: bold ? 500 : 700 })}
            {toggle('italic', 'Курсив', italic, { fi: italic ? undefined : true })}
            {toggle('underline', 'Подчёркнутый', underline, { fu: underline ? undefined : true })}
            {toggle('strike', 'Зачёркнутый', strike, { fx: strike ? undefined : true })}
            <span className="params-gap" />
            {toggle('align-left', 'По левому краю', align === 'left', { ta: 'left' })}
            {toggle('align-center', 'По центру', align === 'center', { ta: 'center' })}
            {toggle('align-right', 'По правому краю', align === 'right', { ta: 'right' })}
            <span className="params-gap" />
            {toggle('bulleted-list', 'Маркированный список', list === 'bullet', { ls: list === 'bullet' ? undefined : 'bullet' })}
            {toggle('numbered-list', 'Нумерованный список', list === 'number', { ls: list === 'number' ? undefined : 'number' })}
          </div>
        </div>
      )}
      {texted && <ColorRow editor={editor} label="Цвет текста" colors={adaptive ? textPalette : Object.fromEntries(STRONG_SWATCHES)}
        current={same(t => adaptive && (!t.tc || t.tc === 'ink') ? 'ink' : textSwatch(t.tc ?? 'ink').key ?? undefined)}
        opacity={it.to ?? 1} mixedOpacity={same(t => t.to ?? 1) === undefined}
        onColor={(c) => set({ tc: c === 'ink' ? undefined : c })} onOpacity={(v) => set({ to: v })} />}
      {keys.has('author') && (
        <div className="menu-item">
          <button className="menu-row card-emoji-toggle" role="menuitemcheckbox" aria-checked={!it.hideStickyAuthor}
            onClick={() => set({ hideStickyAuthor: it.hideStickyAuthor ? undefined : true })}>
            <span>Автор</span><Switch on={!it.hideStickyAuthor} />
          </button>
        </div>
      )}
      {(rounding || shadow) && (
        <div className="params-group params-inline params-geometry">
          {corners !== undefined && (
            <div className="params-inline params-count">
              <div className="params-label">{countLabel}</div>
              <NumberField editor={editor} label={countLabel} min={3} max={MAX_CORNERS} value={corners} mixed={same(cornerCount) === undefined}
                onChange={value => set(t => changeCornerCount(t, value))} />
            </div>
          )}
          {geometry && keys.has(geometry.key) && (
            <div className="params-inline params-count params-shape-value">
              <div className="params-label">{geometry.label}</div>
              <NumberField editor={editor} label={geometry.label} unit={geometry.unit}
                min={Math.max(...targets.map(t => geometryControl(t)!.min))}
                max={Math.min(...targets.map(t => geometryControl(t)!.max))}
                value={geometry.value} mixed={same(t => geometryControl(t)?.value) === undefined}
                onChange={value => set({ [geometry.key]: value })} />
            </div>
          )}
          {rounding && (
            <div className="params-inline params-rounding">
              <div className="params-label">Скругление</div>
              <NumberField editor={editor} label="Скругление углов" min={0} max={targets.some(t => t.todo) ? 24 : 200} unit="px" value={roundTenth(radius(it))} mixed={same(radius) === undefined}
                onChange={rad => set({ rad })} />
            </div>
          )}
          {shadow && <ShadowControl editor={editor} it={it} set={set} />}
        </div>
      )}
      {keys.has('padding') && !cardShape && <ShapePadding editor={editor} targets={targets} set={set} />}
      {image && labOn('imageTheme') && (
        <div className="menu-item">
          <button className="menu-row image-theme-toggle" role="menuitemcheckbox" aria-checked={adaptToDark}
            onClick={() => set({ adaptToDark: adaptToDark ? undefined : true })}>
            <span>Адаптировать под темную тему</span><Switch on={adaptToDark} />
          </button>
        </div>
      )}
      {frame && <>
        <div className="menu-item">
          <button className="menu-row card-emoji-toggle frame-title-toggle" role="menuitemcheckbox" aria-checked={!it.hideFrameTitle}
            onClick={() => set({ hideFrameTitle: it.hideFrameTitle ? undefined : true })}>
            <span>Название</span><Switch on={!it.hideFrameTitle} />
          </button>
        </div>
        <div className="menu-item">
          <button className="menu-row frame-format-toggle" aria-expanded={formatsOpen} onClick={() => setFormatsOpen(open => !open)}>
            <span>Формат</span>
          </button>
        </div>
        {formatsOpen && <SheetFormats editor={editor} targets={targets} apply={apply} />}
        {presentation && <>
          <div className="menu-item">
            <button className="menu-row pptx-charts-toggle" role="menuitemcheckbox" aria-checked={chartPictures}
              disabled={slidePictures} onClick={() => set({ pptxChartsAsImages: chartPictures ? false : undefined })}>
              <span>{interfaceText('Графики в PPTX как изображения')}</span><Switch on={chartPictures} />
            </button>
          </div>
          <div className="menu-item">
            <button className="menu-row pptx-slides-toggle" role="menuitemcheckbox" aria-checked={slidePictures}
              title={interfaceText('Каждый слайд в PPTX сохранится одним изображением без возможности редактировать текст')}
              onClick={() => set({ pptxSlidesAsImages: slidePictures ? undefined : true })}>
              <span>{interfaceText('Весь слайд картинкой')}</span><Switch on={slidePictures} />
            </button>
          </div>
          <div className="params-group slide-settings">
            <label className="params-text">
              <span>{interfaceText('Показ в Plan и HTML')}</span>
              <span className="select-field"><select aria-label={interfaceText('Анимация в Plan и HTML')}
                value={same(t => t.slidePlayback ?? 'off') ?? ''} onChange={e => set({ slidePlayback: e.target.value === 'off' ? undefined : e.target.value as Item['slidePlayback'] })}>
                <option disabled value="">—</option>
                <option value="off">{interfaceText('Без анимации')}</option>
                <option value="auto">{interfaceText('Автоматически')}</option>
                <option value="click">{interfaceText('По щелчку')}</option>
                <option value="together">{interfaceText('Все сразу')}</option>
              </select></span>
            </label>
            {targets.every(t => t.slidePlayback) && <>
              <label className="params-text">
                <span>{interfaceText('Эффект')}</span>
                <span className="select-field"><select aria-label={interfaceText('Эффект')}
                  value={same(t => t.slideEffect ?? 'rise') ?? ''} onChange={e => set({ slideEffect: e.target.value as Item['slideEffect'] })}>
                  <option disabled value="">—</option>
                  <option value="rise">{interfaceText('Выезд снизу')}</option>
                  <option value="right">{interfaceText('Выезд слева')}</option>
                  <option value="fade">{interfaceText('Плавное появление')}</option>
                </select></span>
              </label>
              <label className="params-text">
                <span>{interfaceText('Скорость')}</span>
                <span className="select-field"><select aria-label={interfaceText('Скорость')}
                  value={same(t => t.slideSpeed ?? 'normal') ?? ''} onChange={e => set({ slideSpeed: e.target.value as Item['slideSpeed'] })}>
                  <option disabled value="">—</option>
                  <option value="slow">{interfaceText('Медленно')}</option>
                  <option value="normal">{interfaceText('Обычная')}</option>
                  <option value="fast">{interfaceText('Быстро')}</option>
                </select></span>
              </label>
            </>}
          </div>
        </>}
      </>}
    </>
  );
}
