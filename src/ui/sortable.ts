import { inRailGap } from './railGap';
import { useEscape } from './useEscape';
import { cloneElement, createElement, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PanelIcon } from './PanelIcon';
import { readJSON, writeJSON } from '../storage';
import { canRearrange, customizeOn } from '../labs/customize';
import { layerRoot } from '../labs/sideViewport';
import { EDGE, horizontalPanelRoom } from '../layout';
import { PANEL_ORDER_DEFAULTS, previousRightDefault } from './panels/catalog';
import { notePanelChange, type ChangeOptions } from './panels/signals';
import { clearRailInsertHint, domRailDropTarget, showRailInsertHint, type RailDropTarget } from './panels/railDrag';
import { moveRailItem, railLayoutNow, setRailLayout, syncRailSortableOrder } from './panels/railLayout';

/** How long to hold a button before it lifts, and how far the pointer may wander meanwhile; a lifted
 *  button let go without moving more than HOLD_SLOP still counts as a click. */
const HOLD_MS = 168, HOLD_SLOP = 6;

/** How far past a panel's edge a lifted button has to go before it counts as dragged out of it. */
const OUT_MARGIN = 16;

/** For panels whose buttons can be dragged out onto the board: what follows the pointer once a
 *  button is out (a preview of what it makes, or just its icon), and what letting it go does. */
export interface DropOut {
  /** Which buttons go onto the board (without it, all of them). */
  can?: (key: string) => boolean;
  preview: (key: string) => ReactNode;
  drop: (key: string, at: { x: number; y: number }) => void;
  /** A button held still: true if that does something of its own (opens its variants), so it
   *  doesn't lift, and letting go isn't a click. Moving it still drags it, out or along the panel. */
  hold?: (key: string) => boolean;
  /** Where a button out over the board is now (on the screen), or null once it's not. */
  over?: (key: string, at: { x: number; y: number } | null) => void;
}

/** Where a lifted button is: on its panel, or in the panel's "more" popover. */
type Zone = 'bar' | 'more';

/** Separators are items too, keyed 'sep…' (a line) or 'gap…' (a space). */
export const isSeparator = (key: string) => key.startsWith('sep') || key.startsWith('gap');

/** Keys without separators left at either end. */
const trimSeparators = (ks: string[]) => {
  let a = 0, b = ks.length;
  while (a < b && isSeparator(ks[a])) a++;
  while (b > a && isSeparator(ks[b - 1])) b--;
  return ks.slice(a, b);
};

/** The "more" button's width in a bar, with the gap before it. */
const MORE_SIZE = 40;

// Upgrade older palettes without moving any shapes the user already arranged.
function shapeOrder(order: string[]): string[] {
  const next = [...order];
  if (!next.includes('cloud')) next.splice(Math.max(0, next.indexOf('ellipse') + 1), 0, 'cloud');
  if (!next.includes('cylinder')) next.splice(next.indexOf('cloud') + 1, 0, 'cylinder');
  const line = next.indexOf('nib');
  if (line >= 0 && next[line + 1] === 'cloud') next.splice(line, 1);
  if (!next.includes('nib')) next.push('nib');
  if (next.join() === 'rect,ellipse,cloud,cylinder,triangle,rhombus,pentagon,star,hexagon,parallelogram,trapezoid,arrow,cross,nib')
    next.splice(-3, 2, 'cross', 'arrow');
  return next;
}

/** The saved order (with renamed keys renamed), minus anything no longer in the panel, plus anything new at the end. */
export function readOrder(storageKey: string, defaults: string[], renames: Record<string, string>): string[] {
  const saved = readJSON<string[]>(storageKey);
  if (!Array.isArray(saved)) return defaults;
  // Move the lightning bolt only in the old default layout, keeping manually sorted panels.
  if (storageKey === 'planx-order-top2' && saved.join(',') === 'clear,logo,sep,title,menu,ai,sep3,undo,redo') return defaults;
  if (storageKey === 'planx-labs-order' && previousRightDefault(saved)) return defaults;
  // A button added since goes where it is by default: before the next one that was already there.
  const known = saved.map((k) => renames[k] ?? k).filter((k) => defaults.includes(k));
  const order = storageKey === 'planx-order-shapes' ? shapeOrder(known) : known;
  defaults.forEach((k, i) => {
    if (order.includes(k)) return;
    const next = defaults.slice(i + 1).find((d) => order.includes(d));
    order.splice(next ? order.indexOf(next) : order.length, 0, k);
  });
  return order;
}

