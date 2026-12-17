import { describe, expect, it } from 'vitest';
import { fontOf, layoutHeight, layoutText } from '../src/canvas/text';
import type { Item } from '../src/model/types';

const ctx = {
  font: '',
  measureText: (text: string) => ({ width: text.length * 10, fontBoundingBoxAscent: 16, fontBoundingBoxDescent: 4 }),
} as CanvasRenderingContext2D;
const sample: Item = { id: 't', type: 'text', x: 0, y: 0, w: 200, h: 52, z: 0, fs: 20, text: 'First\nSecond' };
const layout = (it: Item) => layoutText(ctx, it.text!, it.w, Infinity, it.fs!, fontOf(it));

describe('line spacing', () => {
  it('keeps the exact default on old boards and leaves other object types alone', () => {
    expect(layoutHeight(layout(sample))).toBeCloseTo(51.2);
    expect(layoutHeight(layout({ ...sample, type: 'sticky', lh: 2 }))).toBeCloseTo(51.2);
  });

  it('changes the height of both wrapped lines and explicit breaks without reflow', () => {
    const narrow = { ...sample, text: 'One two\nThree', w: 52 };
    const spaced = layout({ ...narrow, lh: 1.5 });
    expect(spaced.lines).toEqual(layout(narrow).lines);
    expect(layoutHeight(spaced)).toBe(90);
  });

  it('uses the largest font on each line for mixed text', () => {
    const mixed = layout({ ...sample, lh: 1.5, rs: [{ s: 1, e: 3, fs: 32 }] });
    expect(mixed.rows?.map(row => row.height)).toEqual([48, 30]);
    expect(layoutHeight(mixed)).toBe(78);
  });
});
