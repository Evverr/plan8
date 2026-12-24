import { toggleHits } from '../model/selection';
import { startWindowDrag } from './windowDrag';
import { pointerKind, SELECTION_HOLD_MS, SELECTION_PREVIEW_PX, selectionPreview } from '../device';
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

type Rect = { x: number; y: number; width: number; height: number };
type Gesture = {
  pointer: number | null; x: number; y: number; clientX: number; clientY: number; active: boolean; preview?: boolean; transitionStart?: number; target?: Rect;
  before: Set<string>; base: Set<string>; items: { key: string; rect: Rect }[];
};
const empty = new Set<string>();

/** Shelf marquee: only real cards are hit, with scroll coordinates and cancellation like the canvas. */
export function useShelfSelection(enabled: boolean, scope: string, windowDrag: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Set<string>>(empty);
  const selectedNow = useRef(selected);
  const rangeStart = useRef<HTMLElement | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const hold = useRef<number | undefined>(undefined);
  const frame = useRef(0);
  const ignoreClickUntil = useRef(0);
  const choose = (next: Set<string>) => { selectedNow.current = next; setSelected(next); };
  const finish = (cancel = false) => {
    const g = gesture.current;
    window.clearTimeout(hold.current);
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (g) {
      if (cancel) choose(g.before);
      if (g.active) ignoreClickUntil.current = performance.now() + 200;
      if (g.pointer !== null && root.current?.hasPointerCapture(g.pointer)) root.current.releasePointerCapture(g.pointer);
    }
    setMarquee(null);
  };

  useEffect(() => {
    finish(); choose(new Set());
    // A folder click may open a new column while its row stays in the previous one.
    if (!enabled || !rangeStart.current?.isConnected) rangeStart.current = null;
  }, [scope, enabled]); // A different folder, search, or page starts with no selection.
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (gesture.current) finish(true);
      else { rangeStart.current = null; choose(new Set()); }
    };
    const blur = () => { if (gesture.current) finish(true); };
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', blur);
    return () => {
      cancelAnimationFrame(frame.current);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const drawMarquee = (g: Gesture, rect: Rect) => {
    if (g.transitionStart !== undefined) {
      const preview = selectionPreview(g, { x: rect.x, y: rect.y, w: rect.width, h: rect.height }, g.transitionStart);
      if (preview) {
        setMarquee({ x: preview.x, y: preview.y, width: preview.w, height: preview.h });
        return;
      }
      g.transitionStart = undefined;
    }
    setMarquee(rect);
  };
  const update = () => {
    const el = root.current, g = gesture.current;
    if (!el || !g) return;
    const r = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(el.clientWidth, g.clientX - r.left + el.scrollLeft));
    const y = Math.max(0, Math.min(el.scrollHeight - 1, g.clientY - r.top + el.scrollTop));
    if (!g.active && Math.hypot(x - g.x, y - g.y) < 4) return;
    g.active = true;
    const rect = { x: Math.min(x, g.x), y: Math.min(y, g.y), width: Math.abs(x - g.x), height: Math.abs(y - g.y) };
    const hits: string[] = [];
    for (const item of g.items) {
      const b = item.rect;
      if (b.x < rect.x + rect.width && b.x + b.width > rect.x && b.y < rect.y + rect.height && b.y + b.height > rect.y) hits.push(item.key);
    }
    const next = toggleHits(g.base, hits);
    g.target = rect;
    drawMarquee(g, rect);
    if (next.size !== selectedNow.current.size || [...next].some((key) => !selectedNow.current.has(key))) choose(next);
  };
  const scroll = () => {
    const el = root.current, g = gesture.current;
    if (!el || !g) return;
    if (g.active) {
      if (g.transitionStart !== undefined && g.target) drawMarquee(g, g.target);
      const r = el.getBoundingClientRect();
      const top = r.top + 74; // The fixed header is not part of the selectable shelf.
      const dy = g.clientY < top + 30 ? -Math.min(18, (top + 30 - g.clientY) / 3)
        : g.clientY > r.bottom - 30 ? Math.min(18, (g.clientY - r.bottom + 30) / 3) : 0;
      if (dy) {
        const before = el.scrollTop;
        el.scrollTop += dy;
        if (el.scrollTop !== before) update();
      }
    }
    frame.current = requestAnimationFrame(scroll);
  };
  const canStart = (target: EventTarget | null): target is Element => target instanceof Element &&
    !target.closest('a, button, input, textarea, select, [role="menu"], .shelf-head, .shelf-backdrop, .page-view');
  const start = (el: HTMLDivElement, pointer: number | null, clientX: number, clientY: number, shift: boolean) => {
    rangeStart.current = null;
    const r = el.getBoundingClientRect();
    const items = [...el.querySelectorAll<HTMLElement>('[data-shelf-item]')].map((item) => {
      const box = item.getBoundingClientRect();
      return { key: item.dataset.shelfItem!, rect: { x: box.left - r.left + el.scrollLeft, y: box.top - r.top + el.scrollTop, width: box.width, height: box.height } };
    });
    const before = new Set(selectedNow.current), base = shift ? new Set(before) : new Set<string>();
    gesture.current = { pointer, x: clientX - r.left + el.scrollLeft, y: clientY - r.top + el.scrollTop,
      clientX, clientY, active: false, before, base, items };
    return gesture.current;
  };

  // A browser decides whether to scroll before pointer capture can change that decision.
  // Only cancel native scrolling once the hold has turned into a selection.
  useEffect(() => {
    const el = root.current;
    if (!enabled || !el) return;
    const down = (e: TouchEvent) => {
      if (e.touches.length !== 1) { if (gesture.current?.pointer === null) finish(true); return; }
      if (gesture.current || !canStart(e.target)) return;
      const t = e.touches[0];
      const g = start(el, null, t.clientX, t.clientY, false);
      const top = el.scrollTop;
      hold.current = window.setTimeout(() => {
        if (gesture.current !== g) return;
        if (el.scrollTop !== top) { finish(); return; }
        g.active = true;
        choose(g.base);
        g.preview = true;
        const size = SELECTION_PREVIEW_PX;
        setMarquee({ x: g.x - size / 2, y: g.y - size / 2, width: size, height: size });
      }, SELECTION_HOLD_MS);
    };
    const move = (e: TouchEvent) => {
      const g = gesture.current;
      if (!g || g.pointer !== null) return;
      if (e.touches.length !== 1) { finish(true); return; }
      const t = e.touches[0];
      if (!g.active) {
        if (Math.hypot(t.clientX - g.clientX, t.clientY - g.clientY) > 8) finish();
        return;
      }
      if (e.cancelable) e.preventDefault();
      if (g.preview && Math.hypot(t.clientX - g.clientX, t.clientY - g.clientY) <= 8) return;
      if (g.preview) g.transitionStart = performance.now();
      g.preview = false;
      g.clientX = t.clientX; g.clientY = t.clientY;
      update();
      if (!frame.current) frame.current = requestAnimationFrame(scroll);
    };
    const up = (e: TouchEvent) => {
      const g = gesture.current;
      if (!g || g.pointer !== null) return;
      if (g.active && e.cancelable) e.preventDefault();
      if (!g.active && e.type === 'touchend') choose(empty);
      finish(e.type === 'touchcancel');
    };
    const menu = (e: Event) => { if (gesture.current?.pointer === null) e.preventDefault(); };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up);
    el.addEventListener('contextmenu', menu);
    return () => {
      window.clearTimeout(hold.current);
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
      el.removeEventListener('contextmenu', menu);
    };
  }, [enabled, scope]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((!enabled && !windowDrag) || e.button !== 0 || !e.isPrimary || pointerKind(e.pointerType) === 'touch' || gesture.current || !canStart(e.target)) return;
    const el = e.currentTarget;
    if (e.clientX >= el.getBoundingClientRect().left + el.clientWidth) return;
    // Claim the gesture before starting a marquee or clearing the current selection.
    if (windowDrag && e.metaKey && !e.target.closest('.pop, [role="dialog"], [contenteditable]') &&
        startWindowDrag(el, e.nativeEvent)) {
      el.setPointerCapture(e.pointerId);
      return;
    }
    if (!enabled) return;
    const { base } = start(el, e.pointerId, e.clientX, e.clientY, e.shiftKey);
    choose(base);
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    frame.current = requestAnimationFrame(scroll);
  };
  const itemClick = (key: string, e: MouseEvent<HTMLElement>) => {
    if (!enabled || e.metaKey || e.ctrlKey) return false;
    if (performance.now() < ignoreClickUntil.current) { e.preventDefault(); return true; }
    const list = e.currentTarget.closest('.sc-list');
    if (e.shiftKey) {
      e.preventDefault();
      // Render order already accounts for sorting, filtering and inline subfolders.
      if (list) {
        const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-shelf-item]'));
        const from = rangeStart.current ? rows.indexOf(rangeStart.current) : -1;
        const to = rows.indexOf(e.currentTarget);
        if (from >= 0 && to >= 0) {
          const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1);
          choose(new Set(range.map(row => row.dataset.shelfItem!)));
          return true;
        }
        rangeStart.current = e.currentTarget;
      }
      choose(toggleHits(selectedNow.current, [key]));
      return true;
    }
    if (list) {
      rangeStart.current = e.currentTarget;
      if (selectedNow.current.size) choose(empty);
      return false;
    }
    if (e.detail > 0 && selectedNow.current.has(key)) { e.preventDefault(); return true; }
    return false;
  };
  const take = (key: string) => {
    if (!enabled) return [key];
    if (selectedNow.current.has(key)) return [...selectedNow.current];
    choose(new Set());
    return [key];
  };
  return {
    root, selected: enabled ? selected : empty, marquee: enabled ? marquee : null, itemClick, take,
    clear: () => { finish(); rangeStart.current = null; choose(new Set()); },
    afterDrag: () => { ignoreClickUntil.current = performance.now() + 200; },
    handlers: {
      onPointerDown,
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        const g = gesture.current;
        if (g?.pointer !== e.pointerId) return;
        g.clientX = e.clientX; g.clientY = e.clientY; update();
      },
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => { if (gesture.current?.pointer === e.pointerId) finish(); },
      onPointerCancel: (e: PointerEvent<HTMLDivElement>) => { if (gesture.current?.pointer === e.pointerId) finish(true); },
      onLostPointerCapture: (e: PointerEvent<HTMLDivElement>) => { if (gesture.current?.pointer === e.pointerId) finish(true); },
    },
  };
}
