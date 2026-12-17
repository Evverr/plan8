import { expect, it } from 'vitest';
import { mergeShelf, type ShelfData } from '../src/labs/shelfMerge';
import { normalizePanelSnapshot } from '../src/ui/panels/presetModel';

function home(id: string): ShelfData {
  return {
    folders: [{ id, title: 'Проекты', defaultTitle: 'Проекты', created: 1, opened: 2, color: id }],
    boards: [{ id: id + '1', folder: id, title: 'Одинаковое имя', created: 1, opened: 2, edited: 1, items: 2 }],
    view: { locale: 'ru', sort: 'opened', favorites: false, background: 'none', panels: normalizePanelSnapshot({}) },
  };
}
const none = new Set<string>();

it('syncs a manual folder order without undoing changes on other shelves', () => {
  const base = home('a');
  const [a, b, c, x, y] = ['a', 'b', 'c', 'x', 'y'].map(id => ({
    ...base.folders[0], id, title: id, defaultTitle: undefined, parent: ['x', 'y'].includes(id) ? 'a' : null,
  }));
  base.folders = [a, x, b, y, c];
  const local = { ...base, folders: [c, x, a, y, b] };
  const remote = mergeShelf(null, { ...base, folders: [a, y, { ...b, title: 'Новое имя' }, x, c, { ...a, id: 'd' }] }, null, true, none);
  const result = mergeShelf(remote, local, base, false, none);
  expect(result.folders.map(f => f.id)).toEqual(['c', 'y', 'a', 'x', 'b', 'd']);
  expect(result.folders.find(f => f.id === 'b')?.title).toBe('Новое имя');
  const stale = { ...base, view: { ...base.view, sort: 'title' as const } };
  expect(mergeShelf(result, stale, base, true, none).folders).toEqual(result.folders);
});

it('keeps a nested reorder when another browser removes a folder', () => {
  const base = home('a');
  const [x, y, z] = ['x', 'y', 'z'].map(id => ({ ...base.folders[0], id, parent: 'a' }));
  const [root] = base.folders;
  base.folders.push(x, y, z);
  const remote = mergeShelf(null, { ...base, folders: [root, x, z] }, null, true, none);
  const result = mergeShelf(remote, { ...base, folders: [root, z, x, y] }, base, true, none);
  expect(result.folders.map(f => f.id)).toEqual(['a', 'z', 'x']);
});

it('unites first visits in either order and uses Chrome settings and built-in folder color', () => {
  const chrome = home('c'), safari = home('s');
  chrome.view.locale = 'en';
  const first = mergeShelf(null, safari, null, false, none);
  const result = mergeShelf(first, chrome, null, true, none);
  expect(result.boards.map(b => b.id)).toEqual(['s1', 'c1']);
  expect(result.folders.map(f => f.color)).toEqual(['c']);
  expect(result.boards.every(b => b.folder === result.folders[0].id)).toBe(true);
  expect(result.view.locale).toBe('en');
  const reverse = mergeShelf(mergeShelf(null, chrome, null, true, none), safari, null, false, none);
  expect(reverse.boards).toHaveLength(2);
  expect(reverse.view.locale).toBe('en');
  expect(reverse.folders).toEqual(chrome.folders);
});

it('keeps user namesakes and only skips duplicate pending examples', () => {
  const a = home('a'), b = home('b');
  a.boards[0].defaultTitle = b.boards[0].defaultTitle = 'Пример';
  delete b.folders[0].defaultTitle;
  const remote = mergeShelf(null, a, null, true, none);
  expect(mergeShelf(remote, b, null, false, new Set(['b1'])).boards).toHaveLength(1);
  expect(mergeShelf(remote, b, null, false, none).boards).toHaveLength(2);
  expect(mergeShelf(remote, b, null, false, none).folders).toHaveLength(2);
});

it('rebases edits on the same card and settings, including restore from trash', () => {
  const base = home('a');
  base.boards[0].trashedAt = 1;
  const remote = mergeShelf(null, home('a'), null, true, none);
  remote.boards[0].pinned = true;
  remote.view.panels.glass = false;
  const local = home('a');
  local.boards[0].opened = 4;
  local.view.panels.size = 'l';
  const result = mergeShelf(remote, local, base, false, none);
  expect(result.boards[0]).toMatchObject({ pinned: true, opened: 4 });
  expect(result.boards[0].trashedAt).toBeUndefined();
  expect(result.view.panels).toMatchObject({ size: 'l', glass: false });
});

it('does not resurrect purged boards from a stale browser', () => {
  const base = home('a');
  const initial = mergeShelf(null, base, null, true, none);
  const deleted = mergeShelf(initial, { ...base, boards: [] }, base, true, none);
  expect(mergeShelf(deleted, base, base, false, none).boards).toEqual([]);
  expect(mergeShelf(deleted, base, null, false, none).boards).toEqual([]);
});
