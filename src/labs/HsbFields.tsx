import { useState } from 'react';
import type { Hsv } from '../ui/ColorPicker';

const channels = [
  { key: 'h', label: 'H', name: 'Оттенок', max: 360 },
  { key: 's', label: 'S', name: 'Насыщенность', max: 100 },
  { key: 'v', label: 'B', name: 'Яркость', max: 100 },
] as const;

export function HsbFields({ hsv, onPick }: { hsv: Hsv; onPick: (next: Hsv) => void }) {
  const [empty, setEmpty] = useState<keyof Hsv | null>(null);
  return (
    <div className="cp-hsb" data-no-panel-drag>
      {channels.map(({ key, label, name, max }) => {
        const scale = key === 'h' ? 1 : 100;
        return (
          <label key={key}>
            <span>{label}</span>
            <input type="number" inputMode="numeric" min={0} max={max} aria-label={name}
              value={empty === key ? '' : Math.round(hsv[key] * scale)}
              onFocus={e => e.currentTarget.select()}
              onBlur={() => setEmpty(null)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
              onChange={e => {
                const n = e.currentTarget.valueAsNumber;
                if (!Number.isFinite(n)) { setEmpty(key); return; }
                setEmpty(null);
                // Round only the edited channel so the other two retain their full precision.
                onPick({ ...hsv, [key]: Math.min(max, Math.max(0, Math.round(n))) / scale });
              }} />
          </label>
        );
      })}
    </div>
  );
}
