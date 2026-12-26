import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { font, FONTS, FONT_SIZES } from '../src/canvas/text';

it('uses Inter by default and retains explicit font choices', () => {
  expect(font(14)).toMatch(/^500 14px Inter,/);
  expect(font(14, 400, 'onest')).toContain('Onest');
  expect(font(14, 400, 'mono')).toContain('JetBrains Mono');
});

it.each(['Unbounded', 'Nunito'])('offers %s to both menus and uses it for regular and bold canvas text', name => {
  const key = name.toLowerCase();
  expect(FONTS[key].label).toBe(name);
  for (const weight of [400, 500, 700]) expect(font(24, weight, key)).toContain(`${weight} 24px ${name},`);
});

it('offers Shantell Sans in both menus and keeps its italic style on the canvas', () => {
  expect(FONTS.shantell.label).toBe('Shantell Sans');
  for (const weight of [400, 500, 700]) {
    expect(font(24, weight, 'shantell')).toContain(`${weight} 24px "Shantell Sans"`);
    expect(font(24, weight, 'shantell', true)).toContain(`italic ${weight} 24px "Shantell Sans"`);
  }
});

it('ships Shantell Sans in the stylesheet without separate font requests', () => {
  expect(readFileSync('src/fonts.css', 'utf8')).toContain("@import './shantell.css'");
  const css = readFileSync('src/shantell.css', 'utf8');
  const faces = css.match(/@font-face\s*\{[^}]+\}/g) ?? [];
  expect(faces).toHaveLength(4);
  for (const style of ['normal', 'italic']) {
    for (const range of ['U+0400-045F', 'U+0000-00FF']) {
      const face = faces.find(rule => rule.includes(`font-style: ${style};`) && rule.includes(range));
      expect(face).toContain("font-family: 'Shantell Sans'");
      expect(face).toContain('font-weight: 400 700');
      const data = face?.match(/url\(data:font\/woff2;base64,([\w+/=]+)\)/)?.[1];
      const bytes = Buffer.from(data ?? '', 'base64');
      expect(bytes.toString('ascii', 0, 4)).toBe('wOF2');
      expect(bytes.readUInt32BE(8)).toBe(bytes.length);
    }
  }
});

it('offers the shared size presets through 128 px in both text menus', () => {
  expect(FONT_SIZES).toEqual([10, 12, 13, 14, 16, 18, 20, 24, 36, 48, 64, 96, 128]);
});
