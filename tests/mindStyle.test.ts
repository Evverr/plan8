import { afterEach, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import { branchColor, displayedMindFill } from '../src/model/mind';
import { mindLinkId } from '../src/model/mindLinks';
import { matchingMindLine } from '../src/labs/mindLineStyle';

afterEach(() => { vi.unstubAllGlobals(); });

const topic = { type: 'mind' as const, w: 110, h: 36, y: 0, z: 1 };
const root = { ...topic, id: 'root', x: 0 };
const child = { ...topic, id: 'new', x: 240, parent: root.id };
function fan() {
  const board = new Board();
  board.replaceAll([root, { ...child, id: 'a' }, { ...child, id: 'b', y: 80 },
    { ...child, id: 'left', x: -240 }, { ...child, id: 'other', parent: 'a', x: 480 }], []);
  return board;
}

it('only inherits deliberately recolored, matching lines from the same parent and side', () => {
  const board = fan();
  const next = () => matchingMindLine(board, root, child);
  expect(next()).toBeUndefined();
  const common = { color: branchColor(board.get('b')!, id => board.get(id)), lw: 3, dash: true };
  board.updateLink(mindLinkId('a'), common);
  expect(next()).toBeUndefined();
  board.updateLink(mindLinkId('b'), { lw: 3, dash: true });
  expect(next()).toBeUndefined(); // same computed colour, but it was never painted
  board.updateLink(mindLinkId('b'), { ...common, color: 'green' });
  expect(next()).toBeUndefined();
  board.updateLink(mindLinkId('b'), { ...common, lw: 2 });
  expect(next()).toBeUndefined();
  board.updateLink(mindLinkId('b'), common);
  expect(next()).toMatchObject({ ...common, from: 'root', to: 'new', mind: 'new' });
});

it('adds the shared appearance with a sibling in one undo step, without copying waypoints', async () => {
  vi.stubGlobal('location', { search: '' });
  const { Editor } = await import('../src/editor/editor');
  const board = fan(), e = new Editor(board, { storageKey: 'mind-inherit' });
  const look = { color: 'red', lo: .55, lw: 3, dash: true, heads: 'both' as const, endTip: 'ring' as const, tipScale: 130 };
  for (const id of ['a', 'b']) {
    board.setLinkStyle(mindLinkId(id), 'elbow');
    board.updateLink(mindLinkId(id), { ...look, via: [{ x: 150, y: 70 }] });
  }
  e.addMindNode('a', 'below', true);
  const id = e.mindSpread!.node;
  const line = board.getLink(mindLinkId(id));
  expect(line).toMatchObject({ ...look, style: 'elbow', from: 'root', to: id, mind: id });
  expect(line?.via).toBeUndefined();
  board.undo();
  expect(board.get(id)).toBeUndefined();
  expect(board.getLink(mindLinkId(id))).toBeUndefined();
  expect(board.linkList()).toHaveLength(2);
});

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
