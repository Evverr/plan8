import { useLayoutEffect, useRef, type PointerEvent } from 'react';

/** A click advances once. A held pointer repeats until released or advance reaches a limit. */
export function useStepButtons(advance: (direction: 1 | -1) => boolean) {
  const latest = useRef(advance);
  const timer = useRef<number | undefined>(undefined);
  const repeated = useRef(false);
  const heldRow = useRef<Element | null>(null);
  useLayoutEffect(() => { latest.current = advance; });

  function stop() {
    heldRow.current?.classList.remove('number-stepping');
    heldRow.current = null;
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }
  useLayoutEffect(() => {
    window.addEventListener('blur', stop);
    return () => { stop(); window.removeEventListener('blur', stop); };
  }, []);

  return (direction: 1 | -1) => ({
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      // A long press can otherwise select the nearest label on tablets.
      e.preventDefault();
      stop();
      const button = e.currentTarget;
      button.closest('.number-field')?.querySelector('input')?.blur();
      heldRow.current = button.closest('.menu-row, .params-inline') ?? button.parentElement;
      heldRow.current?.classList.add('number-stepping');
      repeated.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
      const repeat = () => {
        if (!latest.current(direction)) return;
        repeated.current = true;
        if (heldRow.current) timer.current = window.setTimeout(repeat, 1000 / 6);
      };
      timer.current = window.setTimeout(repeat, 450);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // A hold already applied its steps. Keyboard activation still counts as one click.
    onClick(e: React.MouseEvent) {
      if (!repeated.current || e.detail === 0) advance(direction);
    },
  });
}