const liveOrders = new Map<string, string[]>();
const orderListeners = new Map<string, Set<(value: string[]) => void>>();
const currentOrder = (storageKey: string, defaults: string[], renames: Record<string, string> = {}): string[] => {
  if (!liveOrders.has(storageKey)) liveOrders.set(storageKey, readOrder(storageKey, defaults, renames));
  return [...liveOrders.get(storageKey)!];
};
const setPanelOrder = (storageKey: string, value: string[], options?: ChangeOptions, announce = true): void => {
  const next = [...value];
  liveOrders.set(storageKey, next);
  writeJSON(storageKey, next);
  orderListeners.get(storageKey)?.forEach((listener) => listener([...next]));
  if (announce) {
    syncRailSortableOrder(storageKey, next);
    notePanelChange(options);
  }
};

export function panelOrders(): Record<string, string[]> {
  return Object.fromEntries(Object.entries(PANEL_ORDER_DEFAULTS).map(([key, defaults]) => [key, currentOrder(key, [...defaults])]));
}

export function applyPanelOrders(values: Record<string, string[]>, options?: ChangeOptions): void {
  Object.entries(PANEL_ORDER_DEFAULTS).forEach(([key, defaults]) => {
    const next = Array.isArray(values[key]) ? values[key].filter((value, index, all) => typeof value === 'string' && all.indexOf(value) === index) : [...defaults];
    setPanelOrder(key, key === 'planx-order-shapes' ? shapeOrder(next) : next, options, false);
  });
  notePanelChange(options);
}

/**
 * Lets people rearrange a panel's buttons: hold one to lift it, drag it along the panel, and the
 * others slide out of the way. The order is kept per browser under `storageKey`.
 *
 * Put `container` on the panel and `item(key)` on each button; mark parts that must not start a
 * drag (text fields, open menus) with data-nosort. When a button takes over another's place under
 * a new key, `renames` maps the old key to it so saved orders keep it there.
 *
 * With `dropOut`, a button dragged out of the panel turns into its preview (render `ghost`) and is
 * dropped on the board where it's let go; the panel's order goes back to what it was.
 */
