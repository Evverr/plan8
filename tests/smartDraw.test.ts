import { describe, expect, it } from 'vitest';
import { headWings, matchesHead, recognizeStroke, snapSides } from '../src/editor/smartDraw';
import { arcBetween, arrowPoints } from '../src/canvas/geometry';

const path = (...pairs: number[][]) => pairs.map(([x, y]) => ({ x, y }));
const oval = (rx: number, ry: number, sweep = 2 * Math.PI, noise = 0) =>
  Array.from({ length: 101 }, (_, i) => ({
    x: 300 + rx * Math.cos(sweep * i / 100) + noise * Math.sin(i * .4),
    y: -125 + ry * Math.sin(sweep * i / 100) + noise * Math.cos(i * .32),
  }));

describe('smart drawing', () => {
  it('straightens a wobbly line and keeps its endpoints', () => {
    const ps = path([5, 4], [25, 6], [70, 3], [103, 5]);
    expect(recognizeStroke(ps, 1)).toEqual({ kind: 'line', a: ps[0], b: ps[3], bend: 0 });
  });
  it('preserves both directions and major arcs', () => {
    for (const sweep of [1.3, -Math.PI, 4.8, -5.4]) {
      const s = recognizeStroke(oval(80, 80, sweep, 1), 1);
      if (s?.kind !== 'arc') throw Error('Expected arc: ' + sweep);
      expect(Math.abs(arcBetween(s.a, s.b, s.bend)!.sweep - sweep)).toBeLessThan(.1);
    }
  });
  it('recognizes rough circles and elongated ellipses at different zooms', () => {
    for (const z of [.2, 1, 3]) {
      const s = recognizeStroke(oval(80, 77, 6.18, 2), z);
      if (s?.kind !== 'ellipse') throw Error('Expected circle');
      expect(s.box.w).toBe(s.box.h);
      expect(recognizeStroke(oval(120, 42), z)?.kind).toBe('ellipse');
    }
  });
  it('finds three independent vertices even when starting on a side', () => {
    const s = recognizeStroke(path([45, 95], [0, 98], [52, 0], [102, 99], [49, 96]), 1);
    expect(s?.kind === 'polygon' && s.corners.length).toBe(3);
  });
  it('squares a roughly equal rectangle and preserves a long rectangle', () => {
    for (const width of [103, 220]) {
      const s = recognizeStroke(path([0, 0], [width, 3], [width - 2, 101], [1, 98], [0, 4]), 1);
      if (s?.kind !== 'polygon') throw Error('Expected rectangle');
      expect(s.corners).toHaveLength(4);
      const [a, b, c] = s.corners;
      expect(Math.abs(b.x - a.x - (c.y - b.y)) < .01).toBe(width === 103);
    }
  });
  it('tolerates shaky outlines and gaps where the ends miss each other', () => {
    expect(recognizeStroke(oval(85, 78, 5.7, 11), 1)?.kind).toBe('ellipse');
    const triangle = recognizeStroke(path([10, 94], [32, 60], [52, 2], [85, 55], [105, 102], [66, 91], [38, 98]), 1);
    expect(triangle?.kind === 'polygon' && triangle.corners.length).toBe(3);
    const square = recognizeStroke(path([3, 8], [55, 0], [100, 9], [91, 50], [105, 99], [45, 94], [0, 103], [9, 39]), 1);
    expect(square?.kind === 'polygon' && square.corners.length).toBe(4);
    expect(recognizeStroke(path([0, 0], [22, 7], [58, -5], [100, 0]), 1)?.kind).toBe('line');
  });
  it('straightens a rough elbow without turning a smooth arc into a corner', () => {
    const s = recognizeStroke(path([0, 0], [4, 45], [2, 96], [54, 101], [100, 98]), 1);
    if (s?.kind !== 'corner') throw Error('Expected corner');
    expect(Math.hypot(s.a.x-s.tip.x, s.a.y-s.tip.y)).toBeCloseTo(Math.hypot(s.b.x-s.tip.x, s.b.y-s.tip.y));
    expect(s.tip).toEqual({ x: 0, y: 98 });
    expect(recognizeStroke(oval(90, 90, Math.PI / 2), 1)?.kind).toBe('arc');
  });
  it('recognizes a returning arrow stroke and a separately drawn head', () => {
    const [a, b] = path([0, 0], [160, 0]);
    const head = path([130, -16], [158, 2], [123, 19]);
    expect(matchesHead(head, a, b, 1)).toBe(true);
    expect(matchesHead(head, b, a, 1)).toBe(false);
    expect(recognizeStroke([a, b, ...head], 1)?.kind).toBe('arrow');
    const leftWing = headWings(path([157, 5], [130, 23]), a, b, 1);
    const rightWing = headWings(path([130, -19], [160, 0]), a, b, 1);
    expect(leftWing | rightWing).toBe(3);
    expect(leftWing).not.toBe(3);
    expect(matchesHead(path([154,-3],[160,0],[155,3]), a,b,1)).toBe(false);
    expect(recognizeStroke([a,b,{x:155,y:3},{x:160,y:0},{x:156,y:-2}],1)?.kind).toBe('line');
    expect(recognizeStroke([a, b, { x: 126, y: -17 }], 1)?.kind).toBe('line');
    const [, tip, left, , right] = arrowPoints(a, b);
    expect(Math.atan2(Math.abs(left.y - right.y) / 2, tip.x - left.x) * 360 / Math.PI).toBeCloseTo(75);
    for (const end of path([32, 0], [160, 0], [-500, 700])) {
      const [, t, wing] = arrowPoints(a, end);
      expect(Math.hypot(wing.x - t.x, wing.y - t.y)).toBeCloseTo(24);
    }
  });
  it('keeps corners through 120 degrees and rounds wider turns', () => {
    for (const degrees of [90, 115, 120, 121, 135, 150]) {
      const h = 100 / Math.tan(degrees * Math.PI / 360);
      const result = recognizeStroke(path([-100, 0], [0, -h], [100, 0]), 1);
      expect(result?.kind, String(degrees)).toBe(degrees <= 120 ? 'corner' : 'arc');
    }
  });
  it('keeps a single hook at either end a line', () => {
    const ps = path([19, 12], [0, 0], [85, 1], [180, 0]);
    expect(recognizeStroke(ps, 1)?.kind).toBe('line');
    expect(recognizeStroke([...ps].reverse(), 1)?.kind).toBe('line');
  });
  it('trims overshoots after returning to the start, including between samples', () => {
    expect(recognizeStroke([...oval(80, 80), {x:465,y:-150}], 1)?.kind).toBe('ellipse');
    const square = recognizeStroke(path([0,0],[100,0],[100,100],[0,100],[2,-48]), 1);
    expect(square?.kind === 'polygon' && square.corners.length).toBe(4);
    const triangle = recognizeStroke(path([0,0],[100,0],[50,100],[4,4],[-42,22]), 1);
    expect(triangle?.kind === 'polygon' && triangle.corners.length).toBe(3);
  });
  it('snaps near-axis sides to visible grid lines and preserves deliberate slopes', () => {
    expect(snapSides(path([0, 49], [120, 49]), 'grid', 1)[0].y).toBe(56);
    const triangle = snapSides(path([3, 109], [56, 7], [111, 115]), 'lines', 1);
    expect([triangle[0].y, triangle[2].y]).toEqual([111, 111]);
    const rect = snapSides(path([30, 55], [139, 55], [139, 141], [30, 141]), 'grid', 1);
    expect(rect).toEqual(path([28, 56], [140, 56], [140, 140], [28, 140]));
    expect(snapSides(path([4, 43], [99, 45]), 'ruled', 1)).toEqual(path([4, 42], [99, 42]));
    expect(snapSides(path([0, 0], [110, 32]), 'grid', 1)).toEqual(path([0, 0], [110, 32]));
    expect(snapSides(path([0, 72], [110, 75]), 'lines', .4)[0].y).toBe(74);
  });
  it('accepts an uneven head around a straight shaft, including an overshot tip', () => {
    expect(recognizeStroke(path([0,0],[100,1],[200,0],[162,-26],[208,9],[177,8]),1)?.kind).toBe('arrow');
    expect(matchesHead(path([157,-28],[194,4],[178,6]), {x:0,y:0}, {x:200,y:0}, 1)).toBe(true);
  });
  const radial = (n: number, step = 1, inner = 1) => Array.from({length:n}, (_, i) => {
    const t = 2*Math.PI*i*step/n - Math.PI/2 + .06, r = i%2 ? 100*inner : 100;
    return {x:r*Math.cos(t)+4*Math.sin(i*4), y:r*Math.sin(t)+3*Math.cos(i*3)};
  });
  it('keeps a tall hand-drawn diamond and gives it equal sides', () => {
    const s = recognizeStroke(path([1,-106],[58,4],[-3,110],[-62,0],[3,-102]),1);
    if (s?.kind !== 'polygon') throw Error('Expected diamond');
    expect(s.corners).toHaveLength(4);
    const sides = s.corners.map((p,i) => Math.hypot(p.x-s.corners[(i+1)%4].x,p.y-s.corners[(i+1)%4].y));
    expect(Math.max(...sides)-Math.min(...sides)).toBeLessThan(.01);
  });
  it('distinguishes pentagons and hexagons from circles, including a start on an edge', () => {
    for (const n of [5,6]) {
      const ps = radial(n), mid = {x:(ps[0].x+ps[n-1].x)/2,y:(ps[0].y+ps[n-1].y)/2};
      for (const stroke of [[mid,...ps,mid],[...ps,ps[0]].reverse()]) {
        const s = recognizeStroke(stroke,1);
        expect(s?.kind === 'polygon' && s.corners.length).toBe(n);
      }
    }
    expect(recognizeStroke(oval(90,90,2*Math.PI,4),1)?.kind).toBe('ellipse');
  });
  it('turns an outlined star or a crossing five-stroke star into ten editable corners', () => {
    for (const ps of [radial(10,1,.47),radial(5,2)]) {
      const s = recognizeStroke([...ps,ps[0]],1);
      expect(s?.kind === 'polygon' && s.corners.length).toBe(10);
    }
  });
  it('leaves tiny marks, repeated loops and zigzags freehand', () => {
    expect(recognizeStroke(path([0, 0], [1, 1]), 1)).toBeNull();
    expect(recognizeStroke(oval(80, 80, 4 * Math.PI), 1)).toBeNull();
    expect(recognizeStroke(path([0, 0], [20, 80], [40, 0], [60, 80], [80, 0]), 1)).toBeNull();
  });
});
