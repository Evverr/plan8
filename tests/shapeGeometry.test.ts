import { expect, it } from 'vitest';
import { changeCornerCount, hitItem, polyPoints } from '../src/canvas/geometry';
import { Board } from '../src/model/board';
import { textInsets, type Item, type PolyShape } from '../src/model/types';
import { geometryControl } from '../src/labs/shapeGeometry';
import { parameters, sharedGroups } from '../src/labs/sharedParams';
import { swapPatch } from '../src/labs/swap';
import { labOn, setLab } from '../src/labs/labs';

const shape = (kind: PolyShape, props: Partial<Item> = {}): Item => ({
  id:kind, type:'polygon', shape:kind, x:0, y:0, w:200, h:100, z:1, ...props,
});

it('keeps the original profiles and the slope of imported parallelograms', () => {
  expect(polyPoints(shape('parallelogram'))[0].x).toBe(50);
  expect(polyPoints(shape('trapezoid'))[0].x).toBe(44);
  expect(polyPoints(shape('flowManual'))[3].x).toBe(40);
  expect(polyPoints(shape('flowLeanLeft'))[3].x).toBe(40);
  const imported = shape('parallelogram', { parallelogramSlope:-.25 });
  expect(polyPoints(imported)[3].x).toBe(25);
  expect(geometryControl(imported)?.value).toBe(-14);
  expect(geometryControl(shape('flowDocument'))?.value).toBe(26);
});

it.each(['parallelogram','trapezoid','flowLeanLeft','flowManual'] as const)(
  '%s measures degrees from vertical, reverses and stays inside narrow boxes', kind => {
    const it = shape(kind, { shapeAngle:30 });
    expect(polyPoints(it)[0].x).toBeCloseTo(100 * Math.tan(Math.PI / 6));
    expect(polyPoints({ ...it, shapeAngle:-30 })[3].x).toBeCloseTo(polyPoints(it)[0].x);
    expect(hitItem([it], { x:5,y:5 }, 1)).toBeNull();
    const straight = { ...it, shapeAngle:0 };
    expect(hitItem([straight], { x:5,y:5 }, 1)).toBe(straight);
    const narrow = { ...it, w:20 };
    expect(polyPoints(narrow)[0].x).toBeLessThan(10);
    expect(geometryControl(narrow)?.value).toBe(5);
    expect(textInsets({ ...it, textPaddingX:4 }).left).toBe(4);
    const initial = shape(kind);
    const tilted = shape(kind, { shapeAngle:geometryControl(initial)!.value + 1 });
    expect(Math.abs(textInsets(tilted).left - textInsets(initial).left)).toBeLessThan(4);
  });

it.each(['longHexagon','flowFlag','flowInput','flowLoop','flowCard','flowDisplay'] as const)(
  '%s keeps the box while changing the slope', kind => {
    const it = shape(kind);
    const control = geometryControl(it)!;
    expect(control.key).toBe('shapeAngle');
    const changed = polyPoints({ ...it, shapeAngle:control.max });
    expect(changed).not.toEqual(polyPoints(it));
    for (const axis of ['x','y'] as const) {
      expect(Math.min(...changed.map(p => p[axis]))).toBeCloseTo(0);
      expect(Math.max(...changed.map(p => p[axis]))).toBeCloseTo(axis === 'x' ? it.w : it.h);
    }
  });

it('adjusts depth separately from ray count, even with three rays', () => {
  const original = shape('star', { rayDepth:70 });
  const deeper = polyPoints(original);
  expect(deeper).toHaveLength(10);
  expect(deeper[1].x).toBeLessThan(polyPoints({ ...original, rayDepth:20 })[1].x);
  for (const n of [3,8,32]) {
    const star = { ...original, ...changeCornerCount(original,n) };
    expect(geometryControl(star)?.value).toBe(70);
    expect(polyPoints(star)).toHaveLength(n * 2);
  }
});

it('changes the document wave for hit testing, text and undo without affecting other sheets', () => {
  const board = new Board(), doc = shape('flowDocument'), point = { x:150, y:90 };
  const outline = polyPoints(doc);
  board.add(doc);
  board.undoManager.stopCapturing();
  board.update(doc.id, { waveHeight:0 });
  expect(hitItem([doc], point, 1)).toBeNull();
  expect(hitItem([board.get(doc.id)!], point, 1)?.id).toBe(doc.id);
  // Both settings include the same 2% optical lift for text on polygons.
  expect(textInsets({ ...doc, waveHeight:40 }).bottom - textInsets(doc).bottom).toBe(14);
  expect(polyPoints(doc)).toEqual(outline);
  board.undo();
  expect(polyPoints(board.get(doc.id)!)).toEqual(outline);
});

it('offers only common adjustments and keeps edited shapes intact when the controls are off', () => {
  const a = shape('flowLeanLeft', { shapeAngle:-10 }), b = shape('trapezoid'), star = shape('star');
  const group = (it: Item) => [{ targets:[it], keys:parameters(it, () => undefined) }];
  expect(sharedGroups([group(a),group(b)])[0].keys.has('shapeAngle')).toBe(true);
  expect(sharedGroups([group(a),group(star)])[0].keys.has('shapeAngle')).toBe(false);
  expect({ ...a, ...swapPatch(a,'shape','flowLoop') }.shapeAngle).toBeUndefined();
  const before = polyPoints(a), enabled = labOn('shapeGeometry');
  try {
    setLab('shapeGeometry',false);
    expect(group(a)[0].keys.has('shapeAngle')).toBe(false);
    expect(polyPoints(a)).toEqual(before);
  } finally { setLab('shapeGeometry',enabled); }
});
