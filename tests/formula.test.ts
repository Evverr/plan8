import { describe, expect, it } from 'vitest';
import { cleanLatex, formulaBox, safeLatex, LIMIT } from '../src/labs/formula/model';
import { DEFAULTS, type Item } from '../src/model/types';
import { opacityPatch } from '../src/editor/opacity';

describe('board formulas', () => {
  it('accepts pasted inline and display expressions without the delimiters', () => {
    for (const input of [' $x^2$ ', '$$x^2$$', '\\[ x^2 \\]', '\\(x^2\\)', 'x^2'])
      expect(cleanLatex(input)).toBe('x^2');
    expect(safeLatex('\\frac{1}{\\sqrt{x^2+y^2}}')).toBe(true);
    expect(safeLatex('\\{x\\}')).toBe(true);
  });

  it('rejects incomplete groups, excessive input and external commands', () => {
    for (const bad of ['{x', 'x}', 'x'.repeat(LIMIT + 1), '{'.repeat(33) + '}'.repeat(33),
      '\\href{https://example.org}{x}', '\\includegraphics{x}', '\\htmlStyle{color:red}{y}', '\\def\\x{x}'])
      expect(safeLatex(bad)).toBe(false);
  });

  it('avoids occupied rows, preserves centre and scale on edit, and supports opacity', () => {
    const f = { width: 200, height: 50, latex: 'E=mc^2', mask: '' };
    const screen = { x: 150, y: 300, w: 800, h: 500 };
    const first = formulaBox(f, screen, []);
    expect(first).toEqual({ x: 450, y: 525, w: 200, h: 50 });
    expect(Math.abs(formulaBox(f, screen, [first]).y - first.y)).toBeGreaterThanOrEqual(50);
    const old: Item = { ...DEFAULTS.formula, type: 'formula', id: 'e', z: 1, formula: f, x: 20, y: 60, w: 400, h: 100 };
    expect(formulaBox({ ...f, width: 120, height: 60 }, screen, [], old)).toEqual({ x: 100, y: 50, w: 240, h: 120 });
    expect(opacityPatch(old, 'icon', .6)).toEqual({ fo: .6 });
  });
});
