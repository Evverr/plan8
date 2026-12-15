import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { cardLayout } from '../src/model/card';
import * as model from '../src/model/types';

const rectangle = (extra: Partial<Item> = {}): Item => ({
  id: 'rect',
  type: 'rect',
  x: 0,
  y: 0,
  w: 160,
  h: 100,
  z: 0,
  text: 'Текст',
  ...extra,
});

describe('built-in shape text area', () => {
  const polygon = (shape: Item['shape'], corners?: number) =>
    rectangle({ type: 'polygon', shape, corners, w: 200, h: 100 });

  it.each([
    ['triangle', 20, 21, 20, 9],
    ['pentagon', 24, 22, 24, 10],
    ['arrow', 10, 33, 18, 33],
    ['cross', 10, 35, 10, 35],
    ['cloud', 28, 16, 28, 16],
    ['star', 36, 23, 36, 20],
    ['parallelogram', 28, 19, 28, 19],
  ] as const)('uses independent horizontal and vertical proportions for %s', (shape, left, top, right, bottom) => {
    const it = polygon(shape);
    expect(model.textInsets(it)).toEqual({ left, top, right, bottom });
    expect(model.textInsets({ ...it, w: 100, h: 300 })).toEqual({
      left: left / 2, top: top * 3, right: right / 2, bottom: bottom * 3,
    });
  });

  it('follows the current corner count without treating a star as a pentagon', () => {
    expect(model.textInsets(polygon('hexagon', 3))).toEqual(model.textInsets(polygon('triangle')));
    expect(model.textInsets(polygon('triangle', 5))).toEqual(model.textInsets(polygon('pentagon')));
    expect(model.textInsets(polygon('pentagon', 8))).toEqual({ left: 24, right: 24, top: 16, bottom: 16 });
    expect(model.textInsets(polygon('star', 8))).toEqual(model.textInsets(polygon('star')));
  });
});

describe('rectangle shape text padding', () => {
  it('uses 19 px horizontally and 15 px vertically without changing the card', () => {
    const { parts } = cardLayout();
    const shape = parts.find(part => part.id === 'shape')!, text = parts.find(part => part.id === 'text')!;
    const x = text.x - shape.x, y = text.y - shape.y;
    expect([x, y]).toEqual([27, 21]);
    expect(model.textInsets(rectangle())).toEqual({ left: 19, right: 19, top: 15, bottom: 15 });
  });

  it('keeps room for text on tiny rectangles', () => {
    expect(model.textInsets(rectangle({ w: 50, h: 30 }))).toEqual({ left: 15, right: 15, top: 5, bottom: 5 });
  });

  it('keeps other rectangle-based objects and tasks on their existing padding', () => {
    expect(model.textPad(rectangle({ code: 'javascript' }))).toBe(10);
    expect(model.textPadY(rectangle({ code: 'javascript' }))).toBe(10);
    expect(model.textPad(rectangle({ hd: true }))).toBe(10);
    expect(model.textPadY(rectangle({ hd: true }))).toBe(10);
    expect(model.textPad(rectangle({ form: true }))).toBe(10);
    expect(model.textPadY(rectangle({ form: true }))).toBe(10);
    expect(model.textPad(rectangle({ poll: true }))).toBe(10);
    expect(model.textPadY(rectangle({ poll: true }))).toBe(10);
    expect(model.textPad({ ...rectangle(), type: 'task' })).toBe(10);
    expect(model.textPadY({ ...rectangle(), type: 'task' })).toBe(10);
  });
});
