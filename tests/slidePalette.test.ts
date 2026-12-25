import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import { Editor } from '../src/editor/editor';
import { FILLS, STRONG_COLORS } from '../src/model/types';
import { setLocale } from '../src/i18n/english';
import { ColorSwatches } from '../src/ui/ColorSwatches';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
// These checks render the closed picker, without a browser floating layer.
vi.mock('../src/ui/useFloatingPicker', () => ({ useFloatingPicker: () => ({ picking: false }) }));
afterAll(() => vi.unstubAllGlobals());

function buttons(slide: boolean, current: string, colors = STRONG_COLORS) {
  const html = renderToStaticMarkup(createElement(ColorSwatches, {
    editor: new Editor(new Board()), label: colors === FILLS ? 'Заливка' : 'Цвет текста',
    colors, slide, current, onColor: () => {},
  }));
  return [...html.matchAll(/<button [^>]+>/g)].map(m => m[0]);
}

describe('slide colour controls', () => {
  it('starts with white and black, keeps a single picker and never offers transparent text', () => {
    const chips = buttons(true, '#ffffff');
    expect(chips).toHaveLength(23);
    expect(chips[0]).toContain('Цвет текста: Белый');
    expect(chips[1]).toContain('Цвет текста: Чёрный');
    expect(chips.filter(c => c.includes(' on"'))).toEqual([chips[0]]);
    expect(chips.at(-1)).toContain('свой цвет');
    expect(buttons(false, 'blue')).toHaveLength(11);
  });

  it('allows no fill, keeps custom shades selected and localises both new swatches', () => {
    vi.stubGlobal('document', { documentElement: {} });
    try {
      setLocale('en');
      const chips = buttons(true, '#123456', FILLS);
      expect(chips).toHaveLength(24);
      expect(chips[0]).toContain('Fill: White');
      expect(chips[1]).toContain('Fill: Black');
      expect(chips.at(-2)).toContain('Fill: none');
      expect(chips.at(-1)).toContain('Fill: custom colour');
      expect(chips.at(-1)).toContain('custom on');
    } finally {
      setLocale('ru');
    }
  });
});
