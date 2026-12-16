import type { PointerEvent } from 'react';

/** Measure on hover so a resize, a renamed item or a two-line clamp is reflected immediately. */
export function truncatedTitle({ currentTarget: el }: PointerEvent<HTMLElement>) {
  // On the board Tooltips takes over the native title and stores it as data-tip.
  delete el.dataset.tip;
  if (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) {
    el.title = el.textContent ?? '';
  } else {
    el.removeAttribute('title');
  }
}
