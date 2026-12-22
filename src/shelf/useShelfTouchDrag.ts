import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

interface Actions {
  lift: (source: HTMLElement) => HTMLElement;
  target: (el: HTMLElement | null, drop: boolean) => void;
  end: () => void;
}

/** WebView doesn't reliably start HTML drag-and-drop on a long press. Leave taps and
 * quick vertical swipes native, then move the same preview and use the desktop drop targets. */
export function useShelfTouchDrag(root: RefObject<HTMLElement | null>, scope: string, actions: Actions) {
  const latest = useRef(actions);
  useLayoutEffect(() => { latest.current = actions; });
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let source: HTMLElement | null = null, preview: HTMLElement | null = null;
    let hold = 0, frame = 0, x = 0, y = 0, startScroll = 0;
    const target = () => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-shelf-drop]') ?? null;
    const reset = () => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      if (source) source.draggable = true;
      if (preview) latest.current.end();
      source = preview = null;
    };
    const position = () => {
      if (!preview) return;
      preview.style.transform = `translate3d(${x - 35}px, ${y - 35}px, 0)`;
      latest.current.target(target(), false);
    };
    const scroll = () => {
      const top = el.querySelector('.shelf-head')?.getBoundingClientRect().bottom ?? 0;
      const dy = y < top + 32 ? y - top - 32 : Math.max(0, y - el.clientHeight + 32);
      if (!dy) return;
      const before = el.scrollTop;
      el.scrollTop += Math.sign(dy) * Math.min(15, Math.ceil(Math.abs(dy) / 3));
      if (before === el.scrollTop) return;
      position();
      frame = requestAnimationFrame(scroll);
    };
    const lift = () => {
      clearTimeout(hold);
      if (!source?.isConnected || el.scrollTop !== startScroll) { reset(); return; }
      preview = latest.current.lift(source);
      preview.classList.add('by-touch');
      position();
    };
    const down = (e: TouchEvent) => {
      if (e.touches.length !== 1) { reset(); return; }
      if (!(e.target instanceof Element)) return;
      source = e.target.closest<HTMLElement>('a[data-shelf-item]');
      if (!source) return;
      source.draggable = false;
      x = e.touches[0].clientX; y = e.touches[0].clientY;
      startScroll = el.scrollTop;
      hold = window.setTimeout(lift, 260);
    };
    const move = (e: TouchEvent) => {
      if (!source) return;
      if (!e.cancelable || e.touches.length !== 1) { reset(); return; }
      const t = e.touches[0];
      if (!preview) {
        const dx = Math.abs(t.clientX - x), dy = Math.abs(t.clientY - y);
        if (Math.max(dx, dy) < 8) return;
        // Allow both horizontal navigation and vertical scrolling until the long press lifts a row.
        if (source.closest('.shelf-columns') || (dy >= dx && el.scrollHeight > el.clientHeight)) { reset(); return; }
        lift();
        if (!preview) return;
      }
      e.preventDefault();
      x = t.clientX; y = t.clientY;
      position();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scroll);
    };
    const up = (e: TouchEvent) => {
      if (preview) {
        if (e.cancelable) e.preventDefault();
        latest.current.target(target(), true);
      }
      reset();
    };
    const menu = (e: Event) => { if (source) e.preventDefault(); };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', reset);
    el.addEventListener('contextmenu', menu);
    window.addEventListener('blur', reset);
    return () => {
      reset();
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', reset);
      el.removeEventListener('contextmenu', menu);
      window.removeEventListener('blur', reset);
    };
  }, [root, scope]);
}
