import { describe, expect, it } from 'vitest';
import type { Theme } from '../src/canvas/renderer';
import { boardControls, previewPaint, previewText, validDraft } from '../src/labs/boardPreview';
import { boardTones, darkCanvas, darkFrame, darkTask, darkTodo, textContrast } from '../src/model/boardColors';
import { contrastInk } from '../src/labs/textContrast';
import { previewColor, previewFill, swatches } from '../src/labs/previewPalettes';
import type { Item } from '../src/model/types';
import { frameFillColor, frameTitlePaint } from '../src/model/frame';

function setup() {
  const theme = {
    dark: true, tones: boardTones(true), grad: ['#15161A', '#15161A', '#15161A'],
    bg: '#15161A', ink: '#E7EAF0', line: '#343A46', stickyInk: '#333333', shapeStroke: 'rgba(10, 12, 16, .6)',
    muted: '#9AA3B2', surface: '#181A1F', link: '#414853', docHead: '#282D38',
  } as Theme;
  return { theme, groups: boardControls(theme) };
}

describe('local dark board preview', () => {
  it('previews only while drawing and restores the palette even after a drawing error', () => {
    const { theme, groups } = setup();
    const snapshot = () => JSON.stringify({theme, darkCanvas, darkTask, darkTodo, darkFrame, textContrast});
    const original = snapshot(), blue = frameFillColor('blue', true);
    const fields = groups.flatMap(group => group.fields);
    const draft = validDraft(groups, Object.fromEntries(fields.map(f => [f.id, f.max ? 0 : '#ff0000'])));
    expect(Object.keys(draft)).toHaveLength(fields.length);
    expect(() => previewPaint(groups, draft)(() => {
      expect(theme.tones.objects).toBe(0);
      expect(boardTones(false).objects).toBe(1);
      expect(theme.grad).toEqual(['#FF0000', '#FF0000', '#FF0000']);
      expect(frameFillColor('blue', true)).not.toBe(blue);
      expect(darkCanvas.artwork).toBe(0);
      expect(darkTodo.stripe).toBe(0);
      throw Error('draw aborted');
    })).toThrow('draw aborted');
    expect(snapshot()).toBe(original);
    expect(frameFillColor('blue', true)).toBe(blue);
  });

  it('recognises the approved board palette as defaults and keeps unrelated local edits', () => {
    const { groups, theme } = setup();
    const approved = {
      objects: 83, fade: 47, author: 25, art: 89, bg: '#15161A', gridScale: 34, surface: '#181A1F',
      scale: 73, text: 72, threshold: 55, taskSurface: '#1D1E22',
      'fill-frame-gray': '#1B1E21', 'fill-frame-red': '#1C1C20', 'fill-frame-orange': '#1C1D20',
      'fill-frame-yellow': '#1A1E20', 'fill-frame-green': '#171E21', 'fill-frame-teal': '#131C23',
      'fill-frame-blue': '#181D23', 'fill-frame-purple': '#1A1C23', 'fill-frame-pink': '#1C1C22',
      'fill-frameStrong-gray': '#16191D', 'fill-link-787878': '#414853', 'fill-link-E0572E': '#975C4B',
      'fill-mindFill-DBDBDB': '#515151', 'fill-mindFill-FACCC4': '#5A3E39', 'fill-mindFill-FCE2C6': '#6F4E2A',
      'fill-mindFill-FFEEC3': '#786538', 'fill-mindFill-D6F5D7': '#385038', 'fill-mindFill-C5F5F3': '#516766',
      'fill-mindFill-C6E4FE': '#374F62', 'fill-mindFill-D6CAFD': '#5A5667', 'fill-mindFill-FAC8EE': '#6F576A',
      'fill-todo-FFFFFF': '#1B1C1F',
    };
    const defaults = Object.fromEntries([
      ...groups.flatMap(g => g.fields.map(f => [f.id, f.initial])),
      ...swatches.map(s => [s.id, s.auto(theme)]),
    ]);
    expect(defaults).toMatchObject(approved);
    expect(validDraft(groups, { ...approved, 'fill-frame-blue': '#181d23', ring: 17 })).toEqual({ ring: 17 });
    expect(defaults['fill-todo-C6E4FE']).not.toBe(defaults['fill-frame-blue']);
  });

  it('copies just the differences in display order, including zero, in either language', () => {
    const { groups } = setup();
    const draft = validDraft(groups, { todoEdge: 0, art: 89, objects: 90, bg: '#15161a', fake: 50, tint: 120, line: 'invalid' });
    expect(draft).toEqual({ objects: 90, todoEdge: 0 });
    expect(previewText(groups, draft, 0)).toBe('Тёмная тема Plan\nЦветные объекты · Яркость заливки — 83% → 90%\nСписок дел · Линия слева — 54% → 0%');
    expect(previewText(groups, draft, 1)).toContain('To-do list · Left edge — 54% → 0%');
  });

  it('samples automatic colours under the sliders and keeps overrides separate', () => {
    const { groups, theme } = setup();
    expect(new Set(swatches.map(s => s.id)).size).toBe(swatches.length);
    for (const swatch of swatches) expect(swatch.auto(theme)).toMatch(/^#[0-9A-F]{6}$/);
    const draft = validDraft(groups, {
      'fill-frame-blue': '#112233', 'fill-frameStrong-blue': '#ababab', 'fill-shape-C6E4FE': '#223344',
      'fill-sticky-C6E4FE': '#334455', 'fill-shape-55ACFB': '#445566', 'fill-frame-bad': '#ffffff',
      'fill-sticky-FFF2B0': 'wrong', objects: 0,
    });
    expect(Object.keys(draft)).toHaveLength(6);
    const fill = previewFill(draft);
    const shape: Item = { id: 'shape', type: 'rect', x: 0, y: 0, w: 80, h: 80, z: 1, color: 'blue' };
    const read = (part: Partial<Item>) => fill({ ...shape, ...part }, () => undefined);
    previewPaint(groups, draft)(() => {
      expect(swatches.find(s => s.id === 'fill-shape-C6E4FE')!.auto(theme)).toBe('#000000');
      expect(read({})).toBe('#223344');
      expect(read({ type: 'ellipse', color: '#c6e4fe' })).toBe('#223344');
      expect(read({ type: 'polygon', color: '#55acfb' })).toBe('#445566');
      expect(read({ type: 'sticky' })).toBe('#334455');
      expect(read({ type: 'frame' })).toBe('#112233');
      expect(read({ type: 'frame', frameContrast: true })).toBe('#ABABAB');
      expect(read({ type: 'frame', comp: true })).toBeUndefined();
      expect(read({ type: 'mind' })).toBeUndefined();
      expect(read({ color: 'none' })).toBeUndefined();
      expect(read({ color: '#c6e4ff' })).toBeUndefined();
      expect(fill({ ...shape, host: 'card' }, () => ({ ...shape, cardTemplate: true }))).toBeUndefined();
    });
    expect(previewText(groups, draft, 0)).toContain('Фигуры · #C6E4FE → #223344');
    expect(previewText(groups, draft, 1)).toContain('Sticky notes · #C6E4FE → #334455');
  });

  it('keeps individual roles independent even when they share a source colour', () => {
    const { groups, theme } = setup();
    const draft = validDraft(groups, {
      'fill-link-55ACFB': '#ff0000', 'fill-branch-55ACFB': '#00ff00', 'fill-stripe-55ACFB': '#0000ff',
      'fill-todo-C6E4FE': '#abcdef', 'fill-mindFill-C6E4FE': '#beef00', branch: 100, bg: '#333333',
    });
    const pick = previewColor(draft);
    expect(pick('link', '#55acfb')).toBe('#FF0000');
    expect(pick('branch', '#55acfb')).toBe('#00FF00');
    expect(pick('stripe', '#55acfb')).toBe('#0000FF');
    expect(pick('todo', '#C6E4FE')).toBe('#ABCDEF');
    expect(pick('mindEdge', '#55acfb')).toBeUndefined();
    expect(pick('grid', '#55acfb')).toBeUndefined();
    const titles = { ...theme, previewColor: previewColor({ 'fill-frameTitle-C6E4FE': '#FFFFFF' }) };
    expect(frameTitlePaint({ color: 'blue' }, titles)).toMatchObject({ background: '#FFFFFF', text: '#000000' });
    expect(frameTitlePaint({ color: 'blue', frameContrast: true }, titles).background).not.toBe('#FFFFFF');
    expect(pick('mindLine', '#55acfb')).toBeUndefined();
    previewPaint(groups, draft)(() => {
      expect(swatches.find(s => s.id === 'fill-branch-55ACFB')!.auto(theme)).toBe('#333333');
      expect(pick('branch', '#55acfb')).toBe('#00FF00');
    });
    expect(previewText(groups, draft, 0)).toContain('Список дел · фон · #C6E4FE → #ABCDEF');
    expect(previewText(groups, draft, 1)).toContain('Automatic branches · #55ACFB → #00FF00');
  });

  it('resamples text contrast when only a palette changes and on close', () => {
    const { theme } = setup();
    const frame: Item = { id: 'bg', type: 'frame', x: 0, y: 0, w: 120, h: 120, z: 1, color: 'blue' };
    const text: Item = { id: 'tx', type: 'text', x: 10, y: 20, w: 100, h: 80, z: 2, text: 'Test' };
    const items = [frame, text];
    const ink = () => contrastInk(text, items, theme, () => undefined);
    expect(ink()).toBe('#FFFFFF');
    theme.previewFill = previewFill({ 'fill-frame-blue': '#FFFFFF' });
    expect(ink()).toBe('#212121');
    delete theme.previewFill;
    expect(ink()).toBe('#FFFFFF');
  });
});
