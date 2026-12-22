import { describe, expect, it } from 'vitest';
import { quickMatches } from '../src/labs/quickChoices';

describe('quick create', () => {
  const choices = [{ label: 'Прямоугольник', aliases: ['Фигуры', 'Квадрат'] },
    { label: 'Треугольник', aliases: ['Фигуры'] }, { label: 'Угол' }, { label: 'Ёлка' }];

  it('only suggests after typing, with exact matches first', () => {
    expect(quickMatches(choices, '   ')).toEqual([]);
    expect(quickMatches(choices, '  УГОЛ ').map(m => m.choice.label)).toEqual(['Угол', 'Прямоугольник', 'Треугольник']);
    expect(quickMatches(choices, 'елк')[0]).toMatchObject({ before: '', match: 'Ёлк', after: 'а' });
  });
  it('shows the matched group or synonym alongside the actual item', () => {
    expect(quickMatches(choices, 'фиг').map(m => m.match + m.after)).toEqual(['Фигуры · Прямоугольник', 'Фигуры · Треугольник']);
    expect(quickMatches(choices, 'квад')[0].choice).toBe(choices[0]);
    expect(quickMatches([{ label: 'Rectangle' }], 'ang')[0]).toMatchObject({ before: 'Rect', match: 'ang', after: 'le' });
  });
});
