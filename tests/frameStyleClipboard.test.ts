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
  const add = (id: string, props: Partial<Item> = {}) =>
    board.add({ id, type: 'frame', x: 10, y: 20, w: 300, h: 200, z: 1, text: id, ...props });
  const actions = (...ids: string[]) => {
    editor.selection = new Set(ids);
    return styleActions(editor);
  };
  return { board, add, actions };
}

it('preserves original diagram fills when copied and clears them with an ordinary style', async () => {
  const { board, add, actions } = await fixture();
  add('diagram', { color:'#cdeeff', frameExactFill:true });
  add('copy');
  add('plain');
  actions('diagram')!.copy!();
  actions('copy')!.paste!();
  expect(board.get('copy')).toMatchObject({color:'#cdeeff', frameExactFill:true});
  actions('plain')!.copy!();
  actions('copy')!.paste!();
  expect(board.get('copy')!.frameExactFill).toBeUndefined();
});

const look = { color: 'red', frameContrast: true, fo: 0.7, sc: '#335577', so: 0.4, rad: 23 };

it('copies frame appearance without moving, renaming, unfolding or changing members', async () => {
  const { board, add, actions } = await fixture();
  add('source', look);
  add('child', { type: 'rect' });
  add('full', { x: 800, w: 410, members: ['child'] });
  add('folded', { fold: { w: 420, h: 300 } });
  add('locked', { lock: true });
  const before = board.list();
  actions('source')!.copy!();
  actions('full', 'folded', 'locked', 'child')!.paste!();
  for (const item of before) {
    expect(board.get(item.id)).toEqual(['full', 'folded'].includes(item.id) ? { ...item, ...look } : item);
  }
  board.undo();
  expect(board.list()).toEqual(before);
});

it('restores default corners, palette and legacy outline, including a transparent frame', async () => {
  const { board, add, actions } = await fixture();
  add('plain');
  add('styled', look);
  add('clear', { color: 'none', fo: 0, sc: 'none', so: 0, rad: 0 });
  actions('plain')!.copy!();
  actions('styled')!.paste!();
  const item = board.get('styled')!;
  expect(item).toMatchObject({ color: 'gray', fo: 1, sc: 'gray', so: 0.25 });
  expect(item.frameContrast).toBeUndefined();
  expect(item.rad).toBeUndefined();
  actions('clear')!.copy!();
  actions('styled')!.paste!();
  expect(board.get('styled')).toMatchObject({ color: 'none', fo: 0, sc: 'none', so: 0, rad: 0 });
});

it('keeps frame styles separate from other kinds by default', async () => {
  const { add, actions } = await fixture();
  add('frame', look);
  add('shape', { type: 'rect' });
  add('component', { comp: true });
  add('timeline', { tl: '2026-12' });
  add('kanban', { kb: [] });
  actions('frame')!.copy!();
  for (const id of ['shape', 'component', 'timeline', 'kanban']) expect(actions(id)?.paste).toBeUndefined();
  actions('shape')!.copy!();
  expect(actions('frame')?.paste).toBeUndefined();
});
