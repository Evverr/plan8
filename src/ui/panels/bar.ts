import { useEffect, useLayoutEffect } from 'react';
import { EDGE } from '../../layout';
import type { useSortable } from '../sortable';
import { usePlacement } from './placement';
import { useGrip, type Grips } from './grip';
import { dragAlong, overPanels, usePanelNumber } from './store';

/** A bar along the top or bottom of the screen: the top bar or the zoom bar. */
export interface BarSetup {
  /** Its name in the page: data-<name> says it's at the other edge ("low" or "high"), and
   *  --<name>-l / --<name>-r are its left end and its right end's distance from the screen's right,
   *  for what stands by it (the board menu, the map, the hints). */
  name: 'topbar' | 'zoom';
  /** The edge it stands by unless moved, and the end of the screen it stands from. */
  home: 'top' | 'bottom';
  from: 'left' | 'right';
  /** Where its place, its length and its being at the other edge are kept. */
  keys: { x: string; w: string; far: string };
  docked: boolean;
}

/**
 * A bar moved and made shorter by hand: dragging its left end moves it along its edge, or over to the
 * other edge of the screen once past the middle; dragging its right end makes it shorter or longer,
 * what doesn't fit going under "more". Never over another panel. Once moved (or resized), it stands
 * from its left end.
 */
export function useBar(sort: ReturnType<typeof useSortable>, s: BarSetup) {
  const { ref } = sort;
  const [topPriority] = usePanelNumber('planx-topbar-priority');
  const [x, setX] = usePanelNumber(s.keys.x);
  const [w, setW] = usePanelNumber(s.keys.w);
  const [far, setFar] = usePanelNumber(s.keys.far);
  useLayoutEffect(() => {
    const el = ref.current, root = document.documentElement;
    const r = el?.getBoundingClientRect();
    if (!r || !r.width) {
      root.style.removeProperty(`--${s.name}-l`);
      root.style.removeProperty(`--${s.name}-r`);
    } else {
      root.style.setProperty(`--${s.name}-l`, `${Math.round(r.left)}px`);
      root.style.setProperty(`--${s.name}-r`, `${Math.round(innerWidth - r.right)}px`);
    }
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => window.dispatchEvent(new Event('planx:side-panels')));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  useEffect(() => {
    document.documentElement.dataset[s.name] = far ? (s.home === 'top' ? 'low' : 'high') : '';
    window.dispatchEvent(new Event('planx:side-panels'));
  }, [far, x, s.name, s.home]);

  const high = s.home === 'top';
  const onTop = high !== !!far;
  const inset = s.docked ? 0 : EDGE;
  const slot = usePlacement(s.name, () => {
    const el = ref.current, widths = sort.lengths.current;
    if (!el || !el.offsetHeight || !widths.length) return null;
    const lengths = widths.filter(n => w === null || n <= Math.ceil(w));
    return { id: s.name, side: onTop ? 'top' : 'bottom', inset, thickness: el.offsetHeight,
      preferStart: !!topPriority && s.name === 'topbar' && onTop && (x === null || x <= EDGE),
      at: x ?? (s.from === 'right' ? 'end' : 'start'), lengths: lengths.length ? lengths : [widths[0]] };
  });

  const grips: Grips = {
    left: {
      cursor: 'move',
      start: () => {
        const r = ref.current!.getBoundingClientRect();
        return {
          move: (dx, dy) => {
            const { at, past } = dragAlong(r, dx, dy, 'x'), f = high ? past : !past;
            // Where that puts it (12px from the edge, as every panel): not over another panel; it
            // stays where it last could be.
            const onTop = high !== f, gap = s.docked ? 0 : EDGE;
            if (overPanels({ left: at, top: onTop ? gap : innerHeight - gap - r.height, width: r.width, height: r.height }, ref.current)) return;
            setX(at);
            setFar(f ? 1 : null);
          },
          done: () => {},
        };
      },
    },
    right: {
      cursor: 'ew-resize',
      start: () => {
        const r = ref.current!.getBoundingClientRect();
        // Its left end holds still while the right one follows the pointer.
        setX(r.left);
        return {
          move: (dx) => {
            // Not over another panel: it stops short of it.
            let len = Math.max(0, r.width + dx);
            const over = (v: number) => overPanels({ left: r.left, top: r.top, width: v, height: r.height }, ref.current);
            while (len > 0 && len > r.width && over(len)) len -= 4;
            setW(len);
          },
          // Settles at the length it shows; with nothing left over, it's as long as it needs.
          done: () => {
            const el = ref.current;
            setW(el?.querySelector(':scope > .more-wrap') ? el.getBoundingClientRect().width : null);
          },
        };
      },
    },
  };
  const grip = useGrip(ref, grips);
  return {
    grip,
    style: {
      left: slot?.at ?? x ?? undefined, right: slot || x !== null ? 'auto' : undefined,
      // Measure the natural title width even when the viewport is temporarily narrow.
      maxWidth: 'none', width: 'max-content',
      top: slot && slot.inset !== inset ? (onTop ? slot.inset : `calc(100% - var(--bar-h) - ${slot.inset}px)`) : undefined,
    },
    space: slot?.length ?? Infinity,
    /** Which way its "more" popover opens: away from its edge. */
    place: (onTop ? 'below' : 'above') as 'below' | 'above',
  };
}
