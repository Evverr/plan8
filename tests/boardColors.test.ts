import { describe, expect, it } from 'vitest';
import { boardTones, linkInk } from '../src/model/boardColors';
import { isDark, shade } from '../src/model/color';
import { frameAppearance } from '../src/model/frame';
import { branchLineColor } from '../src/model/mind';
import { STICKY_DEFAULT } from '../src/model/types';

describe('board colours by role', () => {
  it('uses dedicated link colours instead of dimming the light blue', () => {
    expect(linkInk(false)).toBe('#007CEB');
    expect(linkInk(true)).toBe('#59B1FF');
  });

  it('scales RGB channels without changing the source swatch or scaling twice', () => {
    const light = boardTones(false), dark = boardTones(true);
    expect(shade(STICKY_DEFAULT, light.objects)).toBe(STICKY_DEFAULT);
    expect(shade(STICKY_DEFAULT, dark.objects)).toBe('rgb(212,201,146)');
    expect(shade('rgb(255,242,176)', dark.objects)).toBe('rgb(212,201,146)');
    expect(shade(STICKY_DEFAULT, light.objects)).toBe('#fff2b0');
  });

  it('keeps the light canvas contrast threshold when changing the dark one', () => {
    expect(isDark('#77D5CC', false)).toBe(true);
    expect(isDark('#77D5CC', true)).toBe(false);
  });

  it('adapts the standard frame edge and automatic branches only on a dark canvas', () => {
    const frame = { color: 'blue', sc: 'blue', so: 0.3 };
    expect(frameAppearance(frame, true).opacity).toBe(0.31);
    expect(frameAppearance(frame, false).opacity).toBe(0.3);
    expect(frameAppearance({ ...frame, so: 0.42 }, true).opacity).toBe(0.42);
    expect(frameAppearance({ color: 'gray' }, true).opacity).toBe(0.25);
    expect(branchLineColor('#ffffff', { dark: true, bg: '#000000' })).toBe('#545454');
    expect(branchLineColor('#000000', { dark: false, bg: '#000000' })).toBe('#808080');
  });

  it('keeps accents, backgrounds and text independent of brighter objects', () => {
    const dark = boardTones(true);
    expect(shade('#C6E4FE', dark.objects)).toBe('rgb(164,189,211)');
    expect(shade('#C6E4FE', dark.accents)).toBe('rgb(107,123,137)');
    expect(shade('#C6E4FE', dark.backgrounds)).toBe('rgb(107,123,137)');
    expect(shade('#C6E4FE', dark.text)).toBe('rgb(143,164,183)');
    expect(frameAppearance({ color: 'blue' }, true)).toMatchObject({
      fill: '#181D23', stroke: 'rgb(46, 93, 136)', opacity: 0.31,
    });
    expect(Object.values(boardTones(false)).every(k => k === 1)).toBe(true);
  });
});
