import { describe, expect, it } from 'vitest';
import { fitTextEnd, onTextArrow, textBoxOverflow, type TextLayout } from '../src/canvas/text';

describe('text boxes outside editing', () => {
  const layout: TextLayout = { lines: ['One', 'Two', 'Three'], size: 16, lineHeight: 22 };
  it('keeps the click target on the arrow, clear of the corner resize handle and text', () => {
    const hit = (dx: number, dy: number) => onTextArrow(dx, dy, 16, 120, 45);
    expect(hit(7, 7)).toBe(true);
    expect(hit(0, 0)).toBe(false);
    expect(hit(-3, -3)).toBe(false);
    expect(hit(18, 7)).toBe(false);
  });
  it('keeps all text when it fits and does not change the layout on resize', () => {
    expect(textBoxOverflow(layout, 120, 66)).toBeNull();
    expect(textBoxOverflow(layout, 120, 66, true)).toBeNull();
    expect(layout.lines).toEqual(['One', 'Two', 'Three']);
  });

  it('reserves space beside the ellipsis only for a selected box with a nearby arrow', () => {
    expect(textBoxOverflow(layout, 120, 45)).toEqual({ count: 2, arrow: 0, reserve: 0 });
    const end = textBoxOverflow(layout, 120, 45, true)!;
    expect(end.count).toBe(2);
    expect(end.arrow).toBeGreaterThan(0);
    expect(end.reserve).toBeGreaterThan(end.arrow);
    expect(textBoxOverflow(layout, 120, 63, true)).toEqual({ count: 2, arrow: end.arrow, reserve: 0 });
    expect(textBoxOverflow(layout, 120, 45, false)).toEqual({ count: 2, arrow: 0, reserve: 0 });
    expect(layout.lines).toEqual(['One', 'Two', 'Three']);
  });

  it('counts complete rows with different font sizes, even if no line fits', () => {
    const rows = [22, 35, 22].map(height => ({ size: 16, height, width: 50, baseline: 18 }));
    expect(textBoxOverflow({ ...layout, rows }, 120, 56)?.count).toBe(1);
    expect(textBoxOverflow({ ...layout, rows }, 120, 57)?.count).toBe(2);
    expect(textBoxOverflow({ ...layout, rows }, 120, 17)?.count).toBe(0);
    expect(textBoxOverflow({ ...layout, rows }, 120, 17, true)?.arrow).toBeGreaterThan(0);
    expect(textBoxOverflow({ ...layout, rows }, 120, 79)).toBeNull();
  });

  it('keeps short lines, trims a long line before the dots and never splits an emoji', () => {
    const measure = (s: string) => s.length;
    expect(fitTextEnd('Текст', 8, measure)).toBe('Текст');
    expect(fitTextEnd('One two', 4, measure)).toBe('One');
    expect(fitTextEnd('Я 👩‍💻 здесь', 5, measure)).toBe('Я');
    expect(fitTextEnd('Длинная строка', 0, measure)).toBe('');
  });
});
