import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { asOne, scaled, scaleFor, scaleOrigin } from '../src/labs/multi';
import { setLab } from '../src/labs/labs';

const item = (id: string, extra: Partial<Item> = {}): Item => ({ id, type: 'sticky', x: 0, y: 0, w: 100, h: 100, z: 1, ...extra });

describe('several picked at once', () => {
  it('keeps proportions with Shift at the corner, never below a tenth', () => {
    const box = { x: 0, y: 0, w: 200, h: 100 }, start = { x: 200, y: 100 };
    expect(scaleFor(box, start, { x: 400, y: 120 }, true)).toEqual([2, 2]);
    expect(scaleFor(box, start, { x: 220, y: 200 }, true)).toEqual([2, 2]);
    expect(scaleFor(box, start, { x: -500, y: -500 }, true)).toEqual([0.1, 0.1]);
  });

  it('scales positions and sizes independently by default, without stretching letters', () => {
    const box = { x: 30, y: 40, w: 200, h: 100 }, start = { x: 233, y: 143 };
    const axes = scaleFor(box, start, { x: 433, y: 93 });
    expect(axes).toEqual([2, 0.5]);
    expect(scaleFor(box, start, { x: -100, y: 243 })).toEqual([0.1, 2]);
    expect(scaled(item('a', { x: 80, y: 60, fs: 16 }), box, ...axes))
      .toEqual({ x: 130, y: 50, w: 200, h: 50, fs: 8 });
    expect(scaled(item('b', { type: 'table', cols: [40, 60], rows: [30, 70] }), box, ...axes))
      .toMatchObject({ cols: [80, 120], rows: [15, 35], w: 200, h: 50 });
  });

  it('only changes the dimension normal to the edge and anchors the opposite edge', () => {
    const box = { x: 20, y: 40, w: 200, h: 100 }, a = item('a', box);
    const end = { x: 100, y: 50 };
    const resize = (side: 'left'|'right'|'top'|'bottom', shift = false) =>
      scaled(a, scaleOrigin(box, side), ...scaleFor(box, { x: 0, y: 0 }, end, shift, side));
    expect(resize('left')).toMatchObject({ x: 120, y: 40, w: 100, h: 100 });
    expect(resize('right')).toMatchObject({ x: 20, y: 40, w: 300, h: 100 });
    expect(resize('top')).toMatchObject({ x: 20, y: 90, w: 200, h: 50 });
    expect(resize('bottom')).toMatchObject({ x: 20, y: 40, w: 200, h: 150 });
    expect(resize('left', true)).toMatchObject({ x: 120, y: 65, w: 100, h: 50 });
    expect(resize('bottom', true)).toMatchObject({ x: -30, y: 40, w: 300, h: 150 });
  });

  it('each scaled from the top left, text along; an instance only moves', () => {
    expect(scaled(item('a', { x: 50, y: 20, fs: 16 }), { x: 0, y: 0 }, 2)).toEqual({ x: 100, y: 40, w: 200, h: 200, fs: 32 });
    const text = item('t', { type: 'text', x: 10, y: 10, w: 200, h: 26 });
    expect(scaled(text, { x: 10, y: 10 }, 0.5)).toEqual({ x: 10, y: 10, w: 100, h: 13, fs: 8 });
    expect(scaled({ ...text, fs: 20 }, { x: 10, y: 10 }, 0.5)).toEqual({ x: 10, y: 10, w: 100, h: 13, fs: 10 });
    expect(scaled(item('i', { type: 'frame', inst: 'c', x: 100, y: 0 }), { x: 0, y: 0 }, 1.5)).toEqual({ x: 150, y: 0 });
  });

  it('the text panel takes them as one, with only what they share', () => {
    setLab('multi', false);
    const one = asOne([item('a', { text: 'A', fw: 700, ff: 'inter', x: 0 }), item('b', { text: 'B', fw: 700, ff: 'onest', x: 300 })])!;
    expect(one.fw).toBe(700);
    expect(one.ff).toBeUndefined();
    expect([one.x, one.w]).toEqual([0, 400]);
    const icon = item('icon', { type: 'icon', fs: 12 });
    expect(asOne([item('a'), icon])).toBeNull();
    expect(asOne([icon, item('b', { text: 'Text', fs: 32 })])?.fs).toBe(32);
    expect(asOne([icon, item('b', { nt: true, type: 'rect', text: 'Disabled' })])).toBeNull();
  });
});
