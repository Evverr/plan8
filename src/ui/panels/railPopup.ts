import { EDGE } from '../../layout';

export interface ScreenRect { left: number; right: number; top: number; bottom: number; width: number; height: number }
export interface RailAnchor { button: ScreenRect; rail: ScreenRect; viewportWidth?: number }
export interface RailPopupPlacement { side: 'left' | 'right'; left: number | 'auto'; right: number | 'auto' }

const rect = (value: DOMRect): ScreenRect => ({
  left: value.left, right: value.right, top: value.top, bottom: value.bottom, width: value.width, height: value.height,
});

/** Finds the actual rail shell, including when the item lives in that rail's overflow popup. */
export function railAnchorFromButton(button: HTMLElement): RailAnchor {
  const host = button.closest<HTMLElement>('.tools, .tools-more');
  const rail = host?.classList.contains('tools')
    ? host
    : host?.classList.contains('labs-more')
      ? document.querySelector<HTMLElement>('.tools.labs-rail')
      : document.querySelector<HTMLElement>('.tools:not(.labs-rail)');
  const buttonRect = button.getBoundingClientRect();
  return { viewportWidth: window.innerWidth, button: rect(buttonRect), rail: rect(rail?.getBoundingClientRect() ?? buttonRect) };
}

/** Places a popup 12px from the rail, toward the board, whichever edge the rail currently uses. */
export function railPopupPlacement(anchor: RailAnchor, viewportWidth: number, gap = EDGE): RailPopupPlacement {
  // A saved client rect and its viewport must come from the same layout.
  const width = anchor.viewportWidth ?? viewportWidth;
  const side = anchor.rail.left + anchor.rail.width / 2 < width / 2 ? 'left' : 'right';
  return side === 'left'
    ? { side, left: Math.round(anchor.rail.right + gap), right: 'auto' }
    : { side, left: 'auto', right: Math.round(width - anchor.rail.left + gap) };
}
