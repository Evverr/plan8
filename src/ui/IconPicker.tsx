import { inRailGap } from './railGap';
import { EDGE, shownRects } from '../layout';
import { useRailLayout } from './panels/railLayout';
import { useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Point } from '../canvas/geometry';
import { ICONS, iconLabel, isSolid, searchIcons } from '../icons/icons';
import { currentLocale, subscribeLocale } from '../i18n/english';
import { EMOJI, emojiRect, emojiSrc, onEmojiLoad } from '../emoji/emoji';
import { DEFAULTS, FILLS } from '../model/types';
import { Glyph } from './glyphs';
import { DOODLE_SETS, doodleSize, DOODLES, doodle } from '../canvas/doodles';
import { readOrder } from './sortable';
import { readJSON, writeJSON } from '../storage';
import { layerRoot } from '../labs/sideViewport';

const RECENT_KEY = 'planx-recent-emoji';
const FIRST_CAT = 'emoji-66';
const INITIAL = ['emoji-0', 'emoji-27', 'emoji-23', 'emoji-24', 'emoji-43', 'emoji-4', FIRST_CAT];
const available = new Set(EMOJI.map(e => e.id));
function recentEmoji() {
  const saved = readJSON<string[]>(RECENT_KEY);
  const valid = Array.isArray(saved) ? saved.filter(id => available.has(id)) : [];
  // Fill the new seventh slot without displacing any of the six saved recents.
  const defaults = valid.length ? [FIRST_CAT, ...INITIAL] : INITIAL;
  return [...new Set([...valid, ...defaults])].slice(0, INITIAL.length);
}

export function rememberEmoji(id: string) {
  if (!available.has(id)) return;
  writeJSON(RECENT_KEY, [id, ...recentEmoji().filter(other => other !== id)].slice(0, INITIAL.length));
  window.dispatchEvent(new Event(RECENT_KEY));
}

export function RecentEmoji({ tile }: { tile: (id: string) => ReactNode }) {
  const [ids, setIds] = useState(recentEmoji);
  useEffect(() => {
    const refresh = () => setIds(recentEmoji());
    const storage = (e: StorageEvent) => { if (!e.key || e.key === RECENT_KEY) refresh(); };
    window.addEventListener(RECENT_KEY, refresh);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(RECENT_KEY, refresh);
      window.removeEventListener('storage', storage);
    };
  }, []);
  return <div className="emoji-recent" role="group" aria-label="Недавние эмодзи">{ids.map(tile)}</div>;
}

export type PickerTab = 'emoji' | 'stickers' | 'icons';
type Tab = PickerTab;
export type PickKind = 'emoji' | 'sticky' | 'icon' | 'doodle';

const TABS: Array<[Tab, string]> = [['emoji', 'Эмодзи'], ['stickers', 'Стикеры'], ['icons', 'Иконки']];
const KIND: Record<Tab, PickKind> = { emoji: 'emoji', stickers: 'doodle', icons: 'icon' };
/** Every tile of a tab in its default order, and where each tab's own order is kept. */
const ALL: Record<Tab, string[]> = { emoji: EMOJI.map((e) => e.id), stickers: DOODLES.map((d) => d.id), icons: ICONS.map((i) => i.id) };
const ORDER_KEY: Record<Tab, string> = { emoji: 'planx-pick-emoji', stickers: 'planx-pick-doodles', icons: 'planx-pick-icons' };
/** The emoji or the icons in the order they have in the picker here. */
export const pickerOrder = (kind: 'emoji' | 'icon'): string[] => {
  const t: Tab = kind === 'emoji' ? 'emoji' : 'icons';
  return readOrder(ORDER_KEY[t], ALL[t], {});
};
/** How far the pointer moves before a press on a tile becomes a drag. */
const DRAG_SLOP = 4;

// Match the original doodles visually, accounting for transparent margins and denser artwork.
const stickerPreviewSize: Record<keyof typeof DOODLE_SETS, number> = {
  bright: 55, cat: 48, doodle: 52, capybara: 52, objects: 43, volume: 40, people: 44,
};

/** Picture of a tile: in the grid, twice as big while dragged around the picker, and outside it
 *  at the size it will have on the board (`px` across). */
export function Tile({ kind, id, px }: { kind: PickKind; id: string; px?: number }): ReactNode {
  const size = px ? { width: px, height: px } : undefined;
  if (kind === 'emoji') {
    // Laid in its square as in the Figma set (in percent, so it holds at any size).
    const r = emojiRect(id, 0, 0, 100);
    return (
      <span className="pick-emoji" style={size}>
        <img src={emojiSrc(id)} alt="" draggable={false} style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }} />
      </span>
    );
  }
  if (kind === 'sticky') return <i className="pick-sticky" style={{ background: FILLS[id], ...size }} />;
  // A game sticker: as it is here, with its white outline once it's on the board (and over it, dragged).
  if (kind === 'doodle') {
    const item = doodle(id);
    const side = px ?? stickerPreviewSize[item?.set ?? 'doodle'];
    return <img className="pick-doodle" src={px ? item?.outlined : item?.url} alt="" draggable={false}
      style={{ width: side, height: side }} />;
  }
  return <span className="pick-glyph" style={size}><Glyph id={id} /></span>;
}

