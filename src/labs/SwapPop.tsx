import { useEscape } from '../ui/useEscape';
import { useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import type { Editor } from '../editor/editor';
import { boxOf } from '../canvas/geometry';
import { searchIcons, iconLabel } from '../icons/icons';
import { currentLocale, subscribeLocale } from '../i18n/english';
import { onEmojiLoad } from '../emoji/emoji';
import { IconSections, pickerOrder, RecentEmoji, rememberEmoji, Tile } from '../ui/IconPicker';
import { SHAPES, shapeAvailable } from '../ui/ShapePanel';
import { DOODLES, doodle } from '../canvas/doodles';
import { PanelIcon } from '../ui/PanelIcon';
import { isLocked } from './labs';
import { type SwapBatch, shapeOf, SWAP_EVENT, swapKind, swapPatch } from './swap';

/** How far under the item the popup comes. */
const GAP = 12;

type PickerAnchor = { left: number; top: number; bottom: number; width?: number };

/** Align with the item's left edge or centre on the toolbar button. */
export function usePickerPosition(anchor?: PickerAnchor) {
  const ref = useRef<HTMLDivElement>(null);
  const { left, top, bottom, width } = anchor ?? {};
  useLayoutEffect(() => {
    const pop = ref.current;
    if (!pop || left === undefined || top === undefined || bottom === undefined) return;
    const viewport = window.visualViewport;
    const place = () => {
      // The on-screen keyboard can leave the layout viewport unchanged.
      const minX = (viewport?.offsetLeft ?? 0) + 8, minY = (viewport?.offsetTop ?? 0) + 8;
      const w = (viewport?.width ?? innerWidth) - 16, h = (viewport?.height ?? innerHeight) - 16;
      pop.style.maxWidth = w + 'px';
      pop.style.maxHeight = h + 'px';
      const { offsetWidth: pw, offsetHeight: ph } = pop;
      const x = width === undefined ? left : left + (width - pw) / 2;
      const below = bottom + GAP, above = top - GAP - ph;
      const y = below + ph > minY + h && top - minY > minY + h - bottom ? above : below;
      pop.style.left = Math.max(minX, Math.min(minX + w - pw, x)) + 'px';
      pop.style.top = Math.max(minY, Math.min(minY + h - ph, y)) + 'px';
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(pop);
    window.addEventListener('resize', place);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [left, top, bottom, width]);
  return ref;
}

export function EmojiGrid({ selected, pick, count, children }: {
  selected: (id: string) => boolean; pick: (id: string) => void;
  count?: (id: string) => number; children?: React.ReactNode;
}) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onEmojiLoad(redraw), []);

  const tile = (id: string) => {
    const on = selected(id), n = count?.(id) ?? 0;
    return (
      <button key={id} type="button" data-emoji={id} className={on ? 'on' : ''} aria-label="Эмодзи" aria-pressed={on}
        onPointerDown={e => e.preventDefault()} onClick={() => { pick(id); rememberEmoji(id); }}>
        <Tile kind="emoji" id={id} />
        {n > 0 && <span className="reaction-count">{n}</span>}
      </button>
    );
  };
  return (
    <div className="icon-grid emoji-grid">
      <RecentEmoji tile={tile} />
      {children}
      {pickerOrder('emoji').map(tile)}
    </div>
  );
}

/**
 * "Замена двойным кликом": the neighbours of the emoji, icon or shape double-clicked, in a popup
 * under it; one picked takes its place (the popup stays, to try another). Esc, a press beside it
 * or the item going away closes it.
 */
export function SwapPop({ editor }: { editor: Editor }) {
  const locale = useSyncExternalStore(subscribeLocale, currentLocale);
  const [request, setRequest] = useState<string | SwapBatch | null>(null);
  useEscape(!!request, () => setRequest(null));
  const [q, setQ] = useState('');
  const batch = typeof request === 'object' ? request : null;
  useSyncExternalStore(editor.subscribeUI, editor.getUI);
  useSyncExternalStore(editor.board.subscribe, editor.board.getVersion);
  useEffect(() => {
    const open = (e: Event) => { setRequest((e as CustomEvent<string | SwapBatch>).detail); setQ(''); };
    const close = () => setRequest(null);
    window.addEventListener(SWAP_EVENT, open);
    window.addEventListener('planx:close-popovers', close);
    return () => { window.removeEventListener(SWAP_EVENT, open); window.removeEventListener('planx:close-popovers', close); };
  }, []);
  const ids = typeof request === 'string' ? [request] : request?.ids ?? [];
  const targets = ids.flatMap(id => {
    const item = editor.board.get(id);
    if (!item || !swapKind(item)) return [];
    const host = item.host ? editor.board.get(item.host) : undefined;
    if (isLocked(host)) return [];
    const card = editor.cardParts(host)?.emoji?.id === id ? host : undefined;
    return [{ item, card }];
  });
  const it = targets[0]?.item, kind = swapKind(it);
  let anchor: PickerAnchor | undefined = batch?.anchor;
  if (!anchor && it && editor.canvas) {
    const r = editor.canvas.getBoundingClientRect(), b = boxOf(it), p = editor.toScreen(b);
    anchor = { left: r.left + p.x, top: r.top + p.y, bottom: r.top + p.y + b.h * editor.cam.z };
  }
  const ref = usePickerPosition(anchor);
  useEffect(() => {
    if (!request) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setRequest(null); };
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('pointerdown', away, true); };
  }, [request]);
  useEffect(() => { if (request && !kind) setRequest(null); }, [request, kind]);
  if (!it || !kind || !editor.canvas) return null;

  const cardsOnly = targets.every(t => !!t.card);
  const hidden = cardsOnly && targets.every(t => t.card?.hideCardEmoji);
  const values = targets.map(({ item, card }) => card?.hideCardEmoji ? undefined
    : kind === 'emoji' ? item.emoji : kind === 'icon' ? item.icon : kind === 'doodle' ? item.doodle : shapeOf(item));
  const now = values.every(value => value === values[0]) ? values[0] : undefined;
  const pick = (to: string) => {
    editor.board.transact(() => {
      targets.forEach(({ item, card }, index) => {
        if (card && (card.hideCardEmoji || !card.manualCardEmoji))
          editor.board.update(card.id, { hideCardEmoji: undefined, manualCardEmoji: true });
        if ((values[index] !== to || (batch && item.host)) && swapKind(item) === kind)
          editor.board.update(item.id, swapPatch(item, kind, to));
      });
    });
  };
  const tile = (key: string, label: string, body: React.ReactNode) => (
    <button key={key} className={key === now ? 'on' : ''} title={label} aria-label={label} aria-pressed={key === now}
      onPointerDown={(e) => e.preventDefault()} onClick={() => pick(key)}>{body}</button>
  );
  const found = kind === 'icon' ? new Set(searchIcons(q).map((i) => i.id)) : null;
  const icons = kind === 'icon' ? pickerOrder('icon').filter((i) => found!.has(i)) : [];

  return (
    <div ref={ref} className={`pop swap-pop ${kind}`} role="dialog" aria-label="Заменить на соседний">
      {kind === 'emoji' && <EmojiGrid selected={id => id === now} pick={pick}>
        {cardsOnly && <button type="button" className={hidden ? 'on' : ''} aria-pressed={hidden}
          aria-label="Скрыть эмодзи" title="Скрыть эмодзи"
          onPointerDown={e => e.preventDefault()} onClick={() => {
            editor.board.transact(() => targets.forEach(({ card }) => {
              if (card) editor.board.update(card.id, { hideCardEmoji: true });
            }));
            setRequest(null);
          }}>
          <span className="pick-emoji hide-emoji-ring" aria-hidden="true" />
        </button>}
      </EmojiGrid>}
      {kind === 'icon' && (
        <>
          <input type="search" placeholder="Найти иконку" aria-label="Найти иконку" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
          <IconSections ids={icons} tile={(i) => tile(i, iconLabel(i, locale), <Tile kind="icon" id={i} />)} />
          {!icons.length && <p className="muted">Ничего не нашлось</p>}
        </>
      )}
      {/* A game sticker: the others of its set. */}
      {kind === 'doodle' && <div className="icon-grid doodle-grid">{DOODLES.filter((d) => d.set === doodle(it.doodle)?.set).map((d) => tile(d.id, d.name, <Tile kind="doodle" id={d.id} />))}</div>}
      {kind === 'shape' && <div className="icon-grid shape-grid">{SHAPES.filter(shapeAvailable).map(([t, icon, label]) => tile(t, label.replace(/ \(.*\)$/, ''), <PanelIcon name={icon} />))}</div>}
    </div>
  );
}
