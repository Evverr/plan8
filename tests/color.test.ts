import { describe, expect, it } from 'vitest';
import { autoInk } from '../src/model/color';
import type { Item } from '../src/model/types';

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
});
