import { afterEach, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import { branchColor, displayedMindFill } from '../src/model/mind';
import { mindLinkId } from '../src/model/mindLinks';

afterEach(() => { vi.unstubAllGlobals(); });

it('retains existing branch colour and opacity when switching its line type', () => {
  const board = new Board();
  const card = { type: 'mind' as const, y: 0, w: 100, h: 40, z: 1 };
  board.add({ ...card, id: 'root', x: 0 });
  board.add({ ...card, id: 'branch', x: 200, parent: 'root', mindLineHex: '#123456', mindLineOpacity: .42 });
  const id = mindLinkId('branch');
  expect(board.getLink(id)).toMatchObject({ color: '#123456', lo: .42, mindVirtual: true });
  board.setLinkStyle(id, 'straight');
  expect(board.linkList()[0]).toMatchObject({ style: 'straight', color: '#123456', lo: .42 });
});

it.each([false, true])('pastes mind colours and opacity in one undo step (automatic %s)', async automatic => {
  const store = new Map<string, string>();
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
  const { Editor } = await import('../src/editor/editor');
  const { styleActions } = await import('../src/editor/styleClipboard');
  const board = new Board(), editor = new Editor(board, { storageKey: 'mind-style' });
  const get = (id: string) => board.get(id)!;
  const node = { type: 'mind' as const, x: 0, y: 0, w: 100, h: 40, z: 1 };
  board.add({ ...node, id: 'root', hideMindColors: !automatic, hideMindOutline: false,
    color: 'green', plainMindFill: 'green', fo: .42, sc: 'red', so: .53, tc: '#123456', to: .64 });
  for (const id of ['a', 'b']) board.add({ ...node, id, parent: 'root', text: id, fs: 22, sc: 'blue' });
  const branch = branchColor(get('a'), get);
  editor.selection = new Set(['root']);
  styleActions(editor)!.copy!();
  editor.selection = new Set(['a', 'b']);
  styleActions(editor)!.paste!();
  for (const id of editor.selection) {
    expect(get(id)).toMatchObject({ text: id, fs: 22, fo: .42, sc: 'red', so: .53, tc: '#123456', to: .64 });
    expect(displayedMindFill(get(id), get)).toBe('green');
    expect(branchColor(get(id), get)).toBe(branch);
  }
  board.undo();
  for (const id of editor.selection) expect(get(id).sc).toBe('blue');
});
