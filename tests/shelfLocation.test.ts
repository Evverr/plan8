import { describe, expect, it } from 'vitest';
import { restoreColumnLocation, type ColumnLocation } from '../src/labs/shelfLocation';
import { newEntry } from '../src/shelf/boards';

describe('column view on return', () => {
  const folder = { title: '', color: '', created: 1, opened: 1 };
  const folders = [{ ...folder, id: 'a' }, { ...folder, id: 'b', parent: 'a' }, { ...folder, id: 'c' }];
  const board = newEntry('file', { folder: 'b' });
  const saved: ColumnLocation = {
    folder: null, tree: true, branch: ['a', 'b'], preview: { kind: 'board', id: board.id },
  };

  it('restores a selected file in the tree, including on return from the board', () => {
    for (const here of [null, 'b']) {
      expect(restoreColumnLocation(saved, true, here, folders, [board])).toEqual({ here, preview: saved.preview });
    }
  });

  it('respects a direct link to another folder and ignores old view modes', () => {
    expect(restoreColumnLocation(saved, true, 'c', folders, [board])).toEqual({ here: 'c', preview: null });
    expect(restoreColumnLocation(saved, false, null, folders, [board])).toEqual({ here: null, preview: null });
  });

  it('does not open the side column if the user had only collapsed the folder', () => {
    const preview = { kind: 'folder' as const, id: 'b' };
    expect(restoreColumnLocation({ ...saved, preview }, true, null, folders, [])).toEqual({ here: null, preview });
  });

  it('uses the closest remaining ancestor when a folder and its boards were trashed', () => {
    const remaining = folders.map(f => f.id === 'b' ? { ...f, trashedAt: 1 } : f);
    expect(restoreColumnLocation(saved, true, null, remaining, [{ ...board, trashedAt: 1 }])).toEqual({
      here: null, preview: { kind: 'folder', id: 'a', showContents: true },
    });
    expect(restoreColumnLocation({ ...saved, tree: false, folder: 'b' }, false, null, remaining, []))
      .toEqual({ here: 'a', preview: null });
  });
});
