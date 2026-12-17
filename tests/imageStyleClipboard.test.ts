import { afterEach, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

afterEach(() => vi.unstubAllGlobals());

async function fixture() {
  const store = new Map<string, string>();
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
  const { Editor } = await import('../src/editor/editor');
  const { styleActions } = await import('../src/editor/styleClipboard');
  const board = new Board(), editor = new Editor(board);
  const add = (id: string, extra: Partial<Item> = {}) =>
    board.add({ id, type: 'image', x: 20, y: 40, w: 160, h: 90, z: 1, src: 'data:image/png;base64,' + id, ...extra });
  const actions = (...ids: string[]) => {
    editor.selection = new Set(ids);
    return styleActions(editor);
  };
  return { board, add, actions, store };
}

const look = { adaptToDark: true, sc: '#2378ab', so: .58, sw: 4, fo: .72, rad: 14,
  shadow: true, shadowBlur: 17, shadowX: -8, shadowY: 0, shadowColor: '#445566', shadowOpacity: .38 };

it('copies picture styling to multiple images without transferring the bitmap, crop or placement', async () => {
  const { board, add, actions, store } = await fixture();
  add('source', { ...look, imageCrop: { x: .2, y: 0, w: .7, h: 1 } });
  add('cropped', { x: 130, w: 74, h: 82, imageCrop: { x: 0, y: .2, w: 1, h: .4 } });
  add('plain');
  add('locked', { lock: true });
  const before = board.list();
  actions('source')!.copy!();
  expect(store.get('planx-style-clipboard')).not.toContain('data:image');
  actions('cropped', 'plain', 'locked')!.paste!();
  for (const item of before) {
    expect(board.get(item.id)).toEqual(item.lock || item.id === 'source' ? item : { ...item, ...look });
  }
  board.undo();
  expect(board.list()).toEqual(before);
});

it('pasting a plain picture clears the previous effects and restores default opacity and corners', async () => {
  const { board, add, actions } = await fixture();
  add('plain');
  add('styled', look);
  actions('plain')!.copy!();
  actions('styled')!.paste!();
  const item = board.get('styled')!;
  expect(item).toMatchObject({ fo: 1, rad: 0 });
  expect(item.adaptToDark).toBeUndefined();
  expect(item.shadow).toBeUndefined();
  expect(item.shadowBlur).toBeUndefined();
  expect(item.sc).toBeUndefined();
  expect(item.so).toBeUndefined();
  expect(item.sw).toBeUndefined();
});

it('keeps the default picture transfer separate from shapes and doodles', async () => {
  const { add, actions } = await fixture();
  add('photo', look);
  add('doodle', { doodle: 'cat' });
  add('shape', { type: 'rect' });
  actions('photo')!.copy!();
  expect(actions('shape')?.paste).toBeUndefined();
  expect(actions('doodle')?.paste).toBeUndefined();
  actions('shape')!.copy!();
  expect(actions('photo')?.paste).toBeUndefined();
});
