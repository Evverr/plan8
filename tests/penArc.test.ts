import { expect, it, vi } from 'vitest';
import { drawScene, handleOpacity, type Scene } from '../src/canvas/renderer';
import { arcBetween, arcMiddle, bendAt, fromLocal, hitItem, inkPoints, nearInk, type PathNode } from '../src/canvas/geometry';
import { pickedUnder } from '../src/editor/hover';
import { Board } from '../src/model/board';
import type { Editor } from '../src/editor/editor';
import { onKeyDown } from '../src/editor/keys';
import { nibPress, nibRelease, nibPoints } from '../src/labs/nib';
import { moveNode, penGripAt, pressPenGrip, shapeGripKey, withLineStyle, withPenWidth, nodesOf, shapedBy } from '../src/labs/paths';
import type { Item } from '../src/model/types';

const p = { x: 0, y: 0 }, q = { x: 100, y: 0 };
const node = (p: typeof q): PathNode => ({ p, i: p, o: p });
const line = (nodes: PathNode[]) => ({ type: 'ink', sharp: true, ...shapedBy({ type: 'ink', w: 1, sw: 4 }, nodes) } as Item);

it('fades arrow grips in and out in 50 ms while line grips take 150 ms', () => {
  const ctx = new Proxy({}, { get: () => () => {} }) as CanvasRenderingContext2D;
  const scene = { live: true, noBackground: true, cam: { x: 0, y: 0, z: 1 }, theme: {}, dpr: 1,
    width: 900, height: 600, items: [], links: [], selection: new Set<string>(), guides: [], peers: [] } as unknown as Scene;
  let now = 1000;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  try {
    for (const [shapeLine, ms] of [['arrow', 50], [true, 150]] as const) {
      const key = shapeGripKey({ ...line([node(p), node(q)]), id: 'test', shapeLine }, { part: 'p', index: 0, p });
      drawScene(ctx, { ...scene, hotShapeGrip: key });
      expect(handleOpacity(key)).toBe(.55);
      expect(handleOpacity(key, now + ms / 2)).toBeCloseTo(.7375);
      now += ms;
      expect(handleOpacity(key)).toBe(.8);
      drawScene(ctx, scene);
      expect(handleOpacity(key, now + ms / 2)).toBeCloseTo(.6125);
      now += ms;
      expect(handleOpacity(key)).toBe(.55);
    }
  } finally { clock.mockRestore(); }
});

it('stores only the two arrow ends and rotates the entire silhouette as their distance changes', () => {
  const board = new Board();
  const arrow = { id: 'arrow', type: 'ink', z: 1, w: 1, sw: 0, shapeLine: 'arrow' } as const;
  board.add({ x: 0, y: 0, h: 1, ...arrow, ...shapedBy(arrow, [node(p), node(q)]) });
  const ed = { tool: 'select', board, cam: { z: 1 }, reach: (px: number) => px, requestRender() {} } as Editor;
  const first = board.get(arrow.id)!;
  const outline = inkPoints(first);
  expect(penGripAt(ed, first, { x: 50, y: 0 })).toBeUndefined();
  expect(nearInk(first, { x: 80, y: 7 }, 0)).toBe(true);
  expect(nearInk(first, { x: 20, y: 7 }, 0)).toBe(false);
  pressPenGrip(ed, first, penGripAt(ed, first, q)!, q);
  if (ed.gesture?.type !== 'pathNode') throw new Error('Missing arrow endpoint drag');
  moveNode(ed, ed.gesture, { x: 0, y: -200 });
  board.endGesture();
  const moved = board.get(arrow.id)!;
  expect(nodesOf(moved).map(n => n.p)).toEqual([p, { x: 0, y: -200 }]);
  const after = inkPoints(moved);
  expect(after).toHaveLength(outline.length);
  outline.forEach(({ x, y }, i) => {
    expect(after[i].x).toBeCloseTo(2 * y, 3);
    expect(after[i].y).toBeCloseTo(-2 * x, 3);
  });
  board.undo();
  expect(inkPoints(board.get(arrow.id)!)).toEqual(outline);
});

