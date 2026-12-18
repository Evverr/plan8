import { describe, expect, it } from 'vitest';
import * as frame from '../src/model/frame';
import { autoInk, isDark } from '../src/model/color';
import { DEFAULTS, STRONG_COLORS, type Item } from '../src/model/types';

type FrameTitleBox = (item: { x: number; y: number; w: number }, textWidth: number, zoom: number) => {
  x: number; y: number; w: number; h: number;
};
type FrameFillColor = (color: string, dark: boolean, contrast?: boolean) => string;
type FrameStrokeColor = (color: string, dark: boolean) => string;
type FrameColorPatch = (color: string) => Partial<Item>;
type FrameStrokeOpacity = (item: Item) => number;
type FrameStrokeWidth = (zoom: number) => number;
type FrontFrameTitles = (items: Item[], editingId: string | null) => Item[];
type FrameTitleVisible = (zoom: number) => boolean;
type FittedFrameTitleWidth = (textWidth: number, availableWidth: number, zoom: number) => number;
type FrameAppearance = (item: Item, dark: boolean) => { fill: string | null; stroke: string | null; opacity: number; radius: number };

const item = (id: string, patch: Partial<Item> = {}): Item => ({
  id,
  type: 'frame',
  x: 0,
  y: 0,
  w: 200,
  h: 120,
  z: 0,
  text: id,
  ...patch,
});

