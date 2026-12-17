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
  return { board, editor: new Editor(board), moveGesture };
};

const pointer = (altKey = false): PointerEvent => ({ altKey, shiftKey: false, metaKey: false, ctrlKey: false } as PointerEvent);

describe('frame resize around its contents', () => {
  it('wraps a frame with its title off and a neighbouring object at the frame edge', async () => {
    const { board, editor } = await setup();
    const { instanceBounds } = await import('../src/canvas/geometry');
    board.update(frame.id, { hideFrameTitle: true });
    board.add({ ...content, id: 'side', x: 320 });
    editor.setSelection([frame.id, 'side']);
    expect(editor.makeComponent()).toBe(true);
    const component = board.list().find(it => it.comp)!;
    expect(instanceBounds(component, board.list())).toEqual({ x: 0, y: 0, w: 420, h: 200 });
  });

  it('reserves space above a nested frame only while its title is enabled', async () => {
    const { board } = await setup();
    const { clampFrameResize } = await import('../src/editor/frames');
    const child = { ...board.get(content.id)!, type: 'frame' as const, text: 'Child' };
    const height = (hideFrameTitle: boolean) =>
      clampFrameResize(frame, [{ ...child, hideFrameTitle }], { w: 300, h: 100 }, 0, -1, false).h;
    expect(height(true)).toBe(160);
    expect(height(false)).toBe(190);
  });

  it('fits the paper around distant objects, and grows ratios uniformly when necessary', async () => {
    const { board } = await setup();
    const { frameFormatOptions } = await import('../src/editor/frames');
    board.update(content.id,{x:600,y:500,w:440,h:180});
    const fit = frameFormatOptions(board,{...frame,w:1200,h:900});
    expect(fit({w:397,h:559},true)).toBeNull();
    expect(fit({w:794,h:1123},true)).toMatchObject({x:256,y:0,w:794,h:1123});
    const wide = fit({w:300,h:200},false)!;
    expect(wide.x).toBeCloseTo(590, 8);
    expect(wide.w).toBeCloseTo(460, 8);
    expect(wide.w! / wide.h!).toBeCloseTo(1.5, 8);
    const folded = frameFormatOptions(board,{...frame,w:190,h:72,fold:{w:1200,h:900}});
    expect(folded({w:794,h:1123},true)).toEqual({x:256,y:0,fold:{w:794,h:1123}});
  });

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
