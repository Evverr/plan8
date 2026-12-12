import { describe, expect, it } from 'vitest';
import type { Item, Link } from '../src/model/types';
import { linkHandles, linkShape, movedStretch, squared, throughSmoothly } from '../src/canvas/geometry';
import * as geometry from '../src/canvas/geometry';

type MiddleHandleBox = (link: Link, shape: { pts: Array<{ x: number; y: number }> }, middle: { p: { x: number; y: number }; at: number }, zoom: number) =>
  { x: number; y: number; w: number; h: number; pill: boolean };
type MiddleHandleHit = (link: Link, shape: { pts: Array<{ x: number; y: number }> }, middle: { p: { x: number; y: number }; at: number }, zoom: number,
  point: { x: number; y: number }, reach: number) => boolean;

const middleHandleBox = (geometry as typeof geometry & { linkMiddleHandleBox?: MiddleHandleBox }).linkMiddleHandleBox;
const middleHandleHit = (geometry as typeof geometry & { linkMiddleHandleHit?: MiddleHandleHit }).linkMiddleHandleHit;

const box = (id: string, x: number, y: number): Item => ({ id, type: 'sticky', x, y, w: 100, h: 100, z: 1 });
const items = new Map([['a', box('a', 0, 0)], ['b', box('b', 400, 0)]]);
const get = (id: string) => items.get(id);

describe('nodes on a link', () => {
  it('a smooth link runs through its nodes, from the edges toward them', () => {
    const l: Link = { id: 'L', from: 'a', to: 'b', via: [{ x: 250, y: 200 }] };
    const sh = linkShape(l, get)!;
    expect(sh.pts.some((p) => p.x === 250 && p.y === 200)).toBe(true);
    expect(sh.pts[0].y).toBeGreaterThan(50);
    expect(sh.curve).toBeUndefined();
  });

  it('a straight one goes from one to the next', () => {
    const sh = linkShape({ id: 'L', from: 'a', to: 'b', style: 'straight', via: [{ x: 250, y: 200 }] }, get)!;
    expect(sh.pts.length).toBe(3);
    expect(sh.pts[1]).toEqual({ x: 250, y: 200 });
  });

  it('handles: its nodes, and the middles of the stretches between ends and nodes', () => {
    const l: Link = { id: 'L', from: 'a', to: 'b', style: 'straight', via: [{ x: 250, y: 200 }] };
    const h = linkHandles(l, linkShape(l, get)!);
    expect(h.nodes).toEqual([{ x: 250, y: 200 }]);
    expect(h.middles.map((m) => m.at)).toEqual([0, 1]);
  });

  it('a smooth curve through points passes through each of them', () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 50 }, { x: 200, y: 0 }], c = throughSmoothly(pts, 8);
    for (const p of pts) expect(c).toContainEqual(p);
  });
});

describe('a right-angled link moved by its stretches', () => {
  // Out of the right side at (100, 50), across, down, across into (400, 250).
  const route = [{ x: 100, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 250 }, { x: 400, y: 250 }];

  it.each([0.25, 1, 3])('joins adjacent stretches within two screen pixels at zoom %s', zoom => {
    const path = [{ x: 0, y: 10.5 }, { x: 40, y: 10.5 }, { x: 40, y: 60 }, { x: 80, y: 60 }, { x: 80, y: 100 }, { x: 120, y: 100 }];
    const swap = ({ x, y }: { x: number; y: number }) => ({ x: y, y: x });
    for (const sign of [-1, 1]) {
      const v = 10.5 + sign * 2 / zoom;
      const joined = [{ x: 80, y: 10.5 }, { x: 80, y: 100 }];
      expect(movedStretch(path, 2, v, 24, zoom)).toEqual(joined);
      expect(movedStretch(path.map(swap), 2, v, 24, zoom)).toEqual(joined.map(swap));
      expect(movedStretch(path, 2, 10.5 + sign * 3 / zoom, 24, zoom)).toHaveLength(4);
      expect(movedStretch(path, 2, 100 + sign / zoom, 24, zoom)).toEqual([{ x: 40, y: 10.5 }, { x: 40, y: 100 }]);
    }
  });

  it('a stretch between bends moves across, the bends either side with it', () => {
    expect(movedStretch(route, 1, 320)).toEqual([{ x: 320, y: 50 }, { x: 320, y: 250 }]);
  });

  it('the stretch at the arrow gets a new bend out of its item', () => {
    expect(movedStretch(route, 2, 150)).toEqual([{ x: 250, y: 50 }, { x: 250, y: 150 }, { x: 376, y: 150 }, { x: 376, y: 250 }]);
  });

  it('bends not in line made square, turning the other way from the stretch before', () => {
    expect(squared([{ x: 0, y: 0 }, { x: 100, y: 80 }, { x: 200, y: 80 }], true)).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 200, y: 80 }]);
  });

  it('uses 20 by 8 pixel pills along long horizontal and vertical stretches', () => {
    expect(middleHandleBox).toBeTypeOf('function');
    const link: Link = { id: 'L', from: 'a', to: 'b', style: 'elbow' };
    const shape = { pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }] };
    const [horizontal, vertical] = linkHandles(link, shape).middles;

    expect(middleHandleBox!(link, shape, horizontal, 1)).toEqual({ x: 40, y: -4, w: 20, h: 8, pill: true });
    expect(middleHandleBox!(link, shape, vertical, 1)).toEqual({ x: 96, y: 15, w: 8, h: 20, pill: true });
    expect(middleHandleBox!(link, shape, horizontal, 2)).toEqual({ x: 45, y: -2, w: 10, h: 4, pill: true });
  });

  it('keeps an 8 pixel circle when an elbow stretch is too short', () => {
    expect(middleHandleBox).toBeTypeOf('function');
    const link: Link = { id: 'L', from: 'a', to: 'b', style: 'elbow' };
    const shape = { pts: [{ x: 0, y: 0 }, { x: 15, y: 0 }] };
    const [middle] = linkHandles(link, shape).middles;

    expect(middleHandleBox!(link, shape, middle, 1)).toEqual({ x: 3.5, y: -4, w: 8, h: 8, pill: false });
  });

  it('keeps a circle on a long non-elbow link', () => {
    expect(middleHandleBox).toBeTypeOf('function');
    const link: Link = { id: 'L', from: 'a', to: 'b', style: 'straight' };
    const shape = { pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }] };
    const [middle] = linkHandles(link, shape).middles;

    expect(middleHandleBox!(link, shape, middle, 1)).toEqual({ x: 46, y: -4, w: 8, h: 8, pill: false });
  });

  it('takes the pointer across the whole pill while keeping the old reach around it', () => {
    expect(middleHandleHit).toBeTypeOf('function');
    const link: Link = { id: 'L', from: 'a', to: 'b', style: 'elbow' };
    const shape = { pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }] };
    const [middle] = linkHandles(link, shape).middles;

    expect(middleHandleHit!(link, shape, middle, 1, { x: 59, y: 0 }, 7)).toBe(true);
    expect(middleHandleHit!(link, shape, middle, 1, { x: 64, y: 0 }, 7)).toBe(false);
  });
});
