import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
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

describe('rectangle shape text padding', () => {
  const bottomPad = (model as typeof model & { textPadB?: (item: Item) => number }).textPadB;

  it('uses 14 horizontally and 13 vertically', () => {
    const item = rectangle();

    expect(bottomPad).toBeTypeOf('function');
    expect(model.textPad(item)).toBe(14);
    expect(model.textPadR(item)).toBe(14);
    expect(model.textPadY(item)).toBe(13);
    expect(bottomPad!(item)).toBe(13);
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