/** The icons: the outline ones, and under them the filled ones. */
export function IconSections({ ids, tile }: { ids: string[]; tile: (id: string) => ReactNode }) {
  const solid = ids.filter(isSolid);
  return (
    <div className="icon-scroll">
      <div className="icon-grid">{ids.filter((id) => !isSolid(id)).map(tile)}</div>
      {solid.length > 0 && <>
        <div className="icon-sub">Залитые</div>
        <div className="icon-grid">{solid.map(tile)}</div>
      </>}
    </div>
  );
}

/**
 * Emoji, stickers and icons to put on the board, on three tabs. Click one to put it in the middle
 * of the screen. Drag one around the picker to rearrange the tab (kept in this browser), or out of
 * it: it turns into a preview at its board size and lands where it's let go (`at`, a screen point).
 */
export function IconPicker({ zoom, onPick: place, initialTab = 'emoji' }: { zoom: number; initialTab?: PickerTab; onPick: (kind: PickKind, id: string, at?: Point) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const secondary = useRailLayout().right.includes('smile');
  useLayoutEffect(() => {
    const popup = root.current!;
    const place = () => {
      const rail = document.querySelector(secondary ? '.tools.labs-rail' : '.tools:not(.labs-rail)')
        ?? document.querySelector('.tools');
      if (!rail) return;
      const r = rail.getBoundingClientRect();
      const { width, height } = popup.getBoundingClientRect();
      const x = r.left + r.width / 2 < innerWidth / 2 ? r.right + EDGE : r.left - EDGE - width;
      const y = r.bottom - height;
      const panels = shownRects('.tools, .tools-more, .bar, .topbar, .draw-panel');
      // Try the nearest free position along panel edges. On tiny screens minimise overlap.
      const xs = [x, ...panels.flatMap(b => [b.left - EDGE - width, b.right + EDGE])];
      const ys = [y, ...panels.flatMap(b => [b.top - EDGE - height, b.bottom + EDGE])];
      let best = Infinity, bestLeft = x, bestTop = y;
      for (const px of xs) for (const py of ys) {
        const left = Math.max(EDGE, Math.min(px, innerWidth - width - EDGE));
        const top = Math.max(0, Math.min(py, innerHeight - height));
        let score = Math.hypot(left - x, top - y);
        for (const b of panels) {
          const dx = Math.min(left + width, b.right + EDGE) - Math.max(left, b.left - EDGE);
          const dy = Math.min(top + height, b.bottom + EDGE) - Math.max(top, b.top - EDGE);
          if (dx > 0 && dy > 0) score += 10000 + dx * dy;
        }
        if (score >= best) continue;
        best = score;
        bestLeft = left;
        bestTop = top;
      }
      Object.assign(popup.style, { left: bestLeft + 'px', top: bestTop + 'px', right: 'auto', transform: 'none' });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(popup);
    window.addEventListener('resize', place);
    window.addEventListener('planx:side-panels', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('planx:side-panels', place);
    };
  }, [secondary]);
  const locale = useSyncExternalStore(subscribeLocale, currentLocale);
  const [tab, setTab] = useState<Tab>(initialTab);
  // The emoji show as they come ready, cut to size.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onEmojiLoad(redraw), []);
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (tab === 'icons' && matchMedia('(pointer: fine)').matches) input.current?.focus();
  }, [tab]);

  const [orders, setOrders] = useState(() => ({
    emoji: readOrder(ORDER_KEY.emoji, ALL.emoji, {}),
    stickers: readOrder(ORDER_KEY.stickers, ALL.stickers, {}),
    icons: readOrder(ORDER_KEY.icons, ALL.icons, {}),
  }));
  const shown = (t: Tab): string[] => {
    if (t !== 'icons') return orders[t];
    const found = new Set(searchIcons(q).map((i) => i.id));
    return orders.icons.filter((id) => found.has(id));
  };
  const label = (t: Tab, id: string) => (t === 'emoji' ? 'Эмодзи' : t === 'stickers' ? doodle(id)?.name ?? 'Стикер' : iconLabel(id, locale));

  const onPick = (kind: PickKind, id: string, at?: Point) => {
    place(kind, id, at);
    if (kind === 'emoji') rememberEmoji(id);
  };
  const tiles = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<{ tab: Tab; id: string; x: number; y: number; outside: boolean } | null>(null);
  const press = useRef<{ tab: Tab; id: string; x: number; y: number; recent: boolean; dragged: boolean; moved: boolean; before: string[] } | null>(null);

  const isInside = (x: number, y: number) => {
    const r = root.current!.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  /** Moves the dragged tile to where `target` is: before it when coming from later on, after it otherwise. */
  const moveTile = (t: Tab, id: string, target: string) => setOrders((o) => {
    const from = o[t].indexOf(id), list = o[t].filter((k) => k !== id), to = list.indexOf(target);
    list.splice(from > o[t].indexOf(target) ? to : to + 1, 0, id);
    return { ...o, [t]: list };
  });

  // The pointer is followed on the window, not captured by the tile: rearranging moves the tile's
  // element around the page, which would drop a capture.
  const handlers = useRef({ move: (_: PointerEvent) => {}, up: (_: PointerEvent) => {} });
  useEffect(() => {
    const onMove = (e: PointerEvent) => handlers.current.move(e), onUp = (e: PointerEvent) => handlers.current.up(e);
    const onCancel = () => { press.current = null; setDrag(null); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, []);

  const down = (t: Tab, id: string, recent: boolean) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    press.current = { tab: t, id, recent, x: e.clientX, y: e.clientY, dragged: false, moved: false, before: orders[t] };
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || (!p.dragged && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_SLOP)) return;
    p.dragged = true;
    const outside = !isInside(e.clientX, e.clientY);
    // Inside the picker the tile takes the place of the one under the pointer.
    if (!outside && !p.recent) {
      for (const [id, el] of tiles.current) {
        if (id === p.id) continue;
        const r = el.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          moveTile(p.tab, p.id, id);
          p.moved = true;
          break;
        }
      }
    }
    setDrag({ tab: p.tab, id: p.id, x: e.clientX, y: e.clientY, outside });
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    setDrag(null);
    if (!p) return;
    if (!p.dragged) { onPick(KIND[p.tab], p.id); return; }
    // Taken out onto the board, the tile goes back where it was (it may have passed other tiles on
    // the way out); let go inside, the new order stays.
    if (!isInside(e.clientX, e.clientY)) {
      setOrders((o) => ({ ...o, [p.tab]: p.before }));
      onPick(KIND[p.tab], p.id, { x: e.clientX, y: e.clientY });
    } else if (p.moved) {
      writeJSON(ORDER_KEY[p.tab], orders[p.tab]);
    }
  };

  handlers.current = { move, up };

  const tile = (t: Tab, id: string, recent = false) => (
    <button key={id} data-emoji={t === 'emoji' ? id : undefined} ref={recent ? undefined : (el) => { if (el) tiles.current.set(id, el); else tiles.current.delete(id); }}
      className={drag?.id === id && drag.tab === t && press.current?.recent === recent ? 'dragging' : ''} title={t === 'icons' ? label(t, id) : undefined} aria-label={label(t, id)}
      onPointerDown={down(t, id, recent)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(KIND[t], id); } }}>
      <Tile kind={KIND[t]} id={id} />
    </button>
  );

  // Outside the picker, the size the dropped item will have on screen (at least big enough to see).
  const boardPx = drag ? Math.max(16, (KIND[drag.tab] === 'doodle' ? doodleSize(drag.id) : DEFAULTS[KIND[drag.tab] as 'emoji' | 'icon'].w) * zoom) : 0;
  return (
    <div ref={root} className="pop icon-pick" role="dialog" aria-label="Эмодзи, стикеры и иконки">
      <div className="pick-tabs" role="tablist">
        {TABS.map(([t, name]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{name}</button>
        ))}
      </div>
      <div className="picker-content">
        {tab === 'emoji' && <div className="icon-grid emoji-grid">
          <RecentEmoji tile={id => tile('emoji', id, true)} />
          {shown('emoji').map(id => tile('emoji', id))}
        </div>}
        {tab === 'stickers' && <div className="icon-scroll">
          {Object.entries(DOODLE_SETS).map(([set, title]) => (
            <div key={set} data-set={set} className="icon-grid doodle-grid" role="group" aria-label={title || 'Дудлы'}>
              {shown('stickers').filter(id => doodle(id)?.set === set).map(id => tile('stickers', id))}
            </div>
          ))}
        </div>}
        {tab === 'icons' && (
          <>
            <input ref={input} id="icon-search" type="search" placeholder="Найти иконку" aria-label="Найти иконку"
              autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
            <IconSections ids={shown('icons')} tile={(id) => tile('icons', id)} />
            {!shown('icons').length && <p className="muted">Ничего не нашлось</p>}
          </>
        )}
      </div>
      {/* The picker is a transformed box, so the ghost goes to the body to be placed by the screen. */}
      {drag && !inRailGap(drag.x, drag.y) && createPortal(
        <div className={`pick-ghost ${KIND[drag.tab]} ${drag.outside ? 'preview' : ''}`} style={{ left: drag.x, top: drag.y }}>
          <Tile kind={KIND[drag.tab]} id={drag.id} px={drag.outside ? boardPx : undefined} />
        </div>,
        layerRoot(),
      )}
    </div>
  );
}
