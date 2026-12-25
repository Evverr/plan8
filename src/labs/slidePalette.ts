import type { Editor } from '../editor/editor';
import { SLIDE_WHITE } from '../model/frame';
import { CANVAS_PALETTE, STRONG_COLORS } from '../model/types';
import { activePresentation } from './presentation';

/** A deck has its own background controls. Only its contents share these swatches. */
export function hasSlidePalette(editor: Editor, ids: Iterable<string>) {
  const selection = new Set(ids);
  const deck = activePresentation(editor, editor.shown(), selection);
  return !!deck && !selection.has(deck.id);
}

// Store literal colours: a named swatch such as "blue" means different shades for fill and ink.
export const SLIDE_COLORS: Record<string, string> = Object.fromEntries([
  SLIDE_WHITE, '#000000', ...CANVAS_PALETTE.map(c => c[1]), ...CANVAS_PALETTE.map(c => c[2]),
].map(hex => [hex, hex]));

/** Match existing named colours without rewriting the user's objects. */
export function slideSwatch(value: string | null | undefined, colors: Record<string, string>) {
  if (!value || value === 'none') return value;
  if (value === 'white') return SLIDE_WHITE;
  if (value === 'black' || value === 'ink') return STRONG_COLORS.graphite;
  return (value.startsWith('#') ? value : colors[value])?.toUpperCase();
}