export function useSortable(storageKey: string, defaults: string[], axis: 'x' | 'y', renames: Record<string, string> = {}, dropOut?: DropOut) {
  const [order, setOrder] = useState(() => currentOrder(storageKey, defaults, renames));
  useEffect(() => {
    if (!orderListeners.has(storageKey)) orderListeners.set(storageKey, new Set());
    orderListeners.get(storageKey)!.add(setOrder);
    return () => { orderListeners.get(storageKey)?.delete(setOrder); };
  }, [storageKey]);
  // One button lifted at a time, in one of two places: on the panel itself ('bar', where it only
  // moves along the panel) or in its "more" popover ('more', where it moves both ways, as the
  // popover may have rows and columns). It can go from one to the other while it's dragged.
  const [drag, renderDrag] = useState<{
    key: string; zone: Zone;
    /** Where in the button it was taken hold of, from its top left corner. */
    gx: number; gy: number;
    /** Where the pointer is on screen, and where the press began. */
    x: number; y: number; x0: number; y0: number;
    /** Whether it has moved yet, whether it's out over the board, and the order from before. */
    moved: boolean; out: boolean; cross: RailDropTarget | null; before: string[];
  } | null>(null);
  // Pointer events can arrive together before React paints the preview.
  const liveDrag = useRef<typeof drag>(null);
  const setDrag = (value: typeof drag) => { liveDrag.current = value; renderDrag(value); };
  const stopTracking = useRef<(() => void) | null>(null);
  const press = useRef<{ el: HTMLElement; key: string; zone: Zone; x0: number; y0: number; x: number; y: number; timer: number; held?: boolean; panY: boolean } | null>(null);
  const ref = useRef<HTMLElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const swallowClick = useRef(false);
  const shown = useRef<string[]>(order);
  // Panels too long for the screen: how many elements fit, their sizes as last seen (the hidden ones
  // aren't there to measure), the room there is, and whether the "more" popover is open.
  const [fit, setFit] = useState(Infinity);
  const [moreOpen, setMoreOpen] = useState(false);
  useEscape(moreOpen, () => setMoreOpen(false));
  const sizes = useRef(new Map<string, number>());
  const lengths = useRef<number[]>([]);
  const room = useRef<number | null>(null);
  const keys = useRef<string[]>([]);
  const moreRef = useRef<HTMLElement | null>(null);
  const [, redraw] = useState(0);
  const moreZone = useRef<HTMLElement | null>(null);
  // A popup opened from the overflow row belongs to it and follows its placement.
  const childPopup = () => {
    const id = moreZone.current?.querySelector('[aria-controls]')?.getAttribute('aria-controls');
    return id ? document.getElementById(id) : null;
  };
  const moreEls = useRef(new Map<string, HTMLElement>());
  const moreShown = useRef<string[]>([]);
  // Where each button stood when last seen, to slide it from there to a new place.
  const offsets = useRef(new Map<string, { x: number; y: number }>());

  const zones = {
    bar: { box: () => ref.current, els: els.current, keys: () => shown.current },
    more: { box: () => moreZone.current, els: moreEls.current, keys: () => moreShown.current },
  };
  /** Where a button's slot is on screen (where it stands, whatever it's moved by). */
  const slot = (zone: Zone, el: HTMLElement) => {
    const r = zones[zone].box()!.getBoundingClientRect();
    return { x: r.left + el.offsetLeft, y: r.top + el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
  };
  const along = (x: number, y: number) => (axis === 'y' ? y : x);
  const inside = (r: DOMRect | undefined, e: { clientX: number; clientY: number }, margin = 0) =>
    !!r && e.clientX >= r.left - margin && e.clientX <= r.right + margin && e.clientY >= r.top - margin && e.clientY <= r.bottom + margin;
  const over = (zone: Zone, e: { clientX: number; clientY: number }) => inside(zones[zone].box()?.getBoundingClientRect(), e);

  // The lifted button follows the pointer (along the panel on the panel, both ways in "more"),
  // wherever its slot is now; dragged out of the panel, it waits faintly in its old slot while its
  // preview follows the pointer instead.
  useLayoutEffect(() => {
    if (!drag) return;
    const el = zones[drag.zone].els.get(drag.key);
    if (!el || !zones[drag.zone].box()) return;
    if (drag.out || drag.cross) { el.style.transform = ''; el.style.opacity = '.3'; return; }
    const at = slot(drag.zone, el);
    let dx = drag.x - drag.gx - at.x, dy = drag.y - drag.gy - at.y;
    if (drag.zone === 'bar') { if (axis === 'y') dx = 0; else dy = 0; }
    el.style.transform = `translate(${dx}px, ${dy}px) scale(1.12)`;
    el.style.opacity = '';
  });
  // Buttons that changed places slide into their new ones.
  useLayoutEffect(() => {
    for (const zone of ['bar', 'more'] as const) {
      for (const [key, el] of zones[zone].els) {
        const id = `${zone}:${key}`, before = offsets.current.get(id), now = { x: el.offsetLeft, y: el.offsetTop };
        offsets.current.set(id, now);
        if (before && (before.x !== now.x || before.y !== now.y) && key !== drag?.key) {
          el.animate([{ transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
        }
      }
    }
  }, [order]); // eslint-disable-line react-hooks/exhaustive-deps
  // Where buttons stand as soon as they show (the popover just opened), so the first change slides
  // them too; and forgetting those gone, so they don't slide in from an old place when back.
  useLayoutEffect(() => {
    const seen = new Set<string>();
    for (const zone of ['bar', 'more'] as const) {
      for (const [key, el] of zones[zone].els) {
        const id = `${zone}:${key}`;
        seen.add(id);
        if (!offsets.current.has(id)) offsets.current.set(id, { x: el.offsetLeft, y: el.offsetTop });
      }
    }
    for (const id of offsets.current.keys()) if (!seen.has(id)) offsets.current.delete(id);
  });

  /** Whether a button goes onto the board, dragged off the panel. */
  const outs = (key: string) => !!dropOut && (dropOut.can?.(key) ?? true);
  // Lifts the pressed button: `x0`, `y0` is where the press began, `x`, `y` where the pointer is now.
  const lift = (p: { el: HTMLElement; key: string; zone: Zone; x0: number; y0: number; x: number; y: number }) => {
    const r = p.el.getBoundingClientRect();
    setDrag({ key: p.key, zone: p.zone, gx: p.x0 - r.left, gy: p.y0 - r.top, x: p.x, y: p.y, x0: p.x0, y0: p.y0, moved: false, out: false, cross: null, before: order });
  };
  /** A press on a button of the panel or of its popover: held still a moment, it lifts. */
  const pressOn = (zone: Zone) => (e: ReactPointerEvent<HTMLElement>) => {
    const target = e.target as Element;
    const el = target.closest<HTMLElement>(zone === 'bar' ? '[data-key]' : '[data-more-key]');
    if (!el || e.button !== 0 || stopTracking.current || !zones[zone].box()?.contains(el)) return;
    // Parts that mustn't start a drag (on the panel: anything marked, the "more" popover included).
    const nosort = target.closest('[data-nosort]');
    if (nosort && (zone === 'bar' || el.contains(nosort))) return;
    // A vertical touch swipe scrolls the choices. Keep a sideways pull onto the board.
    const panY = e.pointerType === 'touch' && !customizeOn() && !!el.closest('[data-scroll-y]');
    const p = { el, panY, key: (zone === 'bar' ? el.dataset.key : el.dataset.moreKey)!, zone, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, timer: 0, held: false };
    press.current = p;
    trackPointer(e.pointerId);
    if (panY) return;
    p.timer = window.setTimeout(() => {
      // A hold that opens the button's variants keeps the press: moving on still drags the button.
      if (zone === 'bar' && dropOut?.hold?.(p.key)) {
        swallowClick.current = true;
        p.held = true;
        return;
      }
      press.current = null;
      // ("Режим настройки меню", src/labs: with it off, lifted only to go onto the board.)
      if (canRearrange() || outs(p.key)) lift(p);
    }, HOLD_MS);
  };
  // Wandering off the button before it lifts cancels the hold, except in a panel whose buttons can
  // be dragged onto the board: there pulling a button away picks it up at once.
  const pressMove = (e: { clientX: number; clientY: number }) => {
    const p = press.current;
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) <= HOLD_SLOP) return;
    clearTimeout(p.timer);
    press.current = null;
    if (p.panY && Math.abs(p.y - p.y0) >= Math.abs(p.x - p.x0)) return;
    // ("Режим настройки меню": with it on, taken and moved at once anywhere; off, only onto the board,
    // not among the others, see dragMove.)
    if (outs(p.key) || customizeOn()) lift(p);
  };
  const pressUp = () => {
    const held = press.current?.held;
    if (press.current) { clearTimeout(press.current.timer); press.current = null; }
    // A hold that did something of its own: the click that comes with letting go goes nowhere.
    if (held && !drag) setTimeout(() => { swallowClick.current = false; }, 0);
  };

  type Lifted = NonNullable<typeof drag>;
  /** Lets go of whatever transform a button was dragged with. */
  const unlift = (el: HTMLElement | undefined) => { if (el) { el.style.transform = ''; el.style.opacity = ''; } };
  /** Puts the dragged button on the panel, among the buttons either side of the pointer (never last:
   *  what's last on a full panel is what goes into "more"), and drags it on along the panel. */
  const ontoBar = (d: Lifted, e: PointerEvent) => {
    const at = along(e.clientX, e.clientY), list = shown.current.filter((k) => k !== d.key && els.current.has(k));
    const middle = (k: string) => { const s = slot('bar', els.current.get(k)!); return axis === 'y' ? s.y + s.h / 2 : s.x + s.w / 2; };
    const next = list.find((k) => middle(k) > at) ?? list[list.length - 1];
    const rest = order.filter((k) => k !== d.key);
    rest.splice(next ? rest.indexOf(next) : 0, 0, d.key);
    unlift(moreEls.current.get(d.key));
    setOrder(rest);
    setDrag({ ...d, zone: 'bar', x: e.clientX, y: e.clientY, moved: true, out: false, cross: null });
  };
  /** Puts the dragged button in the "more" popover, before the one under the pointer (never first:
   *  a place freed on the panel goes to what's first there), and drags it on in there. */
  const intoMore = (d: Lifted, e: PointerEvent) => {
    const el = els.current.get(d.key), r = el?.getBoundingClientRect();
    const list = moreShown.current.filter((k) => k !== d.key && moreEls.current.has(k));
    const hit = list.findIndex((k) => { const s = slot('more', moreEls.current.get(k)!); return e.clientX >= s.x && e.clientX <= s.x + s.w && e.clientY >= s.y && e.clientY <= s.y + s.h; });
    const rest = order.filter((k) => k !== d.key);
    if (list.length) rest.splice(hit > 0 ? rest.indexOf(list[hit]) : rest.indexOf(list[hit === 0 ? 0 : list.length - 1]) + 1, 0, d.key);
    else rest.push(d.key);
    unlift(el);
    setOrder(rest);
    setDrag({ ...d, zone: 'more', gx: r ? r.width / 2 : 15, gy: r ? r.height / 2 : 15, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: true, out: false, cross: null });
  };
  /** The button whose place the lifted one takes: on the panel, the neighbour whose middle its own
   *  has passed; in "more", whichever slot its middle is over. */
  const passed = (d: Lifted, el: HTMLElement): string | null => {
    if (d.zone === 'more') {
      const cx = d.x - d.gx + el.offsetWidth / 2, cy = d.y - d.gy + el.offsetHeight / 2;
      return moreShown.current.find((k) => {
        const o = k !== d.key && moreEls.current.get(k);
        if (!o) return false;
        const s = slot('more', o);
        return cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h;
      }) ?? null;
    }
    const list = shown.current, i = list.indexOf(d.key);
    const middle = (k: string) => { const s = slot('bar', els.current.get(k)!); return axis === 'y' ? s.y + s.h / 2 : s.x + s.w / 2; };
    const mid = along(d.x - d.gx, d.y - d.gy) + (axis === 'y' ? el.offsetHeight : el.offsetWidth) / 2;
    return i + 1 < list.length && mid > middle(list[i + 1]) ? list[i + 1] : i > 0 && mid < middle(list[i - 1]) ? list[i - 1] : null;
  };
  const dragMove = (e: PointerEvent) => {
    if (press.current) pressMove(e);
    const d = liveDrag.current;
    if (!d) return;
    const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0), sorts = canRearrange();
    // (Nothing to put in order, «Режим настройки меню» off: moved as soon as it's moved any way.)
    const moved = d.moved || (d.zone === 'bar' && sorts ? Math.abs(along(e.clientX, e.clientY) - along(d.x0, d.y0)) > HOLD_SLOP || dist > HOLD_SLOP * 3 : dist > HOLD_SLOP);
    const sourceSide = storageKey === 'planx-tools-order' ? 'left' : storageKey === 'planx-labs-order' ? 'right' : null;
    const target = moved && sourceSide && customizeOn() ? domRailDropTarget({ x: e.clientX, y: e.clientY }) : null;
    const cross = target && target.side !== sourceSide ? target : null;
    if (cross) {
      if (!d.cross) setOrder(d.before);
      if (d.out) dropOut?.over?.(d.key, null);
      showRailInsertHint(cross);
      setDrag({ ...d, x: e.clientX, y: e.clientY, moved: true, out: false, cross });
      return;
    }
    if (d.cross) { clearRailInsertHint(); setOrder(d.before); }
    // Over the other place (the open popover from the panel, the panel from the popover), it goes there.
    if (sorts && moved && d.zone === 'bar' && over('more', e)) { intoMore(d, e); return; }
    if (sorts && moved && (d.zone === 'more' || !els.current.has(d.key)) && over('bar', e)) { ontoBar(d, e); return; }
    // («Режим настройки меню» off: nothing to put in order here, so out from the first move, not held on it.)
    const out = outs(d.key) && moved && (!sorts || !inside(zones[d.zone].box()?.getBoundingClientRect(), e, OUT_MARGIN));
    const next = { ...d, x: e.clientX, y: e.clientY, moved, out, cross: null };
    if (out) {
      if (!d.out) setOrder(d.before);
      dropOut!.over?.(d.key, { x: e.clientX, y: e.clientY });
      setDrag(next);
      return;
    }
    if (d.out) dropOut?.over?.(d.key, null);
    // Not where it's dragged (gone into "more", or back where it was when it went out over the board).
    const el = zones[d.zone].els.get(d.key);
    if (!el) { setDrag(next); return; }
    const other = sorts ? passed(next, el) : null;
    if (other) {
      const list = order.filter((k) => k !== d.key), after = order.indexOf(other) > order.indexOf(d.key);
      list.splice(list.indexOf(other) + (after ? 1 : 0), 0, d.key);
      setOrder(list);
    }
    setDrag(next);
  };
  const dragEnd = (cancelled: boolean) => {
    pressUp();
    const drag = liveDrag.current;
    if (!drag) return;
    // Settle into the slot from wherever it was let go, and don't count the release as a click.
    const el = zones[drag.zone].els.get(drag.key);
    if (el) {
      const from = el.style.transform;
      unlift(el);
      if (!drag.out) el.animate([{ transform: from }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
    }
    const cross = drag.cross;
    clearRailInsertHint();
    setDrag(null);
    if (drag.out) dropOut?.over?.(drag.key, null);
    if (cancelled) {
      setOrder(drag.before);
      swallowClick.current = false;
      return;
    }
    if (!drag.moved) return;
    if (cross) {
      setRailLayout(moveRailItem(railLayoutNow(), drag.key, cross.side, cross.beforeId));
      swallowClick.current = true;
      setTimeout(() => { swallowClick.current = false; }, 0);
      return;
    }
    // (Let go over its own panel still: nothing made.)
    const home = inside(zones[drag.zone].box()?.getBoundingClientRect(), { clientX: drag.x, clientY: drag.y }, 0);
    if (drag.out && !home) dropOut!.drop(drag.key, { x: drag.x, y: drag.y });
    else setPanelOrder(storageKey, order);
    swallowClick.current = true;
    setTimeout(() => { swallowClick.current = false; }, 0);
  };

  // With a room set (see renderFit), what doesn't fit goes under a "more" button at the end.
  useLayoutEffect(() => {
    const el = ref.current;
    if (room.current === null || !el || !el.offsetHeight) return;
    for (const c of Array.from(el.children) as HTMLElement[]) {
      const k = c.dataset.key;
      if (!k) continue;
      const cs = getComputedStyle(c);
      sizes.current.set(k, axis === 'y' ? c.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom) : c.getBoundingClientRect().width + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight));
    }
    const cs = getComputedStyle(el), gap = parseFloat(axis === 'y' ? cs.rowGap : cs.columnGap) || 0;
    const pad = axis === 'y' ? parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) : parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    // The button and the popover are part of the panel, so both follow its chosen scale.
    const moreSize = MORE_SIZE * (parseFloat(cs.getPropertyValue('--k')) || 1);
    const long = (ks: string[], more: boolean) => pad + ks.reduce((t, k) => t + (sizes.current.get(k) ?? 0), 0) + (more ? moreSize : 0) + gap * (ks.length - (more ? 0 : 1));
    const all = keys.current;
    if (el.matches('.topbar, .bar.zoom')) {
      // The last button can be narrower than the ellipsis. Once the full row fits,
      // renderFit shows it, so packing must never reserve a wider overflow layout.
      const full = Math.ceil(long(all, false));
      lengths.current = all.map((_, i) => i === all.length - 1
        ? full : Math.min(full, Math.ceil(long(trimSeparators(all.slice(0, i + 1)), true))));
    }
    let n = all.length;
    if (long(all, false) > room.current) {
      n = all.length - 1;
      // At least the first one stays, however short the panel is made.
      while (n > 1 && long(trimSeparators(all.slice(0, n)), true) > room.current) n--;
    }
    const next = n >= all.length ? Infinity : n;
    if (next !== fit) setFit(next);
  });
  useEffect(() => {
    const again = () => redraw((n) => n + 1);
    window.addEventListener('resize', again);
    window.addEventListener('planx:side-panels', again);
    return () => { window.removeEventListener('resize', again); window.removeEventListener('planx:side-panels', again); };
  }, []);
  // A horizontal panel can be made much shorter than the row which opens from its ellipsis. Keep
  // that row in the free space between the other panels; CSS wraps it when that space is narrower.
  useLayoutEffect(() => {
    const el = moreOpen ? moreZone.current : null;
    if (!el || axis !== 'x') return;
    const parent = ref.current;
    // End insets vary with the back button, item menu and selected object.
    if (parent) {
      const style = getComputedStyle(parent);
      el.style.paddingInline = `${style.paddingLeft} ${style.paddingRight}`;
    }
    const child = childPopup();
    const panels = [...document.querySelectorAll<HTMLElement>('.bar, .tfmt, .tools, .tools-more, .draw-panel, .more-pop')]
      .filter((p) => p !== el && p !== parent && p !== child && !p.contains(el) && !p.classList.contains('gone'))
      .map((p) => p.getBoundingClientRect()).filter((r) => r.width && r.height);
    const preferred = el.dataset.morePlace === 'above' ? 'above' : 'below';
    const put = (side: 'above' | 'below') => {
      el.classList.toggle('above', side === 'above');
      el.classList.toggle('below', side === 'below');
    };
    // During entry the row is still a few pixels closer to its parent. Measure
    // at rest so the neighbouring bar on the same edge cannot force a column.
    el.style.setProperty('transform', 'none', 'important');
    const assess = (side: 'above' | 'below') => {
      put(side);
      el.style.removeProperty('max-width');
      el.style.setProperty('--more-shift-x', '0px');
      const r = el.getBoundingClientRect(), room = horizontalPanelRoom(r, panels, innerWidth);
      return { side, score: r.top >= EDGE && r.bottom <= innerHeight - EDGE ? Math.min(r.width, room.maxWidth) : -1 };
    };
    const other = preferred === 'above' ? 'below' : 'above', a = assess(preferred), b = assess(other);
    put(b.score > a.score ? b.side : a.side);
    el.style.removeProperty('max-width');
    el.style.setProperty('--more-shift-x', '0px');
    // Width changes can add a row, which changes what panels cross it. Settle that geometry anew.
    for (let pass = 0; pass < 3; pass++) {
      const before = el.getBoundingClientRect(), room = horizontalPanelRoom(before, panels, innerWidth);
      el.style.maxWidth = `${room.maxWidth}px`;
      const after = el.getBoundingClientRect(), next = horizontalPanelRoom(after, panels, innerWidth);
      if (next.maxWidth !== room.maxWidth) { el.style.maxWidth = `${next.maxWidth}px`; continue; }
      el.style.setProperty('--more-shift-x', `${next.left - after.left}px`);
      break;
    }
    el.style.removeProperty('transform');
  });
  useEffect(() => {
    if (axis === 'x') window.dispatchEvent(new Event('planx:side-panels'));
  }, [axis, moreOpen]);
  // The popover closes on a press anywhere else.
  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: globalThis.PointerEvent) => {
      const target = e.target as Node;
      if (!moreRef.current?.contains(target) && !childPopup()?.contains(target)) setMoreOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [moreOpen]);

  const handlers = useRef({ move: dragMove, end: dragEnd });
  handlers.current = { move: dragMove, end: dragEnd };
  // Follow the original pointer from the press. Even its first move may
  // already be over the canvas. Leave click targeting to the browser.
  const trackPointer = (pointerId: number) => {
    const move = (e: PointerEvent) => {
      if (e.pointerId === pointerId) handlers.current.move(e);
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const last = liveDrag.current ?? press.current;
      if (e.type === 'pointerup' && last && (e.clientX !== last.x || e.clientY !== last.y)) move(e);
      stop();
      handlers.current.end(e.type === 'pointercancel');
    };
    const cancel = () => { stop(); handlers.current.end(true); };
    const stop = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      window.removeEventListener('blur', cancel);
      stopTracking.current = null;
    };
    stopTracking.current = stop;
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
    window.addEventListener('blur', cancel);
  };
  useEffect(() => () => {
    if (press.current) clearTimeout(press.current.timer);
    stopTracking.current?.();
    if (liveDrag.current?.cross) clearRailInsertHint();
  }, []);

  return {
    ref,
    lengths,
    sorting: !!drag,
    container: {
      onPointerDown: pressOn('bar'),
      onClickCapture: (e: MouseEvent) => { if (swallowClick.current) { e.stopPropagation(); e.preventDefault(); } },
      onContextMenu: (e: MouseEvent) => { if (drag) e.preventDefault(); },
    },
    /** Props for one item: where to find it and what it's called. */
    item: (key: string) => ({
      'data-key': key,
      ref: (el: HTMLElement | null) => { if (el) els.current.set(key, el); else els.current.delete(key); },
    }),
    lifted: (key: string) => drag?.key === key,
    /** Props for the "more" popover holding the buttons `keys` (in order), whose buttons can be
     *  rearranged among themselves (and dragged out onto the board, with dropOut). */
    moreZone: (keys: string[]) => {
      moreShown.current = keys.filter((k) => !isSeparator(k));
      return {
        ref: (el: HTMLElement | null) => { moreZone.current = el; },
        onPointerDown: pressOn('more'),
        onClickCapture: (e: MouseEvent) => { if (swallowClick.current) { e.stopPropagation(); e.preventDefault(); } },
      };
    },
    /** Props for one button in the "more" popover. */
    moreItem: (key: string) => ({
      'data-more-key': key,
      ref: (el: HTMLElement | null) => { if (el) moreEls.current.set(key, el); else moreEls.current.delete(key); },
    }),
    /** The preview under the pointer while a button is dragged out of the panel. */
    ghost: drag?.out && dropOut && !inRailGap(drag.x, drag.y)
      ? createPortal(createElement('div', { className: 'pick-ghost preview', style: { left: drag.x, top: drag.y } }, dropOut.preview(drag.key)), layerRoot())
      : null,
    /** One element of the panel with its key, ref and 'lifted' class. A component can't take the ref,
     *  so it goes in a wrapper that does: everything on a panel can be moved, components too. */
    place(k: string, el: ReactElement): ReactElement {
      const lifted = drag?.zone === 'bar' && drag.key === k && 'lifted';
      if (typeof el.type !== 'string') return createElement('span', { key: k, ...this.item(k), className: ['sort-wrap', lifted].filter(Boolean).join(' ') }, el);
      return cloneElement(el, { key: k, ...this.item(k), className: [el.props.className, lifted].filter(Boolean).join(' ') });
    },
    /** Like place, for a button in the "more" popover. */
    placeMore(k: string, el: ReactElement): ReactElement {
      const lifted = drag?.zone === 'more' && drag.key === k && 'lifted';
      if (isSeparator(k)) return cloneElement(el, { key: k });
      if (typeof el.type !== 'string') return createElement('span', { key: k, ...this.moreItem(k), className: ['sort-wrap', lifted].filter(Boolean).join(' ') }, el);
      return cloneElement(el, { key: k, ...this.moreItem(k), className: [el.props.className, lifted].filter(Boolean).join(' ') });
    },
    /** Draws the panel's elements (by key) in order, each with its key, ref and 'lifted' class;
     *  elements left out of `items` are skipped. */
    render(items: Partial<Record<string, ReactElement>>): ReactElement[] {
      return this.visible((k) => !!items[k]).map((k) => this.place(k, items[k]!));
    },
    /**
     * Like render, for a panel that has `space` px along it: the elements that don't fit go under a
     * "more" button at its end, which opens them in a popover above or below the panel.
     */
    renderFit(items: Partial<Record<string, ReactElement>>, space: number, place: 'above' | 'below'): ReactElement[] {
      room.current = space;
      keys.current = this.visible((k) => !!items[k]);
      const shownKeys = this.visible((k) => !!items[k], fit);
      const out = shownKeys.map((k) => this.place(k, items[k]!));
      const hidden = keys.current.filter((k) => !shownKeys.includes(k) && !isSeparator(k));
      if (!hidden.length) { if (moreOpen) setMoreOpen(false); return out; }
      const hasActiveTool = hidden.some(k => items[k]?.props.className?.split(/\s+/).includes('solid-on'));
      out.push(createElement('div', { key: '__more', className: 'more-wrap', 'data-nosort': true, ref: (e: HTMLElement | null): void => { moreRef.current = e; } },
        createElement('button', { className: `ib ${moreOpen ? 'on' : ''} ${hasActiveTool ? 'has-active-tool' : ''}`, title: 'Ещё', 'aria-label': 'Ещё', 'aria-expanded': moreOpen, onClick: () => setMoreOpen(!moreOpen) },
          createElement(PanelIcon, { name: 'more' })),
        moreOpen && (() => {
          const inPop = trimSeparators(keys.current.filter((k) => !shownKeys.includes(k)));
          return createElement('div', { className: `more-pop ${place}`, 'data-more-place': place, role: 'toolbar', 'aria-label': 'Ещё', ...this.moreZone(inPop) },
            ...inPop.map((k) => this.placeMore(k, items[k]!)));
        })()));
      return out;
    },
    /** Keys to draw, in order: those `present` keeps, without separators left at an end or doubled up;
     *  only the first `limit` when the panel has room for no more. */
    visible: (present: (key: string) => boolean = () => true, limit = Infinity): string[] => {
      let out: string[] = [];
      for (const k of order.filter(present)) {
        if (isSeparator(k) && (!out.length || isSeparator(out[out.length - 1]))) continue;
        out.push(k);
      }
      out = out.slice(0, limit);
      while (out.length && isSeparator(out[out.length - 1])) out.pop();
      shown.current = out;
      return out;
    },
  };
}
