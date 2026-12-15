import { expect, it } from 'vitest';
import { font, FONT_SIZES } from '../src/canvas/text';

it('uses Inter by default and retains explicit font choices', () => {
  expect(font(14)).toMatch(/^500 14px Inter,/);
  expect(font(14, 400, 'onest')).toContain('Onest');
  expect(font(14, 400, 'mono')).toContain('JetBrains Mono');
});

it('offers the shared size presets through 128 px in both text menus', () => {
  expect(FONT_SIZES).toEqual([10, 12, 13, 14, 16, 18, 24, 36, 48, 64, 128]);
});
