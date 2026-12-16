import { describe, expect, it } from 'vitest';
import { autoInk } from '../src/model/color';
import { STRONG_COLORS, type Item } from '../src/model/types';

const rectangle = (color: string): Item => ({
  id: 'contrast-rectangle',
  type: 'rect',
  x: 0,
  y: 0,
  w: 180,
  h: 110,
  z: 0,
  color,
});

describe('automatic text contrast', () => {
  it('uses white text on a mid-tone background below 55% luminance', () => {
    expect(autoInk(rectangle('#7FD07B'))).toBe('#FFFFFF');
  });

  it('keeps the usual dark text on a light background above 55% luminance', () => {
    expect(autoInk(rectangle('#77D5CC'))).toBeNull();
  });

  it('uses white through the strong teal swatch on mind nodes only', () => {
    const root: Item = { ...rectangle('blue'), type: 'mind', plainMindFill: STRONG_COLORS.teal };
    const child: Item = { ...root, id: 'child', parent: root.id, fc: STRONG_COLORS.teal };
    expect(autoInk(root)).toBe('#FFFFFF');
    expect(autoInk(child, () => ({ ...root, hideMindColors: false }))).toBe('#FFFFFF');
    expect(autoInk({ ...root, plainMindFill: STRONG_COLORS.yellow })).toBe('#333333');
    expect(autoInk({ ...root, tc: 'red' })).toBeNull();
  });
});

it('uses the card rectangle for text contrast and falls back to canvas ink without a fill', () => {
  const shape = rectangle('#212121');
  const text: Item = { ...shape, id: 'label', type: 'text', host: 'card' };
  const frame: Item = { ...shape, id: 'layout', type: 'frame', cardTemplate: true };
  const card: Item = { ...frame, id: 'card', members: [shape.id, text.id], objectLayout: { frame, parts: [], links: [] } };
  const get = (id: string) => [shape, text, card].find(i => i.id === id);
  expect(autoInk(text, get)).toBe('#FFFFFF');
  shape.color = 'blue';
  expect(autoInk(text, get)).toBe('#333333');
  expect(autoInk({ ...text, tc: 'red' }, get)).toBeNull();
  shape.fo = 0;
  expect(autoInk(text, get)).toBeNull();
  shape.fo = 1;
  shape.color = 'none';
  expect(autoInk(text, get)).toBeNull();
});
