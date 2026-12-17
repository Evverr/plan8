import { describe, expect, it } from 'vitest';
import { contrastInk, standaloneText } from '../src/labs/textContrast';
import { boardTones } from '../src/model/boardColors';
import type { Item } from '../src/model/types';

const light = { dark: false, bg: '#F5F6F7', ink: '#333333', surface: '#FFFFFF', pick: '#0080FF', tones: boardTones(false) };
const dark = { dark: true, bg: '#14171C', ink: '#E7EAF0', surface: '#1E222A', pick: '#4DA3FF', tones: boardTones(true) };
const bg: Item = { id: 'bg', type: 'rect', x: 0, y: 0, w: 200, h: 120, z: 1, color: '#ffffff' };
const text: Item = { id: 'words', type: 'text', x: 20, y: 30, w: 160, h: 60, z: 2, text: 'Пример' };
const ink = (items: Item[], t = text, theme = dark) =>
  contrastInk(t, items, theme, id => items.find(i => i.id === id));

describe('automatic contrast for text boxes', () => {
  it('reads the actual surface of a toolbar in either theme', () => {
    const items = [{ ...bg, color: 'panel-surface' }, text];
    expect(ink(items)).toBe('#FFFFFF');
    expect(ink(items, text, light)).toBe(light.ink);
  });
  it('follows the canvas theme and ignores layers above and hidden items', () => {
    const items = [{ ...bg, hid: true }, text, { ...bg, id: 'front' }];
    expect(ink(items)).toBe(dark.ink);
    expect(ink(items, text, light)).toBe(light.ink);
    expect(ink([bg, text])).toBe('#212121');
    const layers = [{ ...bg, color: '#151515' }, text];
    expect(ink(layers)).toBe('#FFFFFF');
    expect(ink(layers, text, light)).toBe(light.ink);
  });

  it('resolves the original and the instance independently without saving a color', () => {
    const original = { ...bg, type: 'frame' as const, comp: true, id: 'original' };
    const copy = { ...text, id: 'copy', x: 320, host: 'instance' };
    const items = [original, bg, text, { ...bg, id: 'surface', x: 300, host: 'instance', color: '#000000' }, copy];
    expect(ink(items)).toBe('#212121');
    expect(ink(items, copy)).toBe('#FFFFFF');
    expect(copy).not.toHaveProperty('tc');
    expect(ink([...items.slice(0, 3), { ...items[3], color: 'yellow' }, copy], copy)).toBe('#212121');
  });

  it('composites fills, highlights, and partially covering shapes in painting order', () => {
    const cover = { ...bg, id: 'cover', color: '#000000' };
    expect(ink([bg, { ...cover, fo: 0.2 }, text])).toBe('#212121');
    expect(ink([bg, { ...cover, fo: 0.9 }, text])).toBe('#FFFFFF');
    expect(ink([bg, { ...cover, w: 50 }, text])).toBe('#212121');
    expect(ink([bg, { ...cover, w: 150 }, text])).toBe('#FFFFFF');
    const marked = { ...text, mk: '#FFFFFF', mo: 1 };
    expect(ink([cover, marked], marked)).toBe('#212121');
  });

  it('looks through an empty component, follows frame theme and respects sticky fills', () => {
    const frame = { ...bg, type: 'frame' as const, color: 'gray' };
    expect(ink([frame, text])).toBe('#FFFFFF');
    expect(ink([frame, text], text, light)).toBe(light.ink);
    expect(ink([{ ...frame, comp: true }, text])).toBe(dark.ink);
    expect(ink([{ ...bg, type: 'sticky', color: 'yellow' }, text])).toBe('#212121');
    expect(standaloneText({ ...text, host: 'instance' }, () => frame)).toBe(true);
    expect(standaloneText(bg, () => undefined)).toBe(false);
  });
});
