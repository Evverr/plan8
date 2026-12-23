import { describe, expect, it } from 'vitest';
import { hitItem, polyPoints, pointInPolygon } from '../src/canvas/geometry';
import { isPoly } from '../src/editor/tools';
import { DIAGRAM_SHAPES, diagramTools } from '../src/labs/diagramShapes';
import { swapPatch } from '../src/labs/swap';
import { specialShapeSize, textInsets, type Item } from '../src/model/types';

const box: Item = { id:'s', type:'rect', x:20, y:30, w:200, h:100, z:1, sc:'none' };

describe('flowchart symbols', () => {
  it('offers distinct shapes in addition to the existing pair', () => {
    expect(diagramTools[28]).toBe('flowActor');
    expect(new Set(diagramTools.map(key => DIAGRAM_SHAPES[key].label)).size).toBe(diagramTools.length);
    expect(new Set(diagramTools.map(key => {
      const { outline, lines } = DIAGRAM_SHAPES[key];
      return JSON.stringify([outline, lines]);
    })).size).toBe(diagramTools.length);
  });

  it.each(diagramTools)('%s has a usable outline, caption and replacement', key => {
    expect(isPoly(key)).toBe(true);
    const shape = { ...box, ...swapPatch(box, 'shape', key), ...specialShapeSize(key) };
    expect(shape).toMatchObject({ type:'polygon', shape:key });
    const outline = polyPoints(shape);
    for (const [axis, dimension] of [['x','w'],['y','h']] as const) {
      expect(Math.min(...outline.map(p => p[axis]))).toBeCloseTo(shape[axis]);
      expect(Math.max(...outline.map(p => p[axis]))).toBeCloseTo(shape[axis] + shape[dimension]);
    }
    const { left, top, right, bottom } = textInsets(shape);
    expect(shape.w - left - right).toBeGreaterThan(40);
    expect(shape.h - top - bottom).toBeGreaterThan(20);
    const center = { x:shape.x + (shape.w + left - right)/2, y:shape.y + (shape.h + top - bottom)/2 };
    expect(pointInPolygon(center, outline)).toBe(true);
    expect(hitItem([shape],center,1)?.id).toBe('s');
    if (DIAGRAM_SHAPES[key].lines.length) expect(shape.sc).not.toBe('none');
  });

  it('picks the head, arms and legs as one spectator, leaving the gaps clear', () => {
    const actor: Item = { ...box, type:'polygon', shape:'flowActor', ...specialShapeSize('flowActor') };
    const hit = (x:number, y:number) => hitItem([actor], { x:actor.x+x, y:actor.y+y }, 1);
    for (const [x,y] of [[36,30],[6,76],[36,89],[12,120],[60,120]]) expect(hit(x,y)).toBe(actor);
    expect(hit(8,95)).toBeNull();
    expect(hit(36,125)).toBeNull();
  });

  it('ignores the empty corners of a stack and the area below a document wave', () => {
    const docs: Item = { ...box, type:'polygon', shape:'flowDocuments' };
    expect(hitItem([docs], {x:22,y:32},1)).toBeNull();
    expect(hitItem([docs], {x:210,y:34},1)?.id).toBe('s');
    const doc: Item = { ...docs, shape:'flowDocument' };
    expect(hitItem([doc], {x:70,y:125},1)?.id).toBe('s');
    expect(hitItem([doc], {x:170,y:125},1)).toBeNull();
    expect(DIAGRAM_SHAPES.flowSubprocess.lines).toHaveLength(2);
  });
});
