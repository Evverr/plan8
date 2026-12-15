import { useSyncExternalStore, type CSSProperties, type KeyboardEvent } from 'react';
import { INK_RANGE } from '../editor/tools';
import { currentLocale, subscribeLocale } from '../i18n/english';

// Each section takes one third of the track, with 10, 8 and 9 intervals respectively.
export const PEN_MAX = 15;

/** Use the current scale without overwriting a preset saved with the other scale. */
export function penSize(size: number, fine: boolean): number {
  const [min, max] = INK_RANGE.pen;
  return fine ? Math.max(0, Math.min(size, PEN_MAX)) : Math.max(min, Math.min(Math.round(size), max));
}

export function penPosition(size: number): number {
  if (size <= 2) return size / 2;
  if (size <= 6) return 1 + (size - 2) / 4;
  return 2 + (size - 6) / 9;
}

export function penSizeAt(position: number): number {
  if (position <= 1) return Math.round(position * 10) / 5;
  if (position <= 2) return 2 + Math.round((position - 1) * 8) / 2;
  return 6 + Math.round((position - 2) * 9);
}

/** At a boundary the arrow enters the next section using that section's step. */
export function stepPen(size: number, direction: 1 | -1): number {
  const tenths = Math.round(size * 10);
  const side = direction === 1 ? tenths : tenths - 1;
  const step = side < 20 ? 2 : side < 60 ? 5 : 10;
  return penSize((tenths + direction * step) / 10, true);
}

export function PenScale({ size, onChange }: { size: number; onChange: (size: number) => void }) {
  const locale = useSyncExternalStore(subscribeLocale, currentLocale);
  const label = size.toLocaleString(locale) + ' px';
  const position = penPosition(size);
  const keyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(stepPen(size, 1));
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(stepPen(size, -1));
    else return;
    e.preventDefault();
  };
  return (
    <label className="ink-slider">
      <span>Толщина<b>{label}</b></span>
      <input type="range" min={0} max={3} step="any" value={position} aria-label="Толщина"
        aria-valuemax={PEN_MAX} aria-valuenow={size} aria-valuetext={label}
        style={{ '--p': `${position / 3 * 100}%` } as CSSProperties}
        onKeyDown={keyDown} onChange={e => {
          const next = penSizeAt(e.currentTarget.valueAsNumber);
          if (next !== size) onChange(next);
        }} />
    </label>
  );
}
