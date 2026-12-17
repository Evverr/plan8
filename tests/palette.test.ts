import { describe, expect, it } from 'vitest';
import { DEFAULTS, FILLS, INK_COLORS, MARK_COLORS, STROKE_COLORS, TEXT_COLORS } from '../src/model/types';
import { MIND_PALETTE } from '../src/model/mind';
import { PAGE_COLORS, pageColor } from '../src/shelf/Page';
import { folderColor } from '../src/shelf/Folder';
import { CARD_COLORS, FOLDER_COLORS } from '../src/shelf/boards';
import * as boardGrid from '../src/labs/boardGrid';

const keys = ['graphite', 'gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
const light = ['#B5B5B5', '#DBDBDB', '#FACCC4', '#FCE2C6', '#FFEEC3', '#D6F5D7', '#C5F5F3', '#C6E4FE', '#D6CAFD', '#FAC8EE'];
const strong = ['#212121', '#787878', '#E0572E', '#F2A14F', '#F9CE56', '#7FD07B', '#77D5CC', '#55ACFB', '#7E5CF9', '#E85FBE'];

const values = (colors: Record<string, string>, names = keys) => names.map((name) => colors[name]);

describe('canvas palette', () => {
  it('uses ordered canvas colour pairs and omits graphite for mind maps', () => {
    expect(values(FILLS)).toEqual(light);
    expect(values(MARK_COLORS)).toEqual(light);
    expect(values(STROKE_COLORS)).toEqual(strong);
    expect(values(TEXT_COLORS)).toEqual(strong);
    expect(MIND_PALETTE).toEqual(strong.slice(1));
  });

  it('gives pen and marker two rows plus the temporary light colour above the custom picker', () => {
    const lightInk = keys.map((key) => INK_COLORS[`light-${key}`]);
    const strongInk = ['ink', ...keys.slice(1)].map((key) => INK_COLORS[key]);
    expect(lightInk).toEqual(light);
    expect(INK_COLORS['light-extra']).toBe('#EFEFEF');
    expect(strongInk).toEqual(strong);
  });

  it('applies the new palette to the colours assigned to newly created figures', () => {
    expect(FILLS[DEFAULTS.rect.color!]).toBe('#C6E4FE');
    expect(FILLS[DEFAULTS.ellipse.color!]).toBe('#D6F5D7');
    expect(FILLS[DEFAULTS.polygon.color!]).toBe('#D6CAFD');
    expect(DEFAULTS.sticky.color).toBe('#fff2b0');
  });

  it('gives folders eight shelf colours and board cards the light palette with a single grey', () => {
    expect(FOLDER_COLORS.map(({ color }) => color)).toEqual(['#3985E4', '#EEAD30', '#E95581', '#8C65CF', '#4AAE83', '#6E788E', '#C68E4D', '#F05A5A']);
    expect(PAGE_COLORS).toEqual(keys.map((key, i) => [key, light[i]]).slice(1, 8));
    expect(CARD_COLORS).toEqual(['#C6E4FE', '#D6F5D7', '#FCE2C6', '#DBDBDB', '#FAC8EE', '#FFEEC3', '#D6CAFD', '#C5F5F3', '#FACCC4']);
  });

  it('shows previously saved shelf colours through their matching new palette colours', () => {
    expect(pageColor('#FFE27A')).toBe('#FFEEC3');
    expect(pageColor('#A6D4FF')).toBe('#C6E4FE');
    expect(pageColor('#d1faf8')).toBe('#C5F5F3');
    expect(pageColor('purple')).toBe('#D6CAFD');
    expect(pageColor('pink')).toBe('#FAC8EE');
    for (const gray of ['graphite', '#B5B5B5', '#C4C8D0']) expect(pageColor(gray)).toBe('#DBDBDB');
    expect(folderColor('#E6A72D')).toBe('#EEAD30');
    expect(folderColor('#4786D4')).toBe('#3985E4');
    expect(folderColor('#DE587F')).toBe('#E95581');
    expect(folderColor('#F05D5D')).toBe('#F05A5A');
  });

  it('makes the dots background quieter in both themes', () => {
    const opacity = (boardGrid as typeof boardGrid & { gridDotsOpacity?: (dark: boolean) => number }).gridDotsOpacity;
    expect(opacity).toBeTypeOf('function');
    expect(opacity!(false)).toBe(0.1);
    expect(opacity!(true)).toBe(0.07);
  });
});
