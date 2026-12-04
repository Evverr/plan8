import { describe, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

const frame: Item = {
  id: 'frame', type: 'frame', x: 0, y: 0, w: 300, h: 200, z: 0, text: 'Фрейм', members: ['content'],
};
const content: Item = {
  id: 'content', type: 'rect', x: 80, y: 50, w: 100, h: 80, z: 1,
};

const setup = async () => {
  vi.stubGlobal('location', { search: '' });
  const [{ Editor }, { moveGesture }] = await Promise.all([
    import('../src/editor/editor'),
    import('../src/editor/gestures'),
  ]);
  const board = new Board();
  board.add({ ...frame });
  board.add({ ...content });
  return { board, editor: new Editor(board, { storageKey: `frame-resize-${Math.random()}` }), moveGesture };
};

const pointer = (altKey = false): PointerEvent => ({ altKey, shiftKey: false, metaKey: false, ctrlKey: false } as PointerEvent);

describe('frame resize around its contents', () => {
  it('stops the right and bottom edges ten pixels past the contents', async () => {
    const { board, editor, moveGesture } = await setup();
    const gesture = { type: 'resize', id: frame.id, start: { x: 300, y: 200 }, orig: { ...frame } } as const;

    moveGesture(editor, gesture, pointer(), gesture.start, { x: 100, y: 80 });

    expect(board.get(frame.id)).toMatchObject({ x: 0, y: 0, w: 190, h: 140 });
  });

  it('stops the left and top edges ten pixels before the contents', async () => {
    const { board, editor, moveGesture } = await setup();
    const gesture = { type: 'resize', id: frame.id, start: { x: 0, y: 0 }, orig: { ...frame }, only: 'tl' as const } as const;

    moveGesture(editor, gesture, pointer(), gesture.start, { x: 200, y: 150 });

    expect(board.get(frame.id)).toMatchObject({ x: 70, y: 40, w: 230, h: 160 });
  });

  it('keeps the ten-pixel content gap when resizing from the centre', async () => {
    const { board, editor, moveGesture } = await setup();
    const gesture = { type: 'resize', id: frame.id, start: { x: 300, y: 200 }, orig: { ...frame } } as const;

    moveGesture(editor, gesture, pointer(true), gesture.start, { x: 200, y: 140 });

    expect(board.get(frame.id)).toMatchObject({ x: 70, y: 40, w: 160, h: 120 });
  });
});
