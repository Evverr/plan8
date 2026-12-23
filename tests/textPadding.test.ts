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

it('releases the sticky byline space when the author is hidden, even before first input', () => {
  const note = rectangle({ type: 'sticky', va: 'top', stickyAuthor: 'Writer' });
  expect(model.textPadY(note)).toBe(21);
  expect(model.textPadY({ ...note, hideStickyAuthor: true })).toBe(14);
  const blank = { ...note, text: '', stickyAuthor: undefined };
  expect(model.textPadY(blank)).toBe(21);
  expect(model.textPadY({ ...blank, hideStickyAuthor: true })).toBe(14);
  expect(model.textPadY({ ...note, stickyAuthor: undefined })).toBe(14);
});

describe('shape padding overrides', () => {
  it('allows zero, leaves the other axis automatic and resets to the original spacing', () => {
    const box = rectangle({ textPaddingX: 0 });
    expect(model.textInsets(box)).toEqual({ left:0, right:0, top:15, bottom:15 });
    expect(model.textInsets({ ...box, textPaddingY: 9 })).toEqual({ left:0, right:0, top:9, bottom:9 });
    expect(model.textInsets({ ...box, textPaddingX: undefined })).toEqual(model.textInsets(rectangle()));
    const label = rectangle({ labelCenter: { x: .5, y: .45 }, w: 50, h: 30 });
    const auto = model.textInsets(label);
    expect(model.textInsets({ ...label, textPaddingX: 5 })).toEqual({ ...auto, left:5, right:5 });
    expect(model.textInsets({ ...label, textPaddingY: 4 }).top).toBeCloseTo(2.5);
  });

  it('preserves the optical centre and clamps only while the figure is small', () => {
    const cylinder = rectangle({ type:'polygon', shape:'cylinder', textPaddingX:18, textPaddingY:15 });
    expect(model.textInsets(cylinder)).toEqual({ left:18, right:18, top:22, bottom:8 });
    expect(model.textInsets({ ...cylinder, textPaddingY:0 })).toMatchObject({ top:0, bottom:0 });
    const oval = rectangle({ type:'ellipse', textPaddingX:24, w:22 });
    expect(model.textPad(oval)).toBe(7);
    expect(model.textPad({ ...oval, w:100 })).toBe(24);
    expect(model.textPad({ ...oval, w:3 })).toBe(0);
    expect(model.textPad(rectangle({ textPaddingX: -1 }))).toBe(0);
    expect(model.textPad(rectangle({ textPaddingX: NaN }))).toBe(19);
    expect(model.textPad(rectangle({ type:'sticky', textPaddingX:0 }))).toBe(14);
  });
});

describe('built-in shape text area', () => {
  const polygon = (shape: Item['shape'], corners?: number) =>
    rectangle({ type: 'polygon', shape, corners, w: 200, h: 100 });

  it.each([
    ['triangle', 20, 19, 20, 11],
    ['pentagon', 24, 20, 24, 12],
    ['hexagon', 24, 14, 24, 18],
    ['arrow', 10, 31, 18, 35],
    ['cross', 10, 33, 10, 37],
    ['cloud', 28, 14, 28, 18],
    ['cylinder', 16, 24, 16, 10],
    ['star', 36, 21, 36, 22],
    ['parallelogram', 28, 17, 28, 21],
    ['trapezoid', 28, 14, 28, 18],
    ['rhombus', 34, 18, 34, 22],
  ] as const)('uses independent horizontal and vertical proportions for %s', (shape, left, top, right, bottom) => {
    const it = polygon(shape);
    expect(model.textInsets(it)).toEqual({ left, top, right, bottom });
    expect(model.textInsets({ ...it, w: 100, h: 300 })).toEqual({
      left: left / 2, top: top * 3, right: right / 2, bottom: bottom * 3,
    });
  });

  it('raises the ellipse text area by 2% of its height without resizing it', () => {
    const it = rectangle({ type: 'ellipse', w: 200, h: 300 });
    expect(model.textInsets(it)).toEqual({ left: 24, right: 24, top: 36, bottom: 48 });
  });

  it('follows the current corner count without treating a star as a pentagon', () => {
    expect(model.textInsets(polygon('hexagon', 3))).toEqual(model.textInsets(polygon('triangle')));
    expect(model.textInsets(polygon('triangle', 5))).toEqual(model.textInsets(polygon('pentagon')));
    expect(model.textInsets(polygon('pentagon', 8))).toEqual({ left: 24, right: 24, top: 14, bottom: 18 });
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
