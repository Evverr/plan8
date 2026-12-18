import { expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { welcomeItems } from '../src/labs/actionDemo/welcome';

it('fades both welcome items in place without changing their saved opacity or other items', () => {
  const items: Item[] = [
    { id: 'p1lyc088677l', type: 'image', x: 848, y: 614, w: 108, h: 108, z: 2, fo: 0.8 },
    { id: 'quovw8v99n0g', type: 'text', x: 871, y: 725, w: 64, h: 18, z: 3, text: 'Let’s go!' },
    { id: 'own', type: 'text', x: 0, y: 0, w: 64, h: 18, z: 4, text: 'Поехали!' },
  ];
  const saved = structuredClone(items);
  for (const opacity of [0, 0.5]) {
    const frame = welcomeItems(items, opacity);
    expect(frame[0]).toEqual({ ...saved[0], fo: 0.8 * opacity });
    expect(frame[1]).toEqual({ ...saved[1], to: opacity });
    expect(frame[2]).toBe(items[2]);
  }
  expect(welcomeItems(items, 1)).toBe(items);
  expect(items).toEqual(saved);
});
