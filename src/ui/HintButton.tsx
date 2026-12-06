import { popupText } from './popupText';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PanelIcon } from './PanelIcon';

/** A small reusable question mark that opens a short explanation beside itself. */
export function HintButton({ text, className = '' }: { text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const close = () => { setOpen(false); setBelow(false); };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!open || !pop) return;
    const place = () => {
      pop.style.left = '';
      const box = pop.getBoundingClientRect();
      const shift = Math.max(8 - box.left, Math.min(0, window.innerWidth - 8 - box.right));
      if (shift) pop.style.left = `calc(50% + ${shift}px)`;
    };
    place();
    if (pop.getBoundingClientRect().top < 8) setBelow(true);
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);
  return (
    <div ref={ref} className={'hint-button ' + className} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="hint-trigger" aria-label="Подсказка" aria-expanded={open}
        onClick={() => { if (open) close(); else { setBelow(false); setOpen(true); } }}>
        <PanelIcon name="question" />
      </button>
      {open && (
        <div ref={popRef} className={'pop hint-pop message-pop ' + (below ? 'below' : '')} role="dialog" aria-label="Подсказка">
          <p>{popupText(text)}</p>
          <div className="row"><button type="button" className="btn primary" onClick={close}>Понятно</button></div>
        </div>
      )}
    </div>
  );
}
