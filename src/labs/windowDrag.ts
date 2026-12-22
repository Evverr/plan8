import { personalApp } from './desktop';

// An optional browser helper can claim a drag synchronously. Ordinary tabs
// retain their existing marquee, including when the helper is unavailable.
export function canDragWindow(): boolean {
  return typeof window !== 'undefined' && (personalApp() ||
    !window.dispatchEvent(new Event('planx:window-drag-available', { cancelable: true })));
}

export function startWindowDrag(surface: HTMLElement, down: PointerEvent): boolean {
  if (!down.isTrusted || down.pointerType !== 'mouse' || down.button !== 0 ||
      !down.metaKey || down.ctrlKey || down.shiftKey || down.altKey || document.fullscreenElement) return false;
  const native = personalApp();
  if (!native && surface.dispatchEvent(new Event('planx:window-drag', { bubbles: true, cancelable: true }))) return false;

  const dx = down.screenX - window.screenX, dy = down.screenY - window.screenY;
  const drag = new AbortController();
  const options = { signal: drag.signal, capture: true };
  const finish = (event?: PointerEvent) => {
    if (event && event.pointerId !== down.pointerId) return;
    drag.abort();
    surface.classList.remove('panning');
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId || !event.isTrusted) return;
    // Moving the OS window can also emit a hover event underneath it.
    if (!(event.buttons & 1)) return;
    if (native) window.moveTo(Math.round(event.screenX - dx), Math.round(event.screenY - dy));
    event.stopPropagation();
  };
  surface.classList.add('panning');
  window.addEventListener('pointermove', move, options);
  // A moving window can lose pointer capture while the mouse is still down.
  // Track the press at window level and retire it before any new press.
  for (const type of ['pointerup', 'pointercancel', 'pointerdown'] as const)
    window.addEventListener(type, finish, options);
  window.addEventListener('blur', () => finish(), { signal: drag.signal });
  window.addEventListener('pagehide', () => finish(), options);
  down.preventDefault();
  return true;
}
