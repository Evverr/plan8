import { describe, expect, it } from 'vitest';
import { endGesture, type Gesture } from '../src/editor/gestures';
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
