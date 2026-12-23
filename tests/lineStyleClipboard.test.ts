import { afterEach, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import type { Link } from '../src/model/types';

afterEach(() => vi.unstubAllGlobals());

async function fixture() {
  const store = new Map<string, string>();
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
  const { Editor } = await import('../src/editor/editor');
  const { styleActions } = await import('../src/editor/styleClipboard');
  const board = new Board(), editor = new Editor(board);
  for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) board.add({ id, type: 'rect', x: 150 * i, y: 40, w: 80, h: 80, z: i });
  const actions = (...ids: string[]) => {
    editor.selection = new Set(ids);
    return styleActions(editor)!;
  };
  return { board, store, actions };
}

const look = { color: '#365B90', lo: 0.42, lw: 4.5, dash: true, dashLength: 18, dashGap: 3, heads: 'both', startTip: 'triangle', endTip: 'ring', tipScale: 165, noGaps: true } as const;
const target: Link = { id: 'target', from: 'c', to: 'd', fromSide: 'right', toSide: 'left', fromAt: .3, toAt: .8, born: 7 };

it('copies the complete connector style to a selection in one undo step, keeping anchors and age', async () => {
  const { board, actions } = await fixture();
  const via = [{ x: 417, y: 14 }];
  board.addLink({ id: 'src', from: 'a', to: 'b', style: 'elbow', scaleWithZoom: true, via: [{ x: 85, y: 222 }], ...look });
  board.addLink({ ...target, style: 'straight', via });
  board.addLink({ id: 'other', from: 'c', to: 'b', style: 'elbow', via });
  const before = board.linkList();
  actions('src').copy!();
  actions('target', 'other').paste!();
  expect(board.getLink('target')).toEqual({ ...target, ...look, style: 'elbow', scaleWithZoom: true });
  expect(board.getLink('other')).toMatchObject({ ...look, style: 'elbow', scaleWithZoom: true, via });
  board.undo();
  expect(board.linkList()).toEqual(before);
});

it('restores smooth routing, automatic width and the other defaults from a plain link', async () => {
  const { board, actions } = await fixture();
  board.addLink({ id: 'src', from: 'a', to: 'b' });
  board.addLink({ ...target, style: 'arc', scaleWithZoom: true, ...look });
  actions('src').copy!();
  actions('target').paste!();
  expect(board.getLink('target')).toEqual(target);
});

it('carries tips and gaps through a pen line, leaving a destination connector’s own route alone', async () => {
  const { board, actions } = await fixture();
  board.addLink({ id: 'src', from: 'a', to: 'b', style: 'arc', ...look });
  board.add({ id: 'pen', type: 'ink', sharp: true, x: 10, y: 40, w: 200, h: 2, z: 9, pts: [0, 1, 200, 1] });
  board.addLink({ ...target, style: 'straight' });
  actions('src').copy!();
  actions('pen').paste!();
  expect(board.get('pen')).toMatchObject({ inkHeads: 'both', inkDash: true, dashLength: 18, dashGap: 3, startTip: 'triangle', endTip: 'ring', tipScale: 165, noGaps: true });
  actions('pen').copy!();
  actions('target').paste!();
  expect(board.getLink('target')).toEqual({ ...target, ...look, style: 'straight' });
});

it('copies the common radius without copying individual corner adjustments', async () => {
  const { board, actions } = await fixture();
  board.addLink({ id:'src', from:'a', to:'b', style:'elbow', elbowRadius:'max', elbowCorners:[0,12] });
  board.addLink({ ...target, style:'elbow', elbowRadius:17, elbowCorners:[5] });
  actions('src').copy!();
  actions('target').paste!();
  expect(board.getLink('target')?.elbowRadius).toBe('max');
  expect(board.getLink('target')?.elbowCorners).toBeUndefined();
  expect(board.getLink('src')?.elbowCorners).toEqual([0,12]);
});

it('does not reset the route for styles saved before connector routing was copied', async () => {
  const { board, actions, store } = await fixture();
  board.addLink({ ...target, style: 'arc' });
  store.set('planx-style-clipboard', JSON.stringify({ stroke: { color: 'red' }, width: 3, line: { dash: true } }));
  actions('target').paste!();
  expect(board.getLink('target')).toEqual({ ...target, style: 'arc', color: 'red', lw: 3, dash: true });
});
