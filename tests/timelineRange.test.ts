import { expect, it } from 'vitest';
import { dayOf, TL_PAD, taskDateRange } from '../src/canvas/timeline';
import type { Item } from '../src/model/types';

it('uses the last occupied day, including half days and calendar boundaries', () => {
  const tl = { x: 31, tl: '2026-12-12', ts: 2 } as Item;
  const x = tl.x + TL_PAD, day = dayOf(tl);
  expect(taskDateRange(tl, { x, w: day * 5 })).toBe('12 декабря - 16 декабря');
  expect(taskDateRange(tl, { x: x + day / 2, w: day / 2 })).toBe('12 декабря - 12 декабря');
  expect(taskDateRange(tl, { x: x + 19 * day, w: 1.5 * day })).toBe('31 декабря - 1 января');
});