describe('frame title plaque', () => {
  const box = (frame as typeof frame & { frameTitleBox?: FrameTitleBox }).frameTitleBox;
  const fillColor = (frame as typeof frame & { frameFillColor?: FrameFillColor }).frameFillColor;
  const strokeColor = (frame as typeof frame & { frameStrokeColor?: FrameStrokeColor }).frameStrokeColor;
  const colorPatch = (frame as typeof frame & { frameColorPatch?: FrameColorPatch }).frameColorPatch;
  const strokeOpacity = (frame as typeof frame & { frameStrokeOpacity?: FrameStrokeOpacity }).frameStrokeOpacity;
  const strokeWidth = (frame as typeof frame & { frameStrokeWidth?: FrameStrokeWidth }).frameStrokeWidth;
  const frontTitles = (frame as typeof frame & { frontFrameTitles?: FrontFrameTitles }).frontFrameTitles;
  const titleVisible = (frame as typeof frame & { frameTitleVisible?: FrameTitleVisible }).frameTitleVisible;
  const fittedWidth = (frame as typeof frame & { fittedFrameTitleWidth?: FittedFrameTitleWidth }).fittedFrameTitleWidth;
  const appearance = (frame as typeof frame & { frameAppearance?: FrameAppearance }).frameAppearance;

  it('follows the text width and stays above the frame above 35% zoom', () => {
    expect(box).toBeTypeOf('function');
    expect(box!({ x: 100, y: 200, w: 300 }, 80, 1)).toEqual({ x: 100, y: 170, w: 96, h: 26 });
    expect(box!({ x: 100, y: 200, w: 300 }, 80.4, 1).w).toBeCloseTo(96.4);
    expect(box!({ x: 100, y: 200, w: 300 }, 30, 0.36)).toEqual({ x: 100, y: 170, w: 46, h: 26 });
  });

  it('keeps its screen size and two-pixel insets when it moves inside the frame', () => {
    expect(box).toBeTypeOf('function');
    const boundary = box!({ x: 100, y: 200, w: 300 }, 80, 0.35);
    expect(boundary.x).toBeCloseTo(100 + 2 / 0.35);
    expect(boundary.y).toBeCloseTo(200 + 2 / 0.35);
    expect(boundary.w).toBe(96);
    expect(boundary.h).toBe(26);
    const tiny = box!({ x: 100, y: 200, w: 300 }, 220, 0.25);
    expect(tiny.x).toBe(108);
    expect(tiny.y).toBe(208);
    expect(tiny.w).toBe(284);
    expect(tiny.h).toBeCloseTo(36.4);
    expect(tiny.h * 0.25).toBe(9.1);
    expect((tiny.x - 100) * 0.25).toBe(2);
    expect((100 + 300 - tiny.x - tiny.w) * 0.25).toBe(2);
  });

  it('distinguishes the light and contrast grey swatches', () => {
    expect(fillColor).toBeTypeOf('function');
    expect(strokeColor).toBeTypeOf('function');
    expect(colorPatch).toBeTypeOf('function');
    expect(strokeOpacity).toBeTypeOf('function');
    expect(DEFAULTS.frame).toMatchObject({ color: 'gray', sc: 'gray', so: 0.25 });
    expect(fillColor!('gray', false)).toBe('rgb(255, 255, 255)');
    expect(frame.frameColorPatch('gray', true)).toMatchObject({ frameContrast: true, so: 0.25 });
    expect(fillColor!('gray', false, true)).toBe('#FCFDFD');
    expect(strokeColor!('gray', false)).toBe('#647283');
    expect(colorPatch!('gray')).toEqual({ color: 'gray', sc: 'gray', so: 0.25 });
    expect(strokeOpacity!(item('old-default'))).toBe(0.25);
  });

  it('keeps a coloured plaque when only the fill changes on a default frame', () => {
    const base = item('default', { color: 'gray', sc: 'gray', so: .25 });
    for (const contrast of [false, true]) {
      const green = { ...base, ...frame.frameFillPatch(base, 'green', contrast) };
      expect(frame.frameTitleKey(green)).toBe('green');
      expect(frame.frameStrokeKey(green)).toBe('gray');
      const blue = { ...green, ...frame.frameStrokePatch(green, 'blue') };
      expect(frame.frameTitleKey(blue)).toBe('blue');
      for (const dark of [false, true]) {
        for (const [it, color] of [[green, 'green'], [blue, 'blue']] as const) {
          const original = item('original', frame.frameColorPatch(color, contrast));
          const theme = { dark, line: '#CCCCCC', ink: '#333333' };
          expect(frame.frameTitlePaint(it, theme)).toEqual(frame.frameTitlePaint(original, theme));
        }
      }
    }
    expect(frame.frameTitleKey(base)).toBe('gray');
    expect(frame.frameTitleKey({ color: 'none', sc: 'gray' })).toBe('gray');
    expect(frame.frameTitleKey({ color: 'blue', sc: '#FFD300' })).toBe('#FFD300');
  });

  it('uses the same white-text boundary on mind nodes and frame plaques', () => {
    for (const color of ['green', 'teal', 'yellow']) {
      const mind = item('mind', { type: 'mind', plainMindFill: STRONG_COLORS[color] });
      const plaque = item('frame', { color, sc: 'gray', frameContrast: true });
      for (const dark of [false, true]) {
        const { background, text } = frame.frameTitlePaint(plaque, { dark, line: '#CCCCCC', ink: '#333333' });
        expect(background).toBe(frame.frameStrokeColor(color, dark));
        expect(text === '#FFFFFF').toBe(autoInk(mind, undefined, undefined, dark) === '#FFFFFF');
        expect(text === '#FFFFFF').toBe(color === 'green' || (color === 'teal' && !dark));
      }
    }
  });

  it('moves the former default pair to the dark-grey swatch', () => {
    expect(fillColor).toBeTypeOf('function');
    expect(strokeColor).toBeTypeOf('function');
    expect(colorPatch).toBeTypeOf('function');
    expect(fillColor!('graphite', false, true)).toBe('rgb(244, 244, 244)');
    expect(strokeColor!('graphite', false)).toBe('#787878');
    expect(colorPatch!('graphite')).toEqual({ color: 'graphite', sc: 'graphite', so: 0.3 });
    expect(strokeOpacity!(item('old-colour', { color: 'blue' }))).toBe(0.3);
  });

  it('keeps the same colour, outline and corner radius when a frame is folded', () => {
    expect(appearance).toBeTypeOf('function');
    const open = item('blue', { color: 'blue', sc: 'blue', so: 0.3 });
    const folded = { ...open, fold: { w: open.w, h: open.h } };
    const expected = { fill: 'rgb(248, 252, 255)', stroke: '#55ACFB', opacity: 0.3, radius: 8 };

    expect(appearance!(open, false)).toEqual(expected);
    expect(appearance!(folded, false)).toEqual(expected);
    expect(frame.frameAppearance({ ...open, rad: 0 }, false).radius).toBe(0);
    expect(frame.frameAppearance({ ...folded, rad: 24 }, true).radius).toBe(24);
  });

  it('keeps the implicit outline of an older frame when painting or removing the fill', () => {
    const old = item('old', { color: 'blue' });
    for (const color of ['none', 'red']) {
      const changed = { ...old, ...frame.frameFillPatch(old, color) };
      expect(frame.frameAppearance(changed, false)).toMatchObject({ stroke: '#55ACFB', opacity: .3 });
    }
    expect(frame.frameStrokePatch(old, 'gray')).toEqual({ sc: 'gray', so: .3 });
  });

  it('keeps the colour mixing rule for the other frame colours and the dark theme', () => {
    expect(fillColor).toBeTypeOf('function');
    expect(strokeColor).toBeTypeOf('function');
    expect(fillColor!('blue', false, true)).toBe('rgb(238, 247, 255)');
    expect(fillColor!('blue', true)).toBe('rgb(26, 30, 35)');
    expect(fillColor!('blue', true, true)).toBe('rgb(23, 26, 29)');
    expect(fillColor!('gray', true, true)).toBe('#16191D');
    expect(fillColor!('graphite', true, true)).toBe('#181C22');
    expect(strokeColor!('gray', true)).toBe('rgb(54, 62, 71)');
    expect(fillColor!('#E0572E', false)).toBe('rgb(246, 205, 192)');
  });

  it('hides the title plaque only below ten-percent zoom', () => {
    expect(titleVisible).toBeTypeOf('function');
    expect(titleVisible!(0.1)).toBe(true);
    expect(titleVisible!(0.099)).toBe(false);
  });

  it('keeps equal eight-pixel padding around the text after ellipsis fitting', () => {
    expect(fittedWidth).toBeTypeOf('function');
    expect(fittedWidth!(52.4, 100, 1)).toBeCloseTo(68.4);
    expect(fittedWidth!(90, 88, 1)).toBe(88);
    expect(fittedWidth!(52.4, 100, 0.25)).toBeCloseTo(74.8);
  });

  it('keeps every frame outline one screen pixel wide at any zoom', () => {
    expect(strokeWidth).toBeTypeOf('function');
    expect(strokeWidth!(0.25)).toBe(4);
    expect(strokeWidth!(1)).toBe(1);
    expect(strokeWidth!(2)).toBe(0.5);
  });

  it('chooses readable text for both hex and computed rgb colours', () => {
    expect(isDark('#212121')).toBe(true);
    expect(isDark('#F3F4F5')).toBe(false);
    expect(isDark('rgb(52, 58, 70)')).toBe(true);
    expect(isDark('rgb(211, 216, 224)')).toBe(false);
  });

  it('hides only the requested plaque and keeps the name for restoring it', () => {
    const outer = item('outer', { hideFrameTitle: true, members: ['inner'] });
    const inner = item('inner');
    expect(frame.frameTitleLayers([outer, inner], null).get(2)).toEqual([inner]);
    expect(frame.hasFramePlaque(outer)).toBe(false);
    expect(frame.frontFrameTitles([{ ...outer, hideFrameTitle: undefined }], null)[0].text).toBe('outer');
  });

  it('paints nested plaques after their last content and before an unrelated task', () => {
    const outer = item('outer', { members: ['inner'] });
    const inner = item('inner', { members: ['content'] });
    const content = item('content', { type: 'task' });
    const other = item('other', { type: 'task' });
    const empty = item('empty', { members: [] });
    const layers = frame.frameTitleLayers([outer, inner, content, other, empty], null);
    expect(layers.get(3)).toEqual([inner, outer]);
    expect(layers.get(5)).toEqual([empty]);
  });

  it('keeps a dropped task over the plaque even when its centre lands on the frame edge', () => {
    const f = item('frame', { x: 440, y: 20, w: 400, h: 460, members: ['inside', 'task'] });
    const inside = item('inside', { type: 'sticky', x: 464, y: 92 });
    const task = item('task', { type: 'task', x: 464, y: -6, w: 293, h: 52 });
    expect(frame.frameTitleLayers([f, inside, task], null).get(2)).toEqual([f]);
    expect(frame.frameTitleLayers([f, inside, { ...task, y: 20 }], null).get(3)).toEqual([f]);
  });

  it('selects ordinary visible frame titles, except the one being edited', () => {
    expect(frontTitles).toBeTypeOf('function');
    const plain = item('plain');
    const editing = item('editing');
    const items = [
      plain,
      editing,
      item('hidden', { hid: true }),
      item('folded', { fold: { w: 200, h: 120 } }),
      item('component', { comp: true }),
      item('instance', { inst: 'component' }),
      item('timeline', { tl: 'day' }),
      item('kanban', { kb: [] }),
    ];

    expect(frontTitles!(items, editing.id)).toEqual([plain]);
  });
});
