import { expect, it } from 'vitest';
import * as Y from 'yjs';
import { boundsOf } from '../src/canvas/geometry';
import { paintedBox, paintShadow, supportsShadow } from '../src/labs/shapeShadow';
import { Board } from '../src/model/board';
import { isShape, type Item } from '../src/model/types';

const rect: Item = { id: 'r', type: 'rect', x: 10, y: 20, w: 80, h: 40, z: 1, sc: 'none' };

it('saves a full-alpha shadow layer in Safari and restores the opacity from The Basics', () => {
  let saved = 0, painted = 0;
  const ctx = {
    globalAlpha: 0.09,
    save() { saved = this.globalAlpha; },
    fill() { painted = this.globalAlpha; },
    restore() { this.globalAlpha = saved; },
  };
  paintShadow(ctx as unknown as CanvasRenderingContext2D, { ...rect, shadow: true }, 1, 'fill');
  expect(saved).toBe(1);
  expect(painted).toBe(0.09);
  expect(ctx.globalAlpha).toBe(0.09);
});

it('leaves legacy shapes alone and expands only the painted bounds for signed offsets and blur', () => {
  const shape = { ...rect, shadow: true, shadowX: -25, shadowY: 12, shadowBlur: 4 };
  const original = boundsOf([rect]);
  expect(boundsOf([rect], paintedBox)).toEqual(original);
  expect(boundsOf([shape])).toEqual(original);
  expect(boundsOf([shape], paintedBox)).toEqual({ x: -23, y: 20, w: 113, h: 60 });
  expect(boundsOf([{ ...shape, shadowOpacity: 0 }], paintedBox)).toEqual(original);
  expect(boundsOf([{ ...shape, shadow: false }], paintedBox)).toEqual(original);
});

it('offers shadows on shapes, including pen polygons, and excludes cards drawn as rectangles', () => {
  const shapes: Item[] = [rect, { ...rect, type: 'ellipse' }, { ...rect, type: 'polygon' }];
  expect(shapes.every(isShape)).toBe(true);
  expect(isShape({ ...rect, hd: true })).toBe(false);
  expect(isShape({ ...rect, type: 'frame' })).toBe(false);
});

it('casts frame shadows without changing the bounds of components or other frame-based tools', () => {
  const frame: Item = { ...rect, type: 'frame', shadow: true, shadowX: 30, shadowY: 0, shadowBlur: 0 };
  expect(paintedBox(frame)).toEqual({ x: 10, y: 20, w: 110, h: 40 });
  expect(supportsShadow({ ...frame, fold: { w: 80, h: 40 } })).toBe(true);
  for (const extra of [{ comp: true }, { inst: 'master' }, { kb: [] }, { tl: 'timeline' }]) {
    expect(supportsShadow({ ...frame, ...extra })).toBe(false);
  }
});

it('merges concurrent edits to different shadow parameters and keeps them when reopened', () => {
  const a = new Board(), b = new Board();
  a.add({ ...rect, shadow: true });
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
  a.update(rect.id, { shadowBlur: 0, shadowX: -12 });
  b.update(rect.id, { shadowY: 22, shadowColor: '#224466', shadowOpacity: 0.6 });
  const reopened = new Board();
  Y.applyUpdate(reopened.doc, Y.mergeUpdates([Y.encodeStateAsUpdate(a.doc), Y.encodeStateAsUpdate(b.doc)]));
  expect(reopened.get(rect.id)).toMatchObject({
    shadow: true, shadowBlur: 0, shadowX: -12, shadowY: 22, shadowColor: '#224466', shadowOpacity: 0.6,
  });
});
