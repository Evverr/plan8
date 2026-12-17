import { describe, expect, it } from 'vitest';
import { boardTones, linkInk } from '../src/model/boardColors';
import { shade } from '../src/model/color';
import { frameAppearance } from '../src/model/frame';
import { STICKY_DEFAULT } from '../src/model/types';

describe('board colours by role', () => {
  it('uses dedicated link colours instead of dimming the light blue', () => {
    expect(linkInk(false)).toBe('#007CEB');
    expect(linkInk(true)).toBe('#59B1FF');
  });

  it('scales RGB channels without changing the source swatch or scaling twice', () => {
    const light = boardTones(false), dark = boardTones(true);
    expect(shade(STICKY_DEFAULT, light.objects)).toBe(STICKY_DEFAULT);
    expect(shade(STICKY_DEFAULT, dark.objects)).toBe('rgb(196,186,136)');
    expect(shade('rgb(255,242,176)', dark.objects)).toBe('rgb(196,186,136)');
    expect(shade(STICKY_DEFAULT, light.objects)).toBe('#fff2b0');
  });

  it('keeps accents, backgrounds and text independent of brighter objects', () => {
    const dark = boardTones(true);
    expect(shade('#C6E4FE', dark.objects)).toBe('rgb(152,176,196)');
    for (const factor of [dark.accents, dark.backgrounds, dark.text]) {
      expect(shade('#C6E4FE', factor)).toBe('rgb(149,171,191)');
    }
    expect(frameAppearance({ color: 'blue' }, true)).toMatchObject({
      fill: 'rgb(23, 27, 31)', stroke: 'rgb(64, 129, 188)', opacity: 0.3,
    });
    expect(Object.values(boardTones(false)).every(k => k === 1)).toBe(true);
  });
});
