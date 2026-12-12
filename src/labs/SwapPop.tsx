import { useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import type { Editor } from '../editor/editor';
import { boxOf } from '../canvas/geometry';
import { searchIcons, iconLabel } from '../icons/icons';
import { currentLocale, subscribeLocale } from '../i18n/english';
import { onEmojiLoad } from '../emoji/emoji';
import { IconSections, pickerOrder, RecentEmoji, rememberEmoji, Tile } from '../ui/IconPicker';
import { SHAPES } from '../ui/ShapePanel';
import { DOODLES, doodle } from '../canvas/doodles';
import { PanelIcon } from '../ui/PanelIcon';
import { isLocked } from './labs';
import { type SwapBatch, shapeOf, SWAP_EVENT, swapKind, swapPatch } from './swap';

/** How far under the item the popup comes. */
const GAP = 12;

/**
 * "Замена двойным кликом": the neighbours of the emoji, icon or shape double-clicked, in a popup
 * under it; one picked takes its place (the popup stays, to try another). Esc, a press beside it
 * or the item going away closes it.
 */
export function SwapPop({ editor }: { editor: Editor }) {
  const locale = useSyncExternalStore(subscribeLocale, currentLocale);
  const [request, setRequest] = useState<string | SwapBatch | null>(null);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useSyncExternalStore(editor.subscribeUI, editor.getUI);
  useSyncExternalStore(editor.board.subscribe, editor.board.getVersion);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onEmojiLoad(redraw), []);

  useEffect(() => {
    const open = (e: Event) => { setRequest((e as CustomEvent<string | SwapBatch>).detail); setQ(''); };
    const close = () => setRequest(null);
    window.addEventListener(SWAP_EVENT, open);
    window.addEventListener('planx:close-popovers', close);
    return () => { window.removeEventListener(SWAP_EVENT, open); window.removeEventListener('planx:close-popovers', close); };
  }, []);
  useEffect(() => {
    if (!request) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setRequest(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setRequest(null); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key); };
  }, [request]);

  const batch = typeof request === 'object' ? request : null;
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
  useEffect(() => { if (request && !kind) setRequest(null); }, [request, kind]);
  useLayoutEffect(() => {
    const pop = ref.current;
    if (!batch || !pop) return;
    const place = () => {
      const a = batch.anchor, below = a.bottom + GAP, above = a.top - GAP - pop.offsetHeight;
      const y = below + pop.offsetHeight > innerHeight - 8 && above >= 8 ? above : below;
      pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, a.left + (a.width - pop.offsetWidth) / 2)) + 'px';
      pop.style.top = Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, y)) + 'px';
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(pop);
    window.addEventListener('resize', place);
    return () => { observer.disconnect(); window.removeEventListener('resize', place); };
  }, [batch]);
  if (!it || !kind || !editor.canvas) return null;

  const r = editor.canvas.getBoundingClientRect(), b = boxOf(it);
  const top = editor.toScreen({ x: b.x, y: b.y + b.h });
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
    if (kind === 'emoji') rememberEmoji(to);
  };
  const tile = (key: string, label: string, body: React.ReactNode) => (
    <button key={key} data-emoji={kind === 'emoji' ? key : undefined} className={key === now ? 'on' : ''} title={kind === 'emoji' ? undefined : label} aria-label={label} aria-pressed={key === now}
      onPointerDown={(e) => e.preventDefault()} onClick={() => pick(key)}>{body}</button>
  );
  const emojiTile = (id: string) => tile(id, 'Эмодзи', <Tile kind="emoji" id={id} />);
  const found = kind === 'icon' ? new Set(searchIcons(q).map((i) => i.id)) : null;
  const icons = kind === 'icon' ? pickerOrder('icon').filter((i) => found!.has(i)) : [];

  return (
    <div ref={ref} className={`pop swap-pop ${kind}`} role="dialog" aria-label="Заменить на соседний"
      style={batch ? undefined : { left: Math.max(8, Math.min(window.innerWidth - 340, r.left + top.x)), top: Math.min(window.innerHeight - 120, r.top + top.y + GAP) }}>
      {kind === 'emoji' && <div className="icon-grid emoji-grid">
        <RecentEmoji tile={emojiTile} />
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
        {pickerOrder('emoji').map(emojiTile)}
      </div>}
      {kind === 'icon' && (
        <>
          <input type="search" placeholder="Найти иконку" aria-label="Найти иконку" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
          <IconSections ids={icons} tile={(i) => tile(i, iconLabel(i, locale), <Tile kind="icon" id={i} />)} />
          {!icons.length && <p className="muted">Ничего не нашлось</p>}
        </>
      )}
      {/* A game sticker: the others of its set. */}
      {kind === 'doodle' && <div className="icon-grid doodle-grid">{DOODLES.filter((d) => d.set === doodle(it.doodle)?.set).map((d) => tile(d.id, d.name, <Tile kind="doodle" id={d.id} />))}</div>}
      {kind === 'shape' && <div className="icon-grid shape-grid">{SHAPES.map(([t, icon, label]) => tile(t, label.replace(/ \(.*\)$/, ''), <PanelIcon name={icon} />))}</div>}
    </div>
  );
}
