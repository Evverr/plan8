import { describe, expect, it, vi } from 'vitest';
import { endGesture, moveGesture, type Gesture } from '../src/editor/gestures';
import type { Editor } from '../src/editor/editor';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

const item = (id: string, x: number): Item => ({
  id,
  type: 'rect',
  x,
  y: 0,
  w: 100,
  h: 100,
  z: 0,
});

const editorFor = (board: Board): Editor => ({
  board,
  cam: { x: 0, y: 0, z: 1 },
  setSelection: () => undefined,
  requestRender: () => undefined,
} as unknown as Editor);

describe('returning a line to its source', () => {
  it.each([
    { start: undefined, target: 'source', to: { x: 50, y: 50 } },
    { start: true, target: 'target', to: { x: 350, y: 50 } },
  ])('deletes the line when its $target end is returned to the opposite object', ({ start, target, to }) => {
    const board = new Board();
    board.add(item('source', 0));
    board.add(item('target', 300));
    board.addLink({ id: 'line', from: 'source', to: 'target' });
    const gesture: Gesture = {
      type: 'relink',
      id: 'line',
      from: to,
      to,
      target,
      going: true,
      away: true,
      ...(start && { start }),
    };

    endGesture(editorFor(board), gesture, {} as PointerEvent);

    expect(board.getLink('line')).toBeUndefined();
  });
});

describe('aiming between a background and its contents', () => {
  it.each([.25, 1, 4])('compares the nearest rotated picture edge at zoom %s', z => {
    const board = new Board();
    board.add(item('src', -200));
    board.add({ ...item('behind', 10), type: 'image', z: 1 });
    board.add({ ...item('bg', 0), w: 500, h: 400, z: 2, lock: true });
    // After a quarter turn the picture spans x = 120..220, y = 100..300.
    board.add({ ...item('photo', 70), type: 'image', y: 150, w: 200, rot: 90, z: 3 });
    const editor = Object.assign(editorFor(board), { shown: () => board.list(), setLinking: () => {} });
    editor.cam.z = z;
    const aim = (x: number, y: number, from = 'src') => {
      const pt = { x, y };
      const g: Gesture = { type: 'link', from, fromSide: null, to: pt, target: null };
      moveGesture(editor, g, {} as PointerEvent, pt, pt);
      return g.target;
    };
    expect(aim(30, 50)).toBe('bg');
    expect(aim(59, 200)).toBe('bg');
    expect(aim(60, 200)).toBe('bg');
    expect(aim(61, 200)).toBe('photo');
    expect(aim(170, 351)).toBe('bg');
    expect(aim(170, 349)).toBe('photo');
    expect(aim(110, 200, 'photo')).toBeNull();
    expect(aim(40, 200, 'photo')).toBe('bg');
  });
});

describe('selected connector handles over a locked rectangle', () => {
  it.each(['mouse', 'touch'])('takes the %s press before the lock', async pointerType => {
    vi.stubGlobal('location', { search: '' });
    try {
      const { Editor } = await import('../src/editor/editor');
      const { press } = await import('../src/editor/press');
      const board = new Board();
      board.add({ ...item('bg', 0), w: 500, h: 400, color: 'green', lock: true });
      board.add({ ...item('s', 100), y: 100, z: 1, type: 'sticky' });
      const ed = new Editor(board);
      ed.cam = { x: 0, y: 0, z: 1 };
      ed.selection.add('s');
      ed.requestRender = vi.fn();
      ed.canvas = {
        getBoundingClientRect: () => ({ left: 0, top: 0 }),
        getContext: () => null, hasPointerCapture: () => true,
      } as unknown as HTMLCanvasElement;
      press(ed, { button: 0, pointerId: 1, pointerType, clientX: 208, clientY: 150 } as PointerEvent);
      expect(ed.gesture).toMatchObject({ type: 'tab', side: 'right', id: 's' });
      expect(ed.revealedLock).toBeUndefined();
      expect(board.get('bg')?.lock).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
