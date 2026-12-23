import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { Editor } from '../editor/editor';
import { currentLocale } from '../i18n/english';
import { useNumberDrag } from './useNumberDrag';

interface Props {
  editor: Editor;
  label: string;
  value: number;
  mixed?: boolean;
  min: number;
  max: number;
  step?: 1 | 0.1;
  unit?: string;
  hideSteps?: boolean;
  onChange: (value: number) => void;
}

/** Keep native keyboard stepping, with visible controls for mouse and touch. */
export function NumberField({ editor, label, value, mixed, min, max, unit, hideSteps, step: increment = 1, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  // Allow an unfinished number below the minimum, e.g. the first digit of 12 corners.
  const [partial, setPartial] = useState<string | null>(null);
  // Drag and repeat in whole steps to avoid accumulating floating-point errors.
  const decimal = increment === 0.1;
  const scale = decimal ? 10 : 1;
  const offset = (n: number, steps: number) => decimal ? (Math.round(n * scale) + steps) / scale : n + steps;
  const drag = useNumberDrag(value * scale, min * scale, max * scale, next => {
    setPartial(null);
    onChange(next / scale);
  }, editor);

  const change = (next: number) => onChange(Math.max(min, Math.min(max, next)));
  const formatted = decimal ? value.toFixed(1).replace('.', currentLocale() === 'ru' ? ',' : '.') : value;
  const parsed = decimal && partial && /^\d*[.,]?\d+$/.test(partial.trim()) ? Number(partial.replace(',', '.')) : undefined;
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
        const next = Math.max(current.min, Math.min(current.max, offset(current.value, direction)));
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
      if (!repeated.current || e.detail === 0) change(offset(value, direction));
    },
  });

  return (
    <span className="menu-input" data-no-panel-drag onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <span className="number-field">
        <input className="input-compact" type={decimal ? 'text' : 'number'} inputMode={decimal ? 'decimal' : 'numeric'}
          {...(decimal && { role: 'spinbutton', 'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': mixed ? undefined : value })}
          readOnly={editor.tool === 'smart' && !editing}
          onFocus={e => { e.currentTarget.readOnly = false; setEditing(true); }}
          onBlur={() => {
            if (parsed !== undefined) change(offset(parsed, 0));
            setEditing(false);
            setPartial(null);
          }}
          onKeyDown={decimal ? e => {
            if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              setPartial(null);
              change(offset(parsed ?? value, e.key === 'ArrowUp' ? 1 : -1));
            }
          } : undefined}
          {...drag}
          min={min} max={max} step={increment} aria-label={label} placeholder={mixed ? '—' : undefined} value={partial ?? (mixed ? '' : formatted)} onChange={e => {
            const raw = e.target.value;
            if (decimal) { setPartial(raw); return; }
            // A leading minus is an empty value until the first digit is typed.
            if (min < 0 && raw === '') { setPartial(''); return; }
            setPartial(min > 0 && Number(raw) < min ? raw : null);
            change(Number(raw) || 0);
          }} />
        {!hideSteps && <span className="number-steps">
          <button type="button" aria-label={`Увеличить: ${label}`} disabled={value >= max} {...step(1)} />
          <button type="button" aria-label={`Уменьшить: ${label}`} disabled={value <= min} {...step(-1)} />
        </span>}
      </span>
      {unit && <i>{unit}</i>}
    </span>
  );
}
