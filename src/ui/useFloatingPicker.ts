import { useLayoutEffect, useRef, useState } from 'react';
import { useEscape } from './useEscape';

/** Float a picker outside the scrollable panel, above the button if it won't fit below. */
export function useFloatingPicker() {
  const [picking, setPicking] = useState(false);
  useEscape(picking, () => setPicking(false));
  const anchor = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ x: number; y: number; above: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!picking) { setSpot(null); return; }
    const picker = box.current!;
    // Keep menu event handling and theme inheritance, but escape its transform and scroll clipping.
    if (typeof picker.showPopover === 'function') {
      picker.popover = 'manual';
      picker.showPopover();
    }
    const b = anchor.current!.getBoundingClientRect(), f = picker.getBoundingClientRect(), gap = 8;
    const x = Math.max(gap, Math.min(innerWidth - f.width - gap, b.left + b.width / 2 - f.width / 2));
    const above = b.bottom + gap + f.height > innerHeight - gap && b.top - gap - f.height >= gap;
    const y = above ? b.top - gap - f.height : b.bottom + gap;
    setSpot({ x: Math.round(x), y: Math.round(Math.max(gap, Math.min(innerHeight - gap - f.height, y))), above });
    const away = (e: Event) => { const t = e.target as Node; if (!box.current?.contains(t) && !anchor.current?.contains(t)) setPicking(false); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('scroll', away, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('scroll', away, true); };
  }, [picking]);
  return { picking, setPicking, anchor, box, spot };
}