it('stretches only the shaft with Command, combines with Shift and retains the new proportions', () => {
  const board = new Board();
  const arrow = { id: 'taper', type: 'ink', z: 1, w: 1, sw: 0, shapeLine: 'arrow' } as const;
  board.add({ x: 0, y: 0, h: 1, ...arrow, ...shapedBy(arrow, [node(p), node(q)]) });
  const ed = { tool: 'select', board, cam: { z: 1 }, reach: (px: number) => px, requestRender() {} } as Editor;
  const current = () => board.get(arrow.id)!;
  const grab = (at: typeof p) => {
    pressPenGrip(ed, current(), penGripAt(ed, current(), at)!, at);
    if (ed.gesture?.type !== 'pathNode') throw new Error('Missing grip');
    return ed.gesture;
  };
  const first = current(), original = inkPoints(first), g = grab(q);
  moveNode(ed, g, { x: 210, y: 145 }, { metaKey: true, shiftKey: true });
  const diagonal = nodesOf(current())[1].p;
  expect(diagonal.x).toBeCloseTo(diagonal.y, 3);
  moveNode(ed, g, { x: 200, y: 0 }, { metaKey: true });
  expect(current().h).toBeCloseTo(first.h, 3);
  expect(nearInk(current(), { x: 160, y: 14 }, 0)).toBe(false);
  const extended = inkPoints(current());
  original.forEach(({ x, y }, i) => {
    expect(extended[i].x).toBeCloseTo(x < 50 ? x : x + 100, 3);
    expect(extended[i].y).toBeCloseTo(y, 3);
  });
  moveNode(ed, g, { x: 200, y: 0 });
  expect(current().h).toBeCloseTo(2 * first.h, 3);
  moveNode(ed, g, { x: 200, y: 0 }, { metaKey: true });
  expect(current().h).toBeCloseTo(2 * first.h, 3);
  moveNode(ed, g, { x: 300, y: 0 }, { metaKey: true });
  expect(current().h).toBeCloseTo(2 * first.h, 3);
  // Release and press again at the original length, then stretch the shaft for undo/redo.
  moveNode(ed, g, q);
  moveNode(ed, g, { x: 200, y: 0 }, { metaKey: true });
  board.endGesture();
  board.undo();
  expect(inkPoints(current())).toEqual(original);
  board.redo();
  expect(inkPoints(current())).toEqual(extended);
  const tail = grab(p);
  moveNode(ed, tail, { x: 168, y: 300 }, { ctrlKey: true, shiftKey: true });
  expect(current().w).toBeCloseTo(first.h, 3);
  expect(nodesOf(current())[0].p.x).toBeCloseTo(200, 3);
  moveNode(ed, tail, { x: 200, y: 0 }, { ctrlKey: true });
  expect(current().w).toBeGreaterThan(25);
  expect(current().h).toBeCloseTo(first.h, 3);
  board.endGesture();
});

it('keeps empty corners free after picking a straight shape line or a tapered arrow', () => {
  for (const shapeLine of [true, 'arrow'] as const) {
    const shape = { id: 'shape', type: 'ink', z: 1, shapeLine, w: 1, sw: shapeLine === 'arrow' ? 0 : 4 } as const;
    const ends = [node({ x: 0, y: 300 }), node({ x: 300, y: 0 })];
    for (const rot of [0, 15, 41]) {
      const it: Item = { x: 0, y: 0, h: 1, ...shape, ...shapedBy(shape, ends), rot };
      for (const z of [.5, 1, 2]) {
        const ed = { tool: 'select', cam: { z }, selectedItems: () => [it], shown: () => [it],
          viewItem: (id: string) => id === it.id ? it : undefined, reach: (px: number) => px / z } as Editor;
        const pick = (x: number, y: number) => pickedUnder(ed, fromLocal(it, { x, y }));
        expect(pick(50, 90)).toBeNull();
        expect(pick(260, 240)).toBeNull();
        expect(pick(100, 200)).toBe(it);
        expect(pick(100 + 6 / z, 200 + 6 / z)).toBe(it);
        if (shapeLine === 'arrow') expect(pick(265, 95)).toBe(it);
      }
    }
  }
});

it('picks a shape line ten screen pixels beyond its stroke, only along its path', () => {
  const pen = line([node(p), node(q)]);
  const straight = { ...pen, shapeLine: true };
  for (const zoom of [.5, 1, 2]) {
    for (const sign of [-1, 1]) {
      const y = sign * (2 + 9 / zoom);
      expect(hitItem([straight], { x: 50, y }, zoom)).toBe(straight);
      expect(hitItem([straight], { x: 50, y: sign * (2 + 11 / zoom) }, zoom)).toBeNull();
      expect(hitItem([pen], { x: 50, y }, zoom)).toBeNull();
    }
  }
  const arc = { ...straight, ...withLineStyle(straight, 'arc') };
  expect(hitItem([arc], { x: 50, y: -29 }, 1)).toBe(arc);
  expect(hitItem([arc], { x: 50, y: 0 }, 1)).toBeNull();
});

