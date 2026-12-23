import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { fromLocal, linkShape, polyPoints, toLocal, type Point } from '../src/canvas/geometry';
import { contourAt, contourFromSide, contourPort, fixedContourPins, nearContour, pinBeforeMove } from '../src/labs/contourLinks';
import { setLab } from '../src/labs/labs';
import { Board } from '../src/model/board';
import type { Item, Link, PolyShape } from '../src/model/types';

const a: Item = { id: 'a', type: 'polygon', shape: 'rhombus', x: 0, y: 0, w: 200, h: 200, z: 1 };
const b: Item = { ...a, id: 'b', x: 500, type: 'ellipse', shape: undefined };
const link: Link = { id: 'line', from: 'a', to: 'b', fromSide: 'right', toSide: 'left', style: 'straight' };
const route = (l: Link, start = a, end = b) => linkShape(l, id => id === 'a' ? start : end)!.pts;
function close(p: Point, x: number, y: number) {
  expect(p.x).toBeCloseTo(x, 3);
  expect(p.y).toBeCloseTo(y, 3);
}

describe('Shape connections', () => {
  it('pins either sloping side of the decision diamond, independent of the rectangular selection', () => {
    const upper = contourAt(a, { x: 152, y: 48 }, 1);
    const lower = contourAt(a, { x: 151, y: 150 }, 1);
    expect(upper).toEqual({ x: .75, y: .25 });
    expect(lower).toEqual({ x: .75, y: .75 });
    const resized = { ...a, w: 320, h: 160, rot: 45, x: 10 };
    for (const style of ['straight', 'elbow', 'arc', undefined] as const) {
      for (const via of [undefined, [{ x: 400, y: 120 }]]) {
        const pts = route({ ...link, style, via, fromContour: upper, toContour: { x: 0, y: .5 } }, resized);
        close(toLocal(resized, pts[0]), 250, 40);
        close(pts.at(-1)!, 500, 100);
      }
    }
  });

  it('faces the pointer during preview and snaps at a constant screen distance', () => {
    expect(contourAt(a, { x: 100, y: 100 }, 1)).toBe('auto');
    const l: Link = { ...link, fromContour: 'auto', toContour: 'auto' };
    close(route(l)[0], 200, 100);
    close(route(l, a, { ...b, x: 0, y: -500 })[0], 100, 0);
    expect(nearContour([a], null, { x: 204, y: 100 }, 2)).toBe(a);
    expect(nearContour([a], null, { x: 206, y: 100 }, 2)).toBeNull();
    expect(nearContour([a], null, { x: 193, y: 12 }, 1)).toBeNull();
    expect(nearContour([a, b], b, { x: 204, y: 100 }, 1)).toBe(b);
  });

  it('fixes both automatic ends on release, keeping their local positions across moves', () => {
    const source = { ...a, rot: 26 }, target = { ...b, y: 120 };
    for (const style of ['straight', 'elbow', 'arc', undefined] as const) {
      for (const via of [undefined, [{ x: 325, y: 87 }]]) {
        const preview: Link = { ...link, style, via, fromContour: 'auto', toContour: 'auto' };
        const pts = route(preview, source, target);
        const fixed = { ...preview, ...fixedContourPins(preview, id => id === 'a' ? source : target) };
        const moved = route(fixed, source, { ...target, x: 0, y: -500 });
        close(moved[0], pts[0].x, pts[0].y);
        close(moved.at(-1)!, pts.at(-1)!.x - target.x, pts.at(-1)!.y - target.y - 500);
        expect(fixedContourPins(fixed, id => id === 'a' ? source : target)).toBeUndefined();
      }
    }
  });

  it('keeps an old connection unchanged until its objects move apart, then shares both pins', () => {
    const board = new Board(), other = new Board();
    board.add(a); board.add(b);
    board.addLink({ ...link, fromContour:'auto', toContour:'auto' });
    pinBeforeMove(board, new Set(['a','b']));
    expect(board.getLink('line')!.fromContour).toBe('auto');
    board.transact(() => {
      pinBeforeMove(board, new Set(['a']));
      board.update('a', {y:15});
    });
    Y.applyUpdate(other.doc, Y.encodeStateAsUpdate(board.doc));
    const pts = linkShape(other.getLink('line')!, id => other.get(id))!.pts;
    close(pts[0], 200,115);
    close(pts.at(-1)!, 500,100);
    expect(other.getLink('line')!.toContour).toEqual(board.getLink('line')!.toContour);
  });

  it('keeps manual pins and side attachments intact, including the old unsided curve endpoint', () => {
    const get = (id: string) => id === 'a' ? a : b;
    expect(fixedContourPins(link, get)).toBeUndefined();
    const manual: Link = { ...link, fromContour: { box: 'top', at: .2 }, toContour: 'auto' };
    expect(Object.keys(fixedContourPins(manual, get)!)).toEqual(['toContour']);
    const old = { id:'old', from:'a', to:'b' };
    const fixed = { ...old, ...fixedContourPins(old, get) };
    close(route(fixed, a, { ...b, x:0, y:-350 })[0], 200, 100);
  });

  it('retains notches, rounded corners and the visible side chosen from a handle', () => {
    const star: Item = { ...a, shape: 'star' };
    const notch = polyPoints(star)[9];
    const port = contourPort(star, contourAt(star, notch, 1), b)!;
    close(port.point, notch.x, notch.y);
    const rect: Item = { ...a, type: 'rect', rad: 32, rot: 25 };
    const corner = 32 - 32 / Math.SQRT2;
    const q = fromLocal(rect, { x: corner, y: corner });
    close(contourPort(rect, contourAt(rect, q, 2), b)!.point, q.x, q.y);
    const triangle: Item = { ...a, shape: 'triangle' };
    close(contourPort(triangle, contourFromSide(triangle, 'right'), b)!.point, 150, 100);
  });

  it('pins to a rotated bounding box with Option, including the empty corners and converted diagrams', () => {
    const item = { ...a, rot: 35, contourLinks: true };
    const cursor = fromLocal(item, { x: 199, y: 42 });
    expect(nearContour([item], null, cursor, 1)).toBeNull();
    expect(nearContour([item], null, cursor, 1, true)).toBe(item);
    const pin = contourAt(item, cursor, 1, true);
    expect(pin).toEqual({ box: 'right', at: .21 });
    const resized = { ...item, w: 300, h: 150 };
    const pts = route({ ...link, fromContour: pin, toContour: { x: 0, y: .5 } }, resized);
    close(toLocal(resized, pts[0]), 300, 31.5);
    close(pts.at(-1)!, 500, 100);
  });

  it('projects every built-in silhouette and a custom path onto its own outline', () => {
    const shapes: PolyShape[] = ['cloud','cylinder','triangle','rhombus','pentagon','star','hexagon','longHexagon','parallelogram','trapezoid','arrow','cross'];
    const items: Item[] = shapes.map(shape => ({ ...a, shape }));
    items.push({ ...a, shape: undefined, vx: [0, 0, 1, .3, .6, 1, 0, 1] });
    for (const it of items) {
      const p = polyPoints(it)[0];
      const pin = contourAt(it, p, 10);
      expect(pin).not.toBe('auto');
      close(contourPort(it, pin, b)!.point, p.x, p.y);
    }
  });

  it('keeps old pins in place and shares new ones even when creation is disabled', () => {
    const first = new Board(), second = new Board();
    first.add(a); first.add(b);
    const l: Link = { ...link, fromAt: .25 };
    close(route(l)[0], 200, 50);
    first.addLink({ ...l, fromContour: { x: .75, y: .25 }, toContour: 'auto' });
    Y.applyUpdate(second.doc, Y.encodeStateAsUpdate(first.doc));
    setLab('contourLinks', false);
    try {
      expect(contourAt(a, { x: 150, y: 50 }, 1)).toBeUndefined();
      close(route(second.getLink('line')!)[0], 150, 50);
      expect(second.getLink('line')!.toContour).toBe('auto');
    } finally { setLab('contourLinks', true); }
  });
});
