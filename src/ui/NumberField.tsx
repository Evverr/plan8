import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useLabs } from '../labs/labs';

interface Props {
  smart: boolean;
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (value: number) => void;
}

/** Keep native keyboard stepping, with visible controls for mouse and touch. */
export function NumberField({ smart, label, value, min, max, unit, onChange }: Props) {
  const { stylusOnly } = useLabs();
  const guardPen = smart || stylusOnly;
  const [editing, setEditing] = useState(false);
  // Allow an unfinished number below the minimum, e.g. the first digit of 12 corners.
  const [partial, setPartial] = useState<string | null>(null);
  const penTap = useRef<{ x: number; y: number } | null>(null);

  // An idle editable input can attract tablet handwriting even when the pen
  // is aiming for a neighbouring step button. Unlock only for deliberate input.
  function beginInput(e: PointerEvent<HTMLInputElement>) {
    if (!guardPen || e.pointerType !== 'pen') return;
    e.preventDefault();
    e.currentTarget.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    penTap.current = { x: e.clientX, y: e.clientY };
  }
  function trackPen(e: PointerEvent<HTMLInputElement>) {
    const start = penTap.current;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) penTap.current = null;
  }
  function endInput(e: PointerEvent<HTMLInputElement>) {
    if (e.pointerType !== 'pen') return;
    trackPen(e);
    if (!penTap.current) return;
    penTap.current = null;
    e.currentTarget.readOnly = false;
    e.currentTarget.focus();
    setEditing(true);
  }

  const change = (next: number) => onChange(Math.max(min, Math.min(max, next)));
  const latest = useRef({ value, min, max, onChange });
  const timer = useRef<number | undefined>(undefined);
  const repeated = useRef(false);
  const heldRow = useRef<Element | null>(null);
  useLayoutEffect(() => { latest.current = { value, min, max, onChange }; });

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

  const step = (direction: 1 | -1) => ({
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
        const current = latest.current;
        const next = Math.max(current.min, Math.min(current.max, current.value + direction));
        if (next === current.value) return;
        repeated.current = true;
        timer.current = window.setTimeout(repeat, 1000 / 6);
        current.onChange(next);
      };
      timer.current = window.setTimeout(repeat, 450);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // A hold already applied its steps. Keyboard activation still counts as one click.
    onClick(e: React.MouseEvent) {
      if (!repeated.current || e.detail === 0) change(value + direction);
    },
  });

  return (
    <span className="menu-input" data-no-panel-drag onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <span className="number-field">
        <input className="input-compact" type="number" inputMode="numeric"
          readOnly={guardPen && !editing}
          onFocus={e => { e.currentTarget.readOnly = false; setEditing(true); }}
          onBlur={() => { setEditing(false); setPartial(null); }}
          onPointerDown={beginInput} onPointerMove={trackPen} onPointerUp={endInput}
          onLostPointerCapture={() => { penTap.current = null; }}
          min={min} max={max} step={1} aria-label={label} value={partial ?? value} onChange={e => {
            const raw = e.target.value;
            setPartial(min > 0 && Number(raw) < min ? raw : null);
            change(Number(raw) || 0);
          }} />
        <span className="number-steps">
          <button type="button" aria-label={`Увеличить: ${label}`} disabled={value >= max} {...step(1)} />
          <button type="button" aria-label={`Уменьшить: ${label}`} disabled={value <= min} {...step(-1)} />
        </span>
      </span>
      {unit && <i>{unit}</i>}
    </span>
  );
}
