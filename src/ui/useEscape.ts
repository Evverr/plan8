import { useLayoutEffect, useRef } from 'react';

// The last layer opened owns Escape. Re-renders (e.g. call levels) must not reorder layers.
type Layer = { current: () => void };
const layers: Layer[] = [];

function dismissTop(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  // Leave the native cancel action to the browser, including AI deletion confirmations.
  if (event.isComposing || document.querySelector('dialog[open]')) {
    event.stopImmediatePropagation();
    return;
  }
  const top = layers[layers.length - 1];
  if (!top) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) top.current();
}

/** Register once per open popup or submenu. When the stack is empty the editor handles Escape. */
export function useEscape(active: boolean, dismiss: () => void) {
  const layer = useRef(dismiss);
  useLayoutEffect(() => { layer.current = dismiss; });
  useLayoutEffect(() => {
    if (!active) return;
    if (!layers.length) window.addEventListener('keydown', dismissTop, true);
    layers.push(layer);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (!layers.length) window.removeEventListener('keydown', dismissTop, true);
    };
  }, [active]);
}
