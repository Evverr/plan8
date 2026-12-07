import { expect, it } from 'vitest';
import { arcBetween, arcMiddle, bendAt, inkPoints, nearInk, type PathNode } from '../src/canvas/geometry';
import { Board } from '../src/model/board';
import type { Editor } from '../src/editor/editor';
import { onKeyDown } from '../src/editor/keys';
import { nibPress, nibRelease, nibPoints } from '../src/labs/nib';
import { moveNode, penGripAt, pressPenGrip, withPenWidth, nodesOf, shapedBy } from '../src/labs/paths';
import type { Item } from '../src/model/types';

const p = { x: 0, y: 0 }, q = { x: 100, y: 0 };
const node = (p: typeof q): PathNode => ({ p, i: p, o: p });
const line = (nodes: PathNode[]) => ({ type: 'ink', sharp: true, ...shapedBy({ type: 'ink', w: 1, sw: 4 }, nodes) } as Item);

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
  moveNode(ed, ed.gesture, { x: 50, y: 20 }, false);
  moveNode(ed, ed.gesture, { x: 50, y: 100 }, false);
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
