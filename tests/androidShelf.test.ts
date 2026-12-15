import { afterEach, expect, it, vi } from 'vitest';
import { FOLDER_PALETTE, MAX_ROOT_FOLDERS, readFolders, readShelf, updateEntry } from '../src/shelf/boards';
import { addTemplates } from '../src/shelf/templates';
import { DEFAULT_PENS, PENS_KEY, readPens } from '../src/editor/tools';

vi.mock('../src/offline', () => ({ offlineApp: true }));
afterEach(() => vi.unstubAllGlobals());

function mockStorage() {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  vi.stubGlobal('window', new EventTarget());
  return values;
}

it('allows a fourth root folder on Android but no fifth', () => {
  expect(MAX_ROOT_FOLDERS).toBe(4);
});

it('starts Android pens unsmoothed and preserves saved smoothing and marker defaults', () => {
  const values = mockStorage();
  expect(readPens().pen.presets.map(p => p.smoothing)).toEqual([0, 0, 0]);
  expect(readPens().marker).toEqual(DEFAULT_PENS.marker);
  values.set(PENS_KEY, JSON.stringify({
    ...DEFAULT_PENS,
    pen: { active: 1, presets: [{ color: 'red', size: 3 }, { color: 'blue', size: 5, smoothing: 35 }] },
  }));
  expect(readPens().pen).toEqual({
    active: 1, presets: [{ color: 'red', size: 3, smoothing: 0 }, { color: 'blue', size: 5, smoothing: 35 }],
  });
});

it('defaults to stylus drawing on Android and remembers a manual opt-out', async () => {
  mockStorage();
  vi.resetModules();
  const labs = await import('../src/labs/labs');
  expect(labs.defaultLabOn('stylusOnly')).toBe(true);
  expect(labs.labOn('stylusOnly')).toBe(true);
  labs.setLab('stylusOnly', false);
  vi.resetModules();
  expect((await import('../src/labs/labs')).labOn('stylusOnly')).toBe(false);
});

it('starts Android with three folders and three blank demos, preserving later edits', () => {
  const values = mockStorage();
  addTemplates(100);
  const folders = readFolders(), boards = readShelf()!;
  expect(folders.map(f => f.color)).toEqual([FOLDER_PALETTE.blue.color, FOLDER_PALETTE.yellow.color, FOLDER_PALETTE.gray.color]);
  expect(boards).toHaveLength(3);
  for (const b of boards) {
    expect(b.folder).toBe(folders[1].id);
    expect(b.items).toBe(0);
    expect(JSON.parse(localStorage.getItem('planx-copy:' + b.id)!)).toEqual({ title: b.title, items: [], links: [] });
  }
  updateEntry(boards[0].id, { items: 7, title: 'Моя доска' });
  values.delete('planx-copy:' + boards[0].id);
  addTemplates(200);
  expect(readFolders()).toEqual(folders);
  expect(readShelf()).toHaveLength(3);
  expect(readShelf()![0]).toMatchObject({ items: 7, title: 'Моя доска' });
  expect(values.has('planx-copy:' + boards[0].id)).toBe(false);
});
