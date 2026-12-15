import { expect, it } from 'vitest';
import { penPosition, penSize, penSizeAt, stepPen } from '../src/labs/penScale';

it('spaces the three pen ranges equally and snaps to every width in both directions', () => {
  const widths = [
    0, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2,
    2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6,
    7, 8, 9, 10, 11, 12, 13, 14, 15,
  ];
  expect([0, 2, 6, 15].map(penPosition)).toEqual([0, 1, 2, 3]);
  for (const [i, width] of widths.entries()) {
    const position = penPosition(width);
    expect(penSizeAt(Math.max(0, position - 0.04))).toBe(width);
    expect(penSizeAt(Math.min(3, position + 0.04))).toBe(width);
    expect(stepPen(width, -1)).toBe(widths[i - 1] ?? 0);
    expect(stepPen(width, 1)).toBe(widths[i + 1] ?? 15);
  }
});

it('fits saved presets to the active pen scale', () => {
  expect(penSize(24, true)).toBe(15);
  expect(penSize(24, false)).toBe(24);
  expect(penSize(0, false)).toBe(1);
  expect(penSize(2.5, false)).toBe(3);
  expect(penSize(2.5, true)).toBe(2.5);
});