it('keeps the endpoints and a matching hit area for each automatic route, with a bend grip only on straight lines', () => {
  const end = { x: 200, y: 100 }, mid = { x: 100, y: 50 };
  const ed = { tool: 'select', reach: (px: number) => px } as Editor;
  let it: Item = { ...line([node(p), node(end)]), shapeLine: true, id: 'line' };
  expect(penGripAt(ed, it, mid)?.part).toBe('bend');
  for (const style of ['curve', 'elbow', 'arc'] as const) {
    it = { ...it, ...withLineStyle(it, style) };
    const path = inkPoints(it);
    expect(nodesOf(it).map(n => n.p)).toEqual([p, end]);
    expect(penGripAt(ed, it, mid)).toBeUndefined();
    expect(penGripAt(ed, it, p)?.index).toBe(0);
    expect(penGripAt(ed, it, end)?.index).toBe(1);
    expect(path.some(v => Math.abs(v.x / 2 - v.y) > 5)).toBe(true);
    expect(path.every(v => v.x >= it.x && v.x <= it.x + it.w && v.y >= it.y && v.y <= it.y + it.h)).toBe(true);
    expect(nearInk(it, path[Math.floor(path.length / 3)], 1)).toBe(true);
    if (style === 'arc') {
      expect(nearInk(it, mid, 1)).toBe(false);
      expect(nearInk(it, arcMiddle(p, end, -.4), 1)).toBe(true);
    }
    if (style === 'elbow') expect(nearInk(it, {x: 50, y: 0}, 1)).toBe(true);
  }
  it = { ...it, ...withLineStyle(it, undefined) };
  expect(inkPoints(it)).toEqual([p, end]);
  expect(penGripAt(ed, it, mid)?.part).toBe('bend');
});

it('bends on either side, passes a semicircle and snaps back to straight', () => {
  for (const y of [-500, -50, 25, 50, 500]) {
    const bend = bendAt(p, q, { x: 72, y }, 3);
    expect(arcMiddle(p, q, bend)).toEqual({ x: 50, y });
    const arc = arcBetween(p, q, bend)!;
    expect(Math.abs(arc.sweep) > Math.PI).toBe(Math.abs(y) > 50);
    expect(Math.hypot(50 - arc.x, y - arc.y)).toBeCloseTo(arc.radius);
  }
  expect(bendAt(p, q, { x: 50, y: 1 }, 3)).toBe(0);
  expect(arcBetween(p, p, 1)).toBeNull();
});

it('keeps independent bends, bounds and hit testing through save and resize', () => {
  const it = line([{ ...node(p), bend: 2 }, node(q), node({ x: 150, y: 0 })]);
  expect(it.x).toBeCloseTo(-14.5);
  expect(nearInk(it, { x: 50, y: 100 }, 1)).toBe(true);
  expect(nearInk(it, { x: 50, y: 0 }, 1)).toBe(false);
  const resized = { ...it, w: it.w * 2, h: it.h * 2 };
  const nodes = nodesOf(resized);
  expect(nodes[0].bend).toBe(2);
  expect(nodes[1].bend ?? 0).toBe(0);
  expect(inkPoints(resized).at(-1)?.x).toBeCloseTo(it.x + (150 - it.x) * 2);
});

it('drags the midpoint as one undo step and preserves the arc when changing thickness', () => {
  const board = new Board(), it = { ...line([node(p), node(q)]), id: 'stroke', z: 1 };
  board.add(it);
  const ed = { tool: 'select', requestRender() {}, board, cam: { z: 1 }, reach: (px: number) => px } as Editor;
  const mid = { x: 50, y: 0 };
  expect(penGripAt(ed, it, mid)).toBeUndefined();
  ed.tool = 'smart';
  const grip = penGripAt(ed, it, mid)!;
  expect(grip.part).toBe('bend');
  pressPenGrip(ed, it, grip, mid);
  if (ed.gesture?.type !== 'pathNode') throw new Error('Missing pen gesture');
  moveNode(ed, ed.gesture, { x: 50, y: 20 });
  moveNode(ed, ed.gesture, { x: 50, y: 100 });
  board.endGesture();
  const arc = board.get(it.id)!;
  expect(arc.bends).toEqual([2]);
  const thick = { ...arc, ...withPenWidth(arc, 12) };
  expect(thick.sw).toBe(12);
  expect(nodesOf(thick)).toEqual(nodesOf(arc));
  board.undo();
  expect(board.get(it.id)?.bends).toBeUndefined();
});

it('Esc discards a lone point and completes an open line with two points', () => {
  let count = 0;
  const ed = { selection: new Set(), cam: { z: 1 }, requestRender() {}, setTool() {},
    addLine(nodes: PathNode[]) { count = nodes.length; } } as unknown as Editor;
  const tap = (point: typeof p) => { nibPress(ed, point, point, false); nibRelease(ed); };
  const escape = () => onKeyDown(ed, { key: 'Escape', preventDefault() {} } as KeyboardEvent);
  tap(p); escape();
  expect(nibPoints()).toBeNull();
  expect(count).toBe(0);
  tap(p); tap(q); escape();
  expect(count).toBe(2);
  expect(nibPoints()).toBeNull();
});
