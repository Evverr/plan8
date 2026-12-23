import { describe, expect, it } from 'vitest';
import { snapLineEnd, snapToGuides, snapVertex, snapRectangleEdge } from '../src/canvas/guides';

describe('two-point line snapping', () => {
  const a = { x: 10, y: 20 };
  it('projects onto both axes and both diagonals in either direction', () => {
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const x1 = a.x + x * 100, y1 = a.y + y * 100;
      expect(snapLineEnd(a, { x: x1, y: a.y + y * 4 }, 1)).toEqual({ x: x1, y: a.y });
      expect(snapLineEnd(a, { x: a.x + x * 4, y: y1 }, 1)).toEqual({ x: a.x, y: y1 });
      expect(snapLineEnd(a, { x: x1 + x * 3, y: y1 - y * 3 }, 1)).toEqual({ x: x1, y: y1 });
    }
  });

  it('releases after five screen pixels and leaves short, off-angle lines alone', () => {
    for (const z of [.25, 1, 2]) {
      const end = { x: a.x + 150 / z, y: a.y + 6 / z };
      expect(snapLineEnd(a, end, z)).toEqual(end);
      expect(snapLineEnd(a, { ...end, y: a.y + 5 / z }, z).y).toBe(a.y);
    }
    expect(snapLineEnd(a, { x: 20, y: 23 }, 1)).toEqual({ x: 20, y: 23 });
  });
});

describe('alignment guides', () => {
  const other = { x: 0, y: 0, w: 100, h: 100 };

  it('nudges a box to line up when close, with a guide across both', () => {
    // Its top 4 under the other's: pulled up to it, a level guide along y 0 from one box to the other
    // (and its bottom now lines up with the other's middle, so another along y 50).
    const { dx, dy, guides } = snapToGuides({ x: 300, y: 4, w: 50, h: 50 }, [other], 6);
    expect(dx).toBe(0);
    expect(dy).toBe(-4);
    expect(guides).toEqual([{ x1: 0, y1: 0, x2: 350, y2: 0 }, { x1: 0, y1: 50, x2: 350, y2: 50 }]);
  });

  it('lines up middles too', () => {
    const { dx, guides } = snapToGuides({ x: 27, y: 300, w: 50, h: 50 }, [other], 6);
    expect(dx).toBe(-2);
    expect(guides).toEqual([{ x1: 50, y1: 0, x2: 50, y2: 350 }]);
  });

  it('leaves a box alone when nothing is near', () => {
    expect(snapToGuides({ x: 300, y: 300, w: 50, h: 50 }, [other], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
  });
});

describe('smart vertex guides', () => {
  it('centres the apex across a tilted base and releases beyond the screen tolerance', () => {
    const points = [{x:0,y:0}, {x:100,y:100}, {x:0,y:100}];
    const near = snapVertex(points, 2, {x:3,y:103}, 1);
    expect(near.point.x).toBeCloseTo(0);
    expect(near.point.y).toBeCloseTo(100);
    expect(near.guides).toHaveLength(1);
    expect(snapVertex(points, 2, {x:3,y:103}, 2).guides).toEqual([]);
  });

  it('aligns with a neighbour and leaves the other coordinate free', () => {
    const points = [{x:31,y:6}, {x:80,y:90}, {x:90,y:150}];
    const snap = snapVertex(points, 1, {x:33,y:109}, 1, {closed:false});
    expect(snap.point).toEqual({x:31,y:109});
    expect(snap.guides).toHaveLength(1);
    expect(snapVertex(points, 0, {x:54,y:89}, 1, {closed:false}).point).toEqual({x:54,y:90});
  });

  it('releases a neighbour beyond five screen pixels and ignores nonadjacent ends', () => {
    const points = [{x:0,y:0}, {x:50,y:100}, {x:90,y:150}];
    const snap = snapVertex(points, 0, {x:89,y:106}, 1, {closed:false});
    expect(snap.guides).toEqual([]);
  });

  it('restores a rectangle one side at a time', () => {
    const points = [{x:15,y:25}, {x:120,y:0}, {x:120,y:80}, {x:0,y:80}];
    expect(snapVertex(points, 0, {x:4,y:25}, 1).point).toEqual({x:0,y:25});
    const both = snapVertex(points, 0, {x:4,y:-3}, 1);
    expect(both.point).toEqual({x:0,y:0});
    expect(both.guides).toHaveLength(2);
    expect(snapVertex(points, 0, {x:15,y:25}, 1).guides).toEqual([]);
  });
});

describe('smart rectangle side guides', () => {
  it('keeps both corners square while moving the side freely across its normal', () => {
    const pts = [{x:0,y:0},{x:100,y:0},{x:100,y:80},{x:0,y:80}];
    const snap = snapRectangleEdge(pts, 0, {x:4,y:-23}, 1);
    expect(snap.point).toEqual({x:0,y:-23});
    expect(snap.guides).toHaveLength(2);
    expect(snapRectangleEdge(pts, 0, {x:4,y:-23}, 2).guides).toEqual([]);
  });

  it('snaps the closing side of a rotated rectangle', () => {
    const pts = [{x:0,y:0},{x:80,y:80},{x:40,y:120},{x:-40,y:40}];
    const snap = snapRectangleEdge(pts, 3, {x:-52,y:32}, 1);
    expect(snap.point.x).toBeCloseTo(-50);
    expect(snap.point.y).toBeCloseTo(30);
    expect(snap.guides).toHaveLength(2);
  });
});

describe('smart shape recovery', () => {
  it('aligns one opposite pair or both sides of a parallelogram', () => {
    const pts = [{x:20,y:40},{x:100,y:0},{x:130,y:80},{x:30,y:80}];
    const one = snapVertex(pts, 0, {x:48,y:3}, 1);
    expect(one.point).toEqual({x:48,y:0});
    expect(one.guides.length).toBeGreaterThan(0);
    const both = snapVertex(pts, 0, {x:3,y:-2}, 1);
    expect(both.point.x).toBeCloseTo(0);
    expect(both.point.y).toBeCloseTo(0);
  });

  it('finds either equilateral apex without moving the base', () => {
    const pts = [{x:0,y:0},{x:100,y:0},{x:20,y:50}];
    for (const sign of [-1,1]) {
      const snap = snapVertex(pts, 2, {x:52,y:sign*85}, 1);
      expect(snap.point.x).toBeCloseTo(50);
      expect(snap.point.y).toBeCloseTo(sign*50*Math.sqrt(3));
    }
  });

  it.each([[5,2],[6,5],[10,4],[10,7]])('restores vertex %i-sided outline, index %i', (n,index) => {
    const pts = Array.from({length:n}, (_,i) => {
      const t = .37 - 2*Math.PI*i/n, r = n === 10 && i%2 ? 45 : 100;
      return {x:13+r*Math.cos(t),y:75+r*Math.sin(t)};
    });
    const target = pts[index];
    pts[index] = {x:400,y:300};
    const raw = {x:target.x+3,y:target.y+2};
    const snap = snapVertex(pts,index,raw,1);
    expect(snap.point.x).toBeCloseTo(target.x);
    expect(snap.point.y).toBeCloseTo(target.y);
    expect(snap.guides.length).toBeGreaterThan(0);
    expect(snapVertex(pts,index,raw,2).point).toEqual(raw);
    // Open paths may still align one coordinate with a neighbour.
    const open = snapVertex(pts,index,raw,1,{closed:false});
    expect(open.point.x).toBe(raw.x);
  });
});
