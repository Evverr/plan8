import { useState } from 'react';
import { TEXT_COLORS } from '../model/types';

/** The A and its palette use the same colour in both toolbars. A mixed selection has no active chip. */
export function textSwatch(ink: string | null) {
  if (!ink) return { color: 'transparent', key: null };
  const key = ink === 'ink' || ink === 'black' ? 'graphite' : ink === 'white' ? '#FFFFFF' : ink;
  const color = ink.startsWith('#') ? ink : TEXT_COLORS[ink] || 'var(--fmt-ink)';
  return { color, key };
}

/** Keep white and near-white chips legible on a light panel, without changing their size. */
export function swatchStyle(background: string) {
  const color = background.toLowerCase().trim();
  const rgb = color.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);
  const white = color === 'white' || color === '#fff' || /^#(?:f[a-f]){3}$/.test(color)
    || (rgb && rgb.slice(1).every(channel => Number(channel) >= 250));
  return white ? { background, boxShadow: 'inset 0 0 0 1px #e9e9e9' } : { background };
}

/** Figma Ato / Color: 36px target, 22px colour, a separate selected-state frame. */
export function ColorChoices({ choices, value, onChange, label = 'Цвет' }: {
  choices: readonly { color: string; name: string }[]; value: string; onChange: (color: string) => void; label?: string;
}) {
  // Duplicate colours in the supplied palette remain separate choices. Only the clicked one is marked.
  const [picked, setPicked] = useState(() => choices.findIndex((c) => c.color.toLowerCase() === value.toLowerCase()));
  const selected = choices[picked]?.color.toLowerCase() === value.toLowerCase()
    ? picked : choices.findIndex((c) => c.color.toLowerCase() === value.toLowerCase());
  return <div className="color-choices" role="group" aria-label={label}>
    {choices.map((choice, index) => <button key={`${index}:${choice.color}`} type="button" className="color-choice"
      aria-label={choice.name} aria-pressed={index === selected}
      onClick={() => { setPicked(index); onChange(choice.color); }}>
      <span style={swatchStyle(choice.color)} />
    </button>)}
  </div>;
}
