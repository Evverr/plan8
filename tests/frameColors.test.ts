import { describe, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';
import { fillOpacity } from '../src/model/mind';

const frame = (extra: Partial<Item> = {}): Item => ({
  id: 'frame',
  type: 'frame',
  x: 0,
  y: 0,
  w: 320,
  h: 180,
  z: 0,
  text: 'Фрейм',
  ...extra,
});

describe('frame colours', () => {
  it('creates a plain frame with an opaque light-grey fill and its paired outline', async () => {
    vi.stubGlobal('location', { search: '' });
    const { Editor } = await import('../src/editor/editor');
    const editor = new Editor(new Board(), { storageKey: 'frame-default-colour-test' });

    const created = editor.newItem('frame', 0, 0);

    expect(created).toMatchObject({ color: 'gray', sc: 'gray', so: 0.25 });
    expect(created.fo).toBeUndefined();
    expect(fillOpacity(created)).toBe(1);
  });

  it('does not give the plain-frame fill to a timeline', async () => {
    vi.stubGlobal('location', { search: '' });
    const { Editor } = await import('../src/editor/editor');
    const editor = new Editor(new Board(), { storageKey: 'frame-special-colour-test' });

    const timeline = editor.newItem('frame', 0, 0, { tl: '2026-12' });

    expect(timeline.color).toBeUndefined();
    expect(timeline.sc).toBeUndefined();
    expect(timeline.so).toBeUndefined();
  });

  it('pairs a palette fill with its strong 30% outline', async () => {
    vi.stubGlobal('location', { search: '' });
    const { Editor } = await import('../src/editor/editor');
    const board = new Board();
    board.add(frame());
    const editor = new Editor(board, { storageKey: 'frame-colours-test' });
    editor.setSelection(['frame'], false);

    editor.setColor('blue');

    expect(board.get('frame')).toMatchObject({ color: 'blue', sc: 'blue', so: 0.3 });
  });

  it('uses the same custom colour for a custom fill outline', async () => {
    vi.stubGlobal('location', { search: '' });
    const { Editor } = await import('../src/editor/editor');
    const board = new Board();
    board.add(frame());
    const editor = new Editor(board, { storageKey: 'frame-colours-custom-test' });
    editor.setSelection(['frame'], false);

    editor.setColor('#E0572E');

    expect(board.get('frame')).toMatchObject({ color: '#E0572E', sc: '#E0572E', so: 0.3 });
  });

  it('keeps the palette grey when it is chosen directly for the outline', async () => {
    vi.stubGlobal('location', { search: '' });
    const { Editor } = await import('../src/editor/editor');
    const board = new Board();
    board.add(frame({ color: 'blue', sc: 'blue', so: 0.5 }));
    const editor = new Editor(board, { storageKey: 'frame-grey-outline-test' });
    editor.setSelection(['frame'], false);

    editor.setStroke('gray');

    expect(board.get('frame')?.sc).toBe('gray');
  });
});
