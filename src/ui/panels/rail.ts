import { useEffect, type CSSProperties } from 'react';
import { usePlacement } from './placement';
import { EDGE, panelRoomBeforeNext, shownRects } from '../../layout';
import { isSeparator, type useSortable } from '../sortable';
import { useGrip } from './grip';
import { dragAlong, overPanels, usePanelNumber } from './store';

/** An upright panel: the tool rail, or another like it. */
export interface RailSetup {
  /** Its name in the page: data-<name> says it's at the other edge ("right" or "left"). */
  name: string;
  /** The edge it stands by unless moved. */
  home: 'left' | 'right';
  /** Where its chosen length, its top and its being at the other edge are kept. */
  keys: { cap: string; top: string; far: string };
  /** Which of its buttons are on it now, when not all of them are. */
  present?: (key: string) => boolean;
}

/** The tool rail's. */
const TOOL_RAIL: RailSetup = { name: 'rail', home: 'left', keys: { cap: 'planx-tools-cap', top: 'planx-tools-top', far: 'planx-tools-right' } };

/**
 * The tool rail's place and length: centred on the screen by default, as long as the screen allows
 * (what doesn't fit goes under its "more" button). By its top edge it moves up or down the screen,
 * and over to the other edge (or back) once past the middle, keeping its length; by its bottom edge
 * it gets longer or shorter a button at a time, down to a single one. Never over another panel.
 * `all` is what's on the rail, in order.
 */
export function useRail(sort: ReturnType<typeof useSortable>, all: string[], s: RailSetup = TOOL_RAIL) {

  // How many of its elements the rail keeps, as chosen by dragging its bottom edge; Infinity for all.
  const [capKept, setCapKept] = usePanelNumber(s.keys.cap);
  const cap = capKept && capKept > 0 ? capKept : Infinity;
  const setCap = (n: number) => setCapKept(n === Infinity ? null : n);
  // Where its top is, once it's been moved (or made longer or shorter) by hand; till then (null)
  // it's centred on the screen.
  const [top, setTop] = usePanelNumber(s.keys.top);
  const [far, setFar] = usePanelNumber(s.keys.far);
  const right = (s.home === 'right') !== !!far;
  // Room kept clear above it (the top bar, 12px off the edge and 12px from the rail) and as much
  // below it, whatever size the panels are.
  const clear = 24 + (document.querySelector<HTMLElement>('.topbar')?.offsetHeight || 52);
  useEffect(() => {
    document.documentElement.dataset[s.name] = far ? (s.home === 'left' ? 'right' : 'left') : '';
    window.dispatchEvent(new Event('planx:side-panels'));
  }, [far, top, s.name, s.home]);

  // Measure once, including separators even when they are currently under “more”.
  const heightsForRail = (): number[] => {
    const el = sort.ref.current, btn = el?.querySelector<HTMLElement>('.fb');
    if (!el || !btn || !btn.offsetHeight) return [];
    const cs = getComputedStyle(el), gap = parseFloat(cs.rowGap) || 0;
    const sep = Math.round(7 * (parseFloat(cs.getPropertyValue('--k')) || 1));
    const button = btn.offsetHeight;
    let length = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), last = length;
    return all.map((key, i) => {
      length += (i ? gap : 0) + (isSeparator(key) ? sep : button);
      if (!isSeparator(key)) last = length;
      return i === all.length - 1 ? length : last + gap + button;
    });
  };
  // Centred: clear of the top bar above and as far from the bottom edge. Put by hand: from there down
  // to near the bottom.
  const room = (from = top) => {
    const el = sort.ref.current, r = el?.getBoundingClientRect();
    const screen = from === null ? innerHeight - clear * 2 : innerHeight - EDGE - from;
    if (!el || !r) return screen;
    const at = from ?? r.top;
    const neighbours = shownRects('.topbar, .bar.zoom, .tools', el);
    return Math.min(screen, panelRoomBeforeNext({ left: r.left, top: at, width: r.width, height: r.height }, neighbours, innerHeight, 'y'));
  };
  const slot = usePlacement(s.name, () => {
    const el = sort.ref.current;
    if (!el || !el.offsetWidth || !all.length) return null;
    const lengths = heightsForRail().slice(0, cap);
    if (!lengths.length) return null;
    return { id: s.name, side: right ? 'right' : 'left', inset: el.classList.contains('docked') ? 0 : EDGE,
      thickness: el.offsetWidth, at: top ?? 'center', lengths };
  });
  const fit = slot?.count ?? cap;
  useEffect(() => { window.dispatchEvent(new Event('planx:side-panels')); }, [fit]);

  const grip = useGrip(sort.ref, {
    top: {
      cursor: 'move',
      start: () => {
        const r = sort.ref.current!.getBoundingClientRect();

        return {
          move: (dx, dy) => {
            const { at, past } = dragAlong(r, dx, dy, 'y');
            // Not over another panel: it stays where it last could be.
            const margin = right ? innerWidth - r.right : r.left;
            if (overPanels({ left: past ? innerWidth - margin - r.width : margin, top: at, width: r.width, height: r.height }, sort.ref.current)) return;
            setTop(at);
            setFar(past !== (s.home === 'right') ? 1 : null);
          },
          done: () => {},
        };
      },
    },
    bottom: {
      cursor: 'ns-resize',
      start: () => {
        const r = sort.ref.current!.getBoundingClientRect();
        const heights = heightsForRail();
        sort.visible(s.present, fit);
        // A centred rail stays where it is from now on, its top held, and the edge keeps up with the pointer.
        setTop(r.top);
        return {
          move: (_, dy) => {
            const want = r.height + dy;
            let best = 0, most = 0;
            heights.forEach((h, i) => {
              if (h > room(r.top)) return;
              most = i;
              // Not over another panel.
              if (h > r.height && overPanels({ left: r.left, top: r.top, width: r.width, height: h }, sort.ref.current)) return;
              // Of lengths alike (the last button in place of "more"), the one with more buttons.
              if (Math.abs(h - want) <= Math.abs(heights[best] - want)) best = i;
            });
            // As long as the screen allows is all of it: on a taller screen it's longer again.
            setCap(best >= most ? Infinity : best + 1);
          },
          done: () => {},
        };
      },
    },
  });

  return {
    grip,
    /** How many of its elements the rail shows (Infinity for all). */
    fit,
    /** The room kept clear above it, which its "more" column stays under too. */
    clear,
    style: slot ? { top: slot.at, bottom: 'auto', transform: 'none',
      left: right ? `calc(100% - var(--rail-w) - ${slot.inset}px)` : slot.inset } as CSSProperties : undefined,
  };
}
