import { describe, expect, it } from 'vitest';
import { addChild, alignMindLeft, balance, branchCurve, branchEdges, spreadCousins, branchBase, buttonKey, canMoveTo, childPlace, descendants, foldBadge, foldedAway, folding, insertBeside, makeRoom, nearestFamily, tidyBranches, mindButtons, mindDepth, moveBranch, siblingOf } from '../src/model/mind';
import type { Item } from '../src/model/types';
import { Board } from '../src/model/board';
import { mindLinkId } from '../src/model/mindLinks';
import { mindControlItem } from '../src/labs/mindRootPlus';
import { tabAnchor } from '../src/labs/sideTabs';
import { linkShape } from '../src/canvas/geometry';

const node = (id: string, x: number, y: number, extra: Partial<Item> = {}): Item =>
  ({ id, type: 'mind', x, y, w: 100, h: 40, z: 0, ...extra });

describe('mind map', () => {
  const root = node('r', 0, 0);
  const a = node('a', 160, -60, { parent: 'r' });
  const a1 = node('a1', 320, -60, { parent: 'a' });
  const b = node('b', -260, 0, { parent: 'r' });
  const items = [root, a, a1, b];
  const get = (id: string) => items.find((i) => i.id === id);

  it('keeps old branches virtual and only stores a link when its appearance changes', () => {
    const board = new Board();
    board.replaceAll(items, []);
    const id = mindLinkId(a.id);
    expect(board.getLink(id)).toMatchObject({ from: root.id, to: a.id, mindVirtual: true, heads: 'none' });
    expect(board.linkList()).toEqual([]);
    board.setLinkStyle(id, 'elbow');
    board.updateLink(id, { color: 'red', dash: true });
    expect(board.getLink(id)).toMatchObject({ style: 'elbow', color: 'red', dash: true });
    board.update(a.id, { parent: b.id });
    expect(board.getLink(id)?.from).toBe(b.id);
    board.resetMindLink(a.id);
    expect(board.getLink(id)).toMatchObject({ from: b.id, mindVirtual: true });
    expect(board.get(a.id)?.parent).toBe(b.id);
    board.undo();
    expect(board.getLink(id)).toMatchObject({ from: b.id, style: 'elbow', color: 'red' });
  });

  it('changes every segment of a branch as one undo step, including a mixed legacy branch', () => {
    const board = new Board();
    const label: Item = { ...node('label', 125, 10), type: 'text', joint: true, text: 'После проверки' };
    const object: Item = { ...node('object', 140, 10), type: 'rect', joint: true };
    board.replaceAll([...items, label, object], [
      { id: 'first', from: root.id, to: label.id, mind: a.id, mindStart: true, style: 'straight' },
      { id: 'middle', from: label.id, to: object.id, mind: a.id, style: 'arc' },
      { id: 'last', from: object.id, to: a.id, mind: a.id, style: 'elbow', via: [{ x: 160, y: 30 }] },
      { id: 'regular', from: root.id, to: b.id, style: 'arc' },
    ]);

    board.setLinkStyle('first', 'straight');
    const styles = () => ['first', 'middle', 'last'].map((id) => board.getLink(id)?.style);
    expect(styles()).toEqual(['straight', 'straight', 'straight']);
    expect(board.getLink('last')).toMatchObject({ from: object.id, to: a.id, mind: a.id });
    expect(board.getLink('last')?.via).toBeUndefined();
    expect(board.getLink('regular')?.style).toBe('arc');
    expect(board.get(a.id)?.parent).toBe(root.id);

    board.undo();
    expect(styles()).toEqual(['straight', 'arc', 'elbow']);
    expect(board.getLink('last')?.via).toEqual([{ x: 160, y: 30 }]);
  });

  it('starts inside the root balloon by 24 horizontally or 12 vertically, including edited branches with a joint', () => {
    const up = node('up', 0, -100, { parent: root.id, up: true });
    const down = node('down', 0, 100, { parent: root.id, down: true });
    const joint: Item = { ...node('joint', 70, 55, { w: 30, h: 20 }), type: 'rect', joint: true };
    const all = [...items, up, down, joint], get = (id: string) => all.find((i) => i.id === id);
    const expected = [[a, { x: 76, y: 20 }], [b, { x: 24, y: 20 }], [up, { x: 50, y: 12 }], [down, { x: 50, y: 28 }]] as const;
    for (const [child, start] of expected) {
      expect(branchCurve(root, child)[0]).toEqual(start);
      for (const style of [undefined, 'straight', 'elbow', 'arc'] as const) {
        const trunk = { id: 'trunk', from: root.id, mind: child.id, mindStart: true, style };
        expect(linkShape({ ...trunk, to: child.id }, get)?.pts[0]).toEqual(start);
        expect(linkShape({ ...trunk, to: joint.id }, get)?.pts[0]).toEqual(start);
        expect(linkShape({ ...trunk, to: joint.id, via: [{ x: 125, y: 63 }] }, get)?.pts[0]).toEqual(start);
      }
    }
    expect(branchCurve({ ...root, mnb: true }, a)[0]).toEqual({ x: 100, y: 20 });
  });

  it('mirrors right-side curves all the way to staggered left nodes when aligned on the right', () => {
    const left = node('left', -260, 0, { parent: root.id });
    const near = node('near', -420, -60, { parent: left.id, w: 80 });
    const far = node('far', -600, 80, { parent: left.id, w: 140 });
    const right = node('right', 160, 0, { parent: root.id });
    const mirror = node('mirror', 460, 80, { parent: right.id, w: far.w });
    const board = new Board();
    board.replaceAll([root, left, near, far, right, mirror], []);
    const curve = () => branchCurve(left, far, branchEdges(board.list(), id => board.get(id)));
    const mirrored = branchCurve(right, mirror).map(({ x, y }) => ({ x: -x, y }));
    expect(curve()).toEqual(mirrored);
    board.update(root.id, { mindLeftAlign: 'left' });
    expect(curve()[3].x).toBe(near.x + near.w);
    expect(board.getLink(mindLinkId(far.id))?.mindEdge).toBe(near.x + near.w);
    board.update(root.id, { mindLeftAlign: 'right' });
    expect(curve()).toEqual(mirrored);
    expect(board.getLink(mindLinkId(far.id))?.mindEdge).toBeUndefined();
  });

  it('can align every left column either way without moving the root or changing heights', () => {
    const r = { ...root, mindLeftAlign: 'right' as const };
    const wide = node('wide', -260, -80, { parent: r.id, w: 150 });
    const narrow = node('narrow', -224, 80, { parent: r.id, w: 70 });
    const a1 = node('under-wide', -421, -80, { parent: wide.id, w: 80 });
    const b1 = node('under-narrow', -450, 80, { parent: narrow.id, w: 130 });
    const other = node('right', 200, 0, { parent: r.id });
    const items = [r, wide, narrow, a1, b1, other];
    const apply = (moves: ReturnType<typeof alignMindLeft>) => items.map((it) => ({ ...it, ...moves.get(it.id) }));
    const columns = (nodes: Item[], edge: 'left' | 'right') => {
      const at = (id: string) => nodes.find((it) => it.id === id)!;
      const x = (it: Item) => it.x + (edge === 'right' ? it.w : 0);
      for (const [a, b] of [[wide, narrow], [a1, b1]]) expect(x(at(a.id))).toBe(x(at(b.id)));
    };
    const right = alignMindLeft(r.id, items, 'right');
    const aligned = apply(right);
    columns(aligned, 'right');
    columns(apply(alignMindLeft(r.id, items, 'left')), 'left');
    columns(apply(tidyBranches(r.id, items)), 'right');
    expect(aligned.map((it) => it.y)).toEqual(items.map((it) => it.y));
    expect(right.has(r.id) || right.has(other.id)).toBe(false);
    expect(alignMindLeft(r.id, aligned, 'right').size).toBe(0);
  });

  it('knows how deep a node is', () => {
    expect(mindDepth(a1, get)).toBe(2);
  });

  it('centres the branches on a side around their node', () => {
    // A second branch on the right under a: the two stack 16 apart, centred on the root's middle (20).
    const a2 = node('a2', 160, 40, { parent: 'r' });
    const moves = balance('a2', [...items, a2]);
    expect(moves.get('a')?.y).toBe(-28);
    expect(moves.get('a1')?.y).toBe(-28);
    expect(moves.get('a2')?.y).toBe(28);
    expect(moves.has('b')).toBe(false);
  });

  it('moves a branch to another node, over to its side', () => {
    expect(canMoveTo('a1', 'b', items)).toBe(true);
    expect(canMoveTo('a', 'a1', items)).toBe(false);  // not under its own branch
    expect(canMoveTo('r', 'b', items)).toBe(false);   // the centre stays the centre
    // b grows left of the centre, so a1 goes to its left, level with it.
    expect(moveBranch('a1', 'b', items, 1).get('a1')).toEqual({ x: -420, y: 0 });
  });

  it('on the left of its parent, lines branches up by their left edges, the widest the gap off it', () => {
    const r = node('r', 0, 0, { mindLeftAlign: 'left' }), b = node('b', -160, 0, { parent: 'r' }), b1 = node('b1', -320, 0, { parent: 'b' });
    const get = (id: string) => [r, b, b1].find((i) => i.id === id);
    // A wider one (160) goes the gap off the centre; b, and what grows from it, level with its left edge.
    const at = childPlace(r, [r, b, b1], get, 160, 40, -1);
    expect(at.x).toBe(-220);
    const c = node('c', at.x, at.y, { parent: 'r', w: 160 }), added = addChild('c', [r, b, b1, c]);
    expect(added.get('b')?.x).toBe(-220);
    expect(added.get('b1')?.x).toBe(-380);
    // b typed wider than c (keeping its left edge): the row goes out to stay level, its branch with it.
    const grown = makeRoom('b', 100, 0, [r, { ...b, x: -220, w: 200 }, { ...b1, x: -380 }, { ...c, ...added.get('c') }]);
    expect(grown.get('b')?.x).toBe(-260);
    expect(grown.get('c')?.x).toBe(-260);
    expect(grown.get('b1')?.x).toBe(-420);
    // Laid out afresh, the same.
    const tidy = tidyBranches('r', [r, { ...b, x: -500, w: 200 }, { ...b1, x: -1000 }, { ...c, x: -900 }]);
    expect([tidy.get('b')?.x, tidy.get('c')?.x, tidy.get('b1')?.x]).toEqual([-248, -248, -396]);
  });

  it('puts a node above or below another without moving it, the others making room', () => {
    const a2 = node('a2', 160, 0, { parent: 'r' }), x = node('x', 160, 0, { parent: 'r' });
    const all = [...items, a2, x];
    // Below a (at -60): x goes 16 under it, a2 (further down) moves down by x's height and a gap.
    const below = insertBeside('x', 'a', 'below', all);
    expect(below.get('x')?.y).toBe(-4);
    expect(below.get('a2')?.y).toBe(56);
    expect(below.has('a')).toBe(false);
    // Above a2: x goes over it, and a with its branch moves up instead.
    const above = insertBeside('x', 'a2', 'above', all);
    expect(above.get('x')?.y).toBe(-56);
    expect(above.get('a')?.y).toBe(-116);
    expect(above.get('a1')?.y).toBe(-116);
  });

  it('moves the branches of the same parent below a node that grows as it is typed in', () => {
    const a2 = node('a2', 160, 0, { parent: 'r' }), a3 = node('a3', 320, 40, { parent: 'a2' });
    // a1 grows: nothing else hangs from a, so nothing moves (a2, a level up, stays put).
    expect(makeRoom('a1', 0, 20, [...items, a2, a3]).size).toBe(0);
    const moves = makeRoom('a', 0, 20, [...items, a2, a3]);
    expect(moves.get('a2')?.y).toBe(20);
    expect(moves.get('a3')?.y).toBe(60);
    expect(moves.has('a')).toBe(false);
    expect(moves.has('b')).toBe(false);  // on the other side of the centre
  });

  it('finds everything branching from a node', () => {
    expect(descendants(['r'], items).sort()).toEqual(['a', 'a1', 'b']);
    expect(descendants(['a'], items)).toEqual(['a1']);
  });

  it('puts a new child beside its parent, on its side of the centre, under the last one', () => {
    expect(childPlace(a, items, get, 100, 40)).toEqual({ x: 320, y: -4 });
    expect(childPlace(b, items, get, 100, 40)).toEqual({ x: -420, y: 0 });
    expect(childPlace(root, items, get, 100, 40)).toEqual({ x: 160, y: -4 });
  });
});

describe('mind map: adding keeps the levels further in still', () => {
  const n = (id: string, x: number, y: number, parent?: string): Item => node(id, x, y, parent ? { parent } : {});
  // A central topic with three branches, each with branches of its own.
  const base = () => [n('r', 0, 28), n('A', 200, 0, 'r'), n('B', 200, 56, 'r'), n('C', 200, -56, 'r'),
    n('a1', 400, 0, 'A'), n('b1', 400, 56, 'B'), n('b2', 400, 112, 'B'), n('c1', 400, -56, 'C')];
  const still = (moves: Map<string, unknown>) => ['r', 'A', 'B', 'C'].forEach((id) => expect(moves.has(id)).toBe(false));

  it('a new branch re-centres its own level, pushing the same level of other parents away', () => {
    const moves = addChild('a2', [...base(), n('a2', 400, 56, 'A')]);
    still(moves);
    expect(moves.get('a1')?.y).toBe(-28);
    expect(moves.get('a2')?.y).toBe(28);
    // B's and C's branches make way, as far as it takes: a node's height off a's (a2's).
    expect(moves.get('b1')?.y).toBe(108);
    expect(moves.get('c1')?.y).toBe(-108);
  });

  it('a branch put beside another moves only that level', () => {
    const moves = insertBeside('a2', 'a1', 'below', [...base(), n('a2', 400, 56, 'A')]);
    still(moves);
    // The new one right under a1 (where it was put), B's branches out of its way.
    expect(moves.get('a2')?.y ?? 56).toBe(56);
    expect(moves.get('b1')?.y).toBe(136);
  });

  it('a node growing as it is typed in pushes its level only', () => {
    const moves = makeRoom('a1', 0, 30, base().map((i) => (i.id === 'a1' ? { ...i, h: 70 } : i)));
    still(moves);
    expect(moves.get('b1')?.y).toBe(110);
  });
});

describe('mind map: branches led down from the central topic', () => {
  // The central topic (100 × 40 at 0, 0), two branches led down, one with a branch of its own.
  const r = node('r', 0, 0), d1 = node('d1', -62, 88, { parent: 'r', down: true }), d2 = node('d2', 62, 88, { parent: 'r', down: true });
  const d11 = node('d11', -62, 176, { parent: 'd1', down: true });
  const all = [r, d1, d2, d11];
  const get = (id: string) => all.find((i) => i.id === id);

  it('the central topic has a "+" each way it grows (all four set: right, left, below and above)', () => {
    expect(mindButtons({ ...r, mw: ['right', 'left', 'down', 'up'] }, get, 1).map((b) => [b.kind, b.x, b.y])).toEqual([['child', 111, 20], ['left', -11, 20], ['down', 50, 51], ['up', 50, -11]]);
    const kinds = Object.fromEntries(mindButtons(d1, get, 1).map((b) => [b.kind, [b.x, b.y]]));
    // Under its parent: its own branch below, the next one right of it (as a table's "+"), no more.
    expect(kinds.child).toEqual([-12, 139]);
    expect(kinds.below).toEqual([49, 108]);
    expect(Object.keys(kinds).join()).toBe('child,below');
  });

  it('a first branch led down goes under the topic, centred', () => {
    expect(childPlace(r, [r], (id) => (id === 'r' ? r : undefined), 100, 40, 'down')).toEqual({ x: 0, y: 88 });
  });

  it('branches under a node stand side by side, centred on it', () => {
    const d3 = node('d3', 186, 88, { parent: 'r', down: true });
    const moves = addChild('d3', [...all, d3]);
    // Three of them, 24 apart: 348 across, centred on the topic's middle (50).
    expect(moves.get('d1')).toEqual({ x: -124, y: 88 });
    expect(moves.get('d11')).toEqual({ x: -124, y: 176 });
    expect(moves.get('d2')).toEqual({ x: 0, y: 88 });
    expect(moves.get('d3')).toEqual({ x: 124, y: 88 });
    expect(moves.has('r')).toBe(false);
  });

  it('a parallel branch under a node goes to its right (or left), level with it', () => {
    const x = node('x', 0, 0, { parent: 'r', down: true });
    const moves = insertBeside('x', 'd1', 'below', [...all, x]);
    expect(moves.get('x')).toEqual({ x: 62, y: 88 });
    expect(moves.get('d2')).toEqual({ x: 186, y: 88 });
    expect(moves.has('d1')).toBe(false);
  });

  it('a branch under its parent growing as it is typed in moves those after it, and its own down', () => {
    const moves = makeRoom('d1', 20, 10, all.map((i) => (i.id === 'd1' ? { ...i, w: 120, h: 50 } : i)));
    expect(moves.get('d2')).toEqual({ x: 82, y: 88 });
    // Still centred under it, and down with its lower edge.
    expect(moves.get('d11')).toEqual({ x: -52, y: 186 });
  });

  it('the downward branch starts 12 units above the central topic’s lower edge', () => {
    const [a, , , b] = branchCurve(r, d1);
    expect(a).toEqual({ x: 50, y: 28 });
    expect(b).toEqual({ x: -12, y: 88 });
  });

  it('a branch moved from beside the topic to under it is laid out downwards, all of it', () => {
    const a = node('a', 160, 0, { parent: 'r' }), a1 = node('a1', 320, 0, { parent: 'a' });
    const moves = moveBranch('a', 'r', [r, a, a1], 'down');
    expect(moves.get('a')).toEqual({ x: 0, y: 88, down: true });
    expect(moves.get('a1')).toEqual({ x: 0, y: 176, down: true });
  });
});

describe('mind map: a branch dragged to another family', () => {
  it('moves only what\'s round it: the rest of the map stays put', () => {
    const r = node('r', 0, 0), a = node('a', 160, -100, { parent: 'r' }), b = node('b', 160, 100, { parent: 'r' });
    const a1 = node('a1', 320, -130, { parent: 'a' }), a2 = node('a2', 320, -70, { parent: 'a' }), b1 = node('b1', 320, 100, { parent: 'b' });
    const l = node('l', -160, 0, { parent: 'r' }), l1 = node('l1', -320, 0, { parent: 'l' });
    const moves = moveBranch('a2', 'b', [r, a, b, a1, a2, b1, l, l1], 1, { x: 370, y: 140 });
    expect(['r', 'a', 'b', 'l', 'l1'].filter((k) => moves.has(k))).toEqual([]);
    // Under b1, where it was let go.
    expect(moves.get('a2')!.y > moves.get('b1')?.y! || moves.get('a2')!.y > b1.y).toBe(true);
  });

  it('hangs only from one on the side it grew from, its line not through it', () => {
    // x grew right of a; dragged by q (right of it, nearer) it still takes a family left of it.
    const r = node('r', 0, 0), a = node('a', 160, 0, { parent: 'r' }), x = node('x', 330, 0, { parent: 'a' }), q = node('q', 480, 0, { parent: 'r' });
    expect(nearestFamily('x', [r, a, x, q], 'right')).toBe('a');
    expect(nearestFamily('x', [r, a, x, q], 'left')).toBe('q');
  });
});

describe('mind map: folding a node\'s branches away', () => {
  const r = node('r', 0, 0), a = node('a', 160, 0, { parent: 'r' }), l = node('l', -160, 0, { parent: 'r' }), d = node('d', 0, 88, { parent: 'r', down: true });
  const all = [r, a, l, d];
  const get = (id: string) => all.find((i) => i.id === id);

  it('hides only occupied directions on the root and restores the last freed side', () => {
    const board = new Board();
    const center = node('r', 0, 0, { mw: ['right', 'left', 'down', 'up'] });
    const buttons = (it: Item) => mindButtons(mindControlItem(board, it), id => board.get(id), 1).map(buttonKey);
    board.replaceAll([center, node('another', 800, 0)], []);
    expect(buttons(center)).toEqual(['child', 'left', 'down', 'up']);
    board.add(a);
    board.add(node('second', 170, 70, { parent: r.id }));
    board.add(node('grandchild', 360, 0, { parent: a.id }));
    expect(buttons(center)).toEqual(['left', 'down', 'up']);
    expect(tabAnchor(mindControlItem(board, center), 'right')).toBeUndefined();
    expect(tabAnchor(mindControlItem(board, center), 'left')).toBeGreaterThan(0.5);
    expect(buttons(a)).toEqual(['child', 'below']);
    expect(buttons(board.get('another')!)).toEqual(['child']);
    board.add(l);
    board.add(d);
    board.add(node('top', 0, -100, { parent: r.id, up: true }));
    expect(buttons(center)).toEqual([]);
    expect(tabAnchor(mindControlItem(board, center), 'top')).toBeUndefined();
    expect(tabAnchor(mindControlItem(board, center), 'bottom')).toBeUndefined();
    expect(board.get('r')!.mw).toEqual(['right', 'left', 'down', 'up']);
    board.remove(['second']);
    expect(buttons(center)).toEqual([]);
    board.update(a.id, { parent: 'another' });
    expect(buttons(center)).toEqual(['child']);
    expect(tabAnchor(mindControlItem(board, center), 'right')).toBeGreaterThan(0.5);
    board.remove([l.id]);
    expect(buttons(center)).toEqual(['child', 'left']);
  });

  it('a node\'s "+" for a branch 11 out from its side; its branches folded by the ring where they leave it', () => {
    expect(mindButtons(a, get, 1).map((b) => b.kind)).toEqual(['child', 'below']);
    const at = (it: Item) => mindButtons(it, get, 1).filter((b) => b.kind === 'child').map((b) => [b.x, b.y]);
    expect(at(a)).toEqual([[271, 20]]);
    expect(at(l)).toEqual([[-171, 20]]);
    expect(at(d)).toEqual([[50, 139]]);
    // 2 past halfway along the straight start of its branches, 16 long.
    expect([branchBase(a, 'right'), branchBase(d, 'down')]).toEqual([{ x: 270, y: 20 }, { x: 50, y: 138 }]);
    expect(branchCurve(a, node('aa', 360, 0, { parent: 'a' }))[0]).toEqual({ x: 276, y: 20 });
  });

  it('the central topic grows the ways it\'s set to (right only unless set), each folding on its own', () => {
    const folded = { ...r, foldedWays: ['left' as const] };
    expect(mindButtons(folded, get, 1).map(buttonKey)).toEqual(['child']);
    expect(mindButtons({ ...r, mw: ['right', 'left'] }, get, 1).map(buttonKey)).toEqual(['child', 'left']);
    expect(mindButtons({ ...r, mw: ['right', 'left', 'down', 'up'] }, get, 1).map(buttonKey)).toEqual(['child', 'left', 'down', 'up']);
    expect([...foldedAway(folded, all, get)]).toEqual([['left', ['l']]]);
    expect(folding(folded, 'down', true)).toEqual({ foldedWays: ['left', 'down'] });
    expect(folding(folded, 'left', false)).toEqual({ foldedWays: undefined });
    // Another node folds all its branches at once.
    expect(folding(a, 'right', true)).toEqual({ collapsed: true });
  });

  it('a folded node\'s count sits 4 off it where its "+" for a branch is, out in the chevron\'s place while its buttons show', () => {
    expect(foldBadge(a, 'right', 1, 3)).toEqual({ x: 273, y: 20, w: 18, h: 18 });
    expect(foldBadge(l, 'left', 1, 3)).toEqual({ x: -173, y: 20, w: 18, h: 18 });
    expect(foldBadge(d, 'down', 1, 3)).toEqual({ x: 50, y: 141, w: 18, h: 18 });
    expect(foldBadge(a, 'right', 1, 3, 1)).toEqual({ x: 293, y: 20, w: 18, h: 18 });
    // A wider one keeps its near end there.
    expect(foldBadge(a, 'right', 1, 120)).toEqual({ x: 278, y: 20, w: 28, h: 18 });
    expect(foldBadge(d, 'down', 1, 120)).toEqual({ x: 50, y: 141, w: 28, h: 18 });
    // At 4× zoom the badge doubles on screen. At ¼ zoom it halves.
    expect(foldBadge(a, 'right', 4, 3).h * 4).toBe(36);
    expect(foldBadge(a, 'right', 0.25, 3).h * 0.25).toBe(9);
    for (const z of [0.1, 0.25, 1, 4, 12]) {
      const plus = mindButtons(a, get, z)[0], badge = foldBadge(a, 'right', z, 3, 1);
      expect(plus.r * 2).toBeCloseTo(badge.h);
      expect((badge.x - badge.w / 2 - plus.x - plus.r) * z).toBeCloseTo(4);
    }
  });
});

describe('mind map: branches led up from the central topic', () => {
  // The central topic (100 × 40 at 0, 0), two branches led up, one with a branch of its own.
  const r = node('r', 0, 0), u1 = node('u1', -62, -88, { parent: 'r', up: true }), u2 = node('u2', 62, -88, { parent: 'r', up: true });
  const u11 = node('u11', -62, -176, { parent: 'u1', up: true });
  const all = [r, u1, u2, u11];
  const get = (id: string) => all.find((i) => i.id === id);

  it('a first branch led up goes over the topic, centred', () => {
    expect(childPlace(r, [r], (id) => (id === 'r' ? r : undefined), 100, 40, 'up')).toEqual({ x: 0, y: -88 });
  });

  it('branches over a node stand side by side, centred on it', () => {
    const u3 = node('u3', 186, -88, { parent: 'r', up: true });
    const moves = addChild('u3', [...all, u3]);
    expect(moves.get('u1')).toEqual({ x: -124, y: -88 });
    expect(moves.get('u11')).toEqual({ x: -124, y: -176 });
    expect(moves.get('u3')).toEqual({ x: 124, y: -88 });
  });

  it('its buttons: its own branch above, the next one right of it', () => {
    const kinds = Object.fromEntries(mindButtons(u1, get, 1).map((b) => [b.kind, [b.x, b.y]]));
    expect(kinds.child).toEqual([-12, -99]);
    expect(kinds.below).toEqual([49, -68]);
    expect(Object.keys(kinds).join()).toBe('child,below');
  });

  it('a parallel branch over a node lines up with its lower edge', () => {
    const x = node('x', 0, 0, { parent: 'r', up: true, h: 30 });
    const moves = insertBeside('x', 'u1', 'below', [...all, x]);
    expect(moves.get('x')).toEqual({ x: 62, y: -78 });
    expect(moves.get('u2')).toEqual({ x: 186, y: -88 });
  });

  it('one growing taller as it is typed in moves what grows from it up', () => {
    const moves = makeRoom('u1', 0, 10, all.map((i) => (i.id === 'u1' ? { ...i, y: -98, h: 50 } : i)));
    expect(moves.get('u11')).toEqual({ x: -62, y: -186 });
  });

  it('the upward branch starts 12 units below the central topic’s upper edge', () => {
    const [a, , , b] = branchCurve(r, u1);
    expect(a).toEqual({ x: 50, y: 12 });
    expect(b).toEqual({ x: -12, y: -48 });
  });

  it('a branch moved from under the topic to over it is laid out upwards, all of it', () => {
    const d = node('d', 0, 88, { parent: 'r', down: true }), d1 = node('d1', 0, 176, { parent: 'd', down: true });
    const moves = moveBranch('d', 'r', [r, d, d1], 'up');
    expect(moves.get('d')).toEqual({ x: 0, y: -88, down: undefined, up: true });
    expect(moves.get('d1')).toEqual({ x: 0, y: -176, down: undefined, up: true });
  });
});

describe('mind map: going from branch to branch', () => {
  const r = node('r', 0, 0), a = node('a', 160, -56, { parent: 'r' }), b = node('b', 160, 0, { parent: 'r' }), c = node('c', 160, 56, { parent: 'r' });
  const l = node('l', -160, 0, { parent: 'r' }), all = [r, c, a, l, b];

  it('the next branch of the same parent growing the same way, top to bottom, round past the last', () => {
    expect(siblingOf('a', all)).toBe('b');
    expect(siblingOf('c', all)).toBe('a');
    expect(siblingOf('a', all, -1)).toBe('c');
  });

  it('none for a branch alone on its side, or the central topic', () => {
    expect(siblingOf('l', all)).toBe(null);
    expect(siblingOf('r', all)).toBe(null);
  });
});

describe('mind map: a node growing as it is typed in pushes what grows from it', () => {
  const r = node('r', 0, 0), a = node('a', 160, 0, { parent: 'r' }), a1 = node('a1', 320, 0, { parent: 'a' }), a11 = node('a11', 480, 0, { parent: 'a1' });
  const l = node('l', -160, 0, { parent: 'r' }), l1 = node('l1', -320, 0, { parent: 'l' }), d = node('d', 0, 88, { parent: 'r', down: true });

  it('wider, its next level and all past it move out by as much, keeping the gap', () => {
    const moves = makeRoom('a', 50, 0, [r, a, a1, a11].map((i) => (i.id === 'a' ? { ...i, w: 150 } : i)));
    expect(moves.get('a1')).toEqual({ x: 370, y: 0 });
    expect(moves.get('a11')).toEqual({ x: 530, y: 0 });
  });

  it('on the left it grows leftwards, and pushes them left', () => {
    const moves = makeRoom('l', 50, 0, [r, l, l1].map((i) => (i.id === 'l' ? { ...i, x: -210, w: 150 } : i)));
    expect(moves.get('l1')).toEqual({ x: -370, y: 0 });
  });

  it('taller, they stay centred on it', () => {
    expect(makeRoom('a', 0, 20, [r, a, a1].map((i) => (i.id === 'a' ? { ...i, h: 60 } : i))).get('a1')).toEqual({ x: 320, y: 10 });
  });

  it('the central topic pushes its branches on the right out, and those below down', () => {
    const moves = makeRoom('r', 40, 20, [r, a, a1, l, d].map((i) => (i.id === 'r' ? { ...i, w: 140, h: 60 } : i)));
    expect(moves.get('a')).toEqual({ x: 200, y: 10 });
    expect(moves.get('a1')).toEqual({ x: 360, y: 10 });
    expect(moves.get('l')).toEqual({ x: -160, y: 10 });
    expect(moves.get('d')).toEqual({ x: 20, y: 108 });
  });
});

describe('mind map: floors stand clear of the biggest branch next to them', () => {
  // A wide branch over a narrow one, both on the right of the topic.
  const r = node('r', 0, 0), a = node('a', 160, -28, { parent: 'r', w: 200 }), b = node('b', 160, 28, { parent: 'r' });

  it('a floor started from the narrow one goes out from the wide one, level with its', () => {
    const get = (id: string) => [r, a, b].find((i) => i.id === id);
    expect(childPlace(b, [r, a, b], get, 100, 40).x).toBe(420);
  });

  it('the wide one growing wider pushes out the narrow one\'s floor too', () => {
    const b1 = node('b1', 420, 28, { parent: 'b' }), a1 = node('a1', 420, -28, { parent: 'a' });
    const moves = makeRoom('a', 50, 0, [r, a, b, a1, b1].map((i) => (i.id === 'a' ? { ...i, w: 250 } : i)));
    expect(moves.get('a1')).toEqual({ x: 470, y: -28 });
    expect(moves.get('b1')).toEqual({ x: 470, y: 28 });
  });
});

describe('mind map: "Авторасположение" on a node', () => {
  it('lays out everything growing from it afresh, in the order it stands; the node stays put', () => {
    const items = [
      node('r', 0, 0),
      node('a', 230, 90, { parent: 'r' }), node('b', 170, -130, { parent: 'r' }), node('l', -300, 30, { parent: 'r' }),
      node('a1', 500, 200, { parent: 'a' }), node('a2', 400, 60, { parent: 'a', w: 180 }),
    ];
    const moves = tidyBranches('r', items), at = (id: string) => moves.get(id) ?? items.find((i) => i.id === id)!;
    expect(moves.has('r')).toBe(false);
    // The second branch reserves the height of both leaves and stays centred on them.
    expect([at('b').x, at('a').x, at('l').x]).toEqual([148, 148, -148]);
    expect([at('b').y, at('a').y]).toEqual([-64, 40]);
    expect([at('a2').x, at('a1').x]).toEqual([296, 296]);
    expect(at('a1').y - at('a2').y).toBe(49);
    expect(Math.abs((at('a2').y + at('a1').y) / 2 - at('a').y)).toBeLessThanOrEqual(0.5);
    expect(at('l').y).toBe(0);
  });
});

describe('mind map: "Авторасположение", branches with their own', () => {
  it('keeps the vertical gap between complete groups and centres each topic on its own children', () => {
    const items = [node('r', 0, 0), node('a', 200, 0, { parent: 'r' }), node('b', 200, 60, { parent: 'r' }),
      ...[0, 1, 2].flatMap((i) => [node(`a${i}`, 400, i * 50, { parent: 'a' }), node(`b${i}`, 400, 200 + i * 50, { parent: 'b' })])];
    const moves = tidyBranches('r', items), y = (id: string) => (moves.get(id) ?? items.find((i) => i.id === id)!).y;
    expect(y('b') - y('a')).toBe(178);
    expect(y('a1') - y('a0')).toBe(49);
    expect(y('b0') - y('a2')).toBe(80);
    expect(y('a1')).toBe(y('a'));
    expect(y('b1')).toBe(y('b'));
  });
});

describe('mind map: two-sided branch groups', () => {
  it('pairs the rows of a 4×4 map even when its subtrees differ in height', () => {
    const root = node('root', 0, 0);
    const items = [root];
    for (const side of ['l', 'r']) for (let i = 0; i < 4; i++) {
      const id = side + i, x = side === 'l' ? -200 : 200;
      items.push(node(id, x, i * 54 - 81, { parent: root.id, w: 100 + i * 10 }));
      const count = side === 'l' && i === 2 ? 2 : 5;
      for (let j = 0; j < count; j++) {
        items.push(node(id + '-' + j, 2 * x, i * 330 + j * 65, { parent: id, h: 30 + (j % 2) * 8, w: 95 + j * 13 }));
      }
    }
    const moves = tidyBranches(root.id, items), placed = items.map((it) => ({ ...it, ...moves.get(it.id) }));
    const get = (id: string) => placed.find((it) => it.id === id)!;
    const mid = (it: Item) => it.y + it.h / 2;
    expect(moves.has(root.id)).toBe(false);
    for (let i = 0; i < 4; i++) {
      expect(mid(get('l' + i))).toBe(mid(get('r' + i)));
      for (const side of ['l', 'r']) {
        const id = side + i, leaves = placed.filter((it) => it.parent === id);
        const top = leaves[0].y, last = leaves[leaves.length - 1];
        expect(Math.abs(mid(get(id)) - (top + last.y + last.h) / 2)).toBeLessThanOrEqual(1);
        if (i) {
          const prev = placed.filter((it) => it.parent === side + (i - 1)).at(-1)!;
          expect(top - prev.y - prev.h).toBeGreaterThanOrEqual(39);
        }
      }
    }
    expect(new Set(placed.filter((it) => it.id.startsWith('l') && it.id.includes('-')).map((it) => it.x + it.w)).size).toBe(1);
    expect(tidyBranches(root.id, placed).size).toBe(0);
  });
});

describe('mind map: "Авторасположение" keeps sides', () => {
  it('a branch stays on the side of its parent it was on', () => {
    const items = [node('r', 0, 0), node('a', 400, 0, { parent: 'r' }), node('a1', 380, 100, { parent: 'a' }), node('a2', 700, 0, { parent: 'a' })];
    const moves = tidyBranches('r', items), at = (id: string) => moves.get(id) ?? items.find((i) => i.id === id)!;
    expect(at('a1').x + 100 <= at('a').x).toBe(true);
    expect(at('a2').x >= at('a').x + 100).toBe(true);
  });
});

describe('mind map: a new branch among neighbours with their own', () => {
  it('stands the gap off them by their own sizes, their branches kept clear of each other', () => {
    const items = [node('r', 0, 0), node('a', 160, 0, { parent: 'r' }), ...[0, 1, 2].map((i) => node(`a${i}`, 320, -56 + i * 56, { parent: 'a' })),
      node('b', 160, 200, { parent: 'r' })];
    const moves = addChild('b', items), y = (id: string) => (moves.get(id) ?? items.find((i) => i.id === id)!).y;
    expect(y('b') - y('a')).toBe(56);
  });
});

describe('mind map: one put beside another with its own', () => {
  it('goes the gap off the node itself, not what grows from it', () => {
    const items = [node('r', 0, 0), node('a', 160, 0, { parent: 'r' }), ...[0, 1, 2].map((i) => node(`a${i}`, 320, -56 + i * 56, { parent: 'a' })),
      node('b', 160, 300, { parent: 'r' })];
    const moves = insertBeside('b', 'a', 'below', items), y = (id: string) => (moves.get(id) ?? items.find((i) => i.id === id)!).y;
    expect(y('b') - y('a')).toBe(56);
  });
});

describe('mind map: cousins make way for a new branch by its level alone', () => {
  it('not by what grows further from its neighbours', () => {
    const items = [node('r', 0, 0), node('P', 160, -100, { parent: 'r' }), node('Q', 160, 100, { parent: 'r' }),
      node('c', 320, -100, { parent: 'P' }), node('L', 320, 100, { parent: 'Q' }),
      ...[0, 1, 2, 3, 4, 5].map((i) => node(`k${i}`, 480, 100 - 140 + i * 56, { parent: 'L' })), node('M', 320, 160, { parent: 'Q' })];
    const moves = addChild('M', items);
    // c is far enough from L itself (L's own branches reaching up past it don't count).
    expect(moves.has('c')).toBe(false);
  });
});

describe('cousins laid out («Ровная ветка после плюсов»)', () => {
  it('with room: each family centred on its own parent', () => {
    const r = node('r', 0, 0), A = node('A', 160, -200, { parent: 'r' }), B = node('B', 160, 200, { parent: 'r' });
    const kids = [node('a1', 320, -300, { parent: 'A' }), node('a2', 320, -150, { parent: 'A' }), node('b1', 320, 260, { parent: 'B' })];
    const items = [r, A, B, ...kids], moves = spreadCousins('a2', items);
    const y = (id: string) => moves.get(id)?.y ?? items.find((i) => i.id === id)!.y;
    // A's two round A's middle (-180): -228 and -172; B's one level with B.
    expect([y('a1'), y('a2'), y('b1')]).toEqual([-228, -172, 200]);
  });

  it('crowded: all the cousins one even column, centred on their parents, the parents staying put', () => {
    // (Parents 40 apart: A's three round A and B's two round B would overlap. C, with no branches, not counted.)
    const r = node('r', 0, 0), A = node('A', 160, -40, { parent: 'r' }), B = node('B', 160, 40, { parent: 'r' }), C = node('C', 160, 300, { parent: 'r' });
    const kids = [
      node('a1', 320, -100, { parent: 'A' }), node('a2', 320, -44, { parent: 'A' }), node('a3', 320, 12, { parent: 'A' }),
      node('b1', 320, 100, { parent: 'B' }), node('b2', 320, 300, { parent: 'B' }),
    ];
    const items = [r, A, B, C, ...kids], moves = spreadCousins('a3', items);
    const y = (id: string) => moves.get(id)?.y ?? items.find((i) => i.id === id)!.y;
    const ys = ['a1', 'a2', 'a3', 'b1', 'b2'].map(y);
    // 40 tall each, 16 apart; between A's and B's, 32.
    expect(ys.slice(1).map((v, i) => v - ys[i])).toEqual([56, 56, 72, 56]);
    // Its middle between the lines going out of A and B (their middles: -20 and 60, so 20), C not counted.
    expect((ys[0] + ys[4] + 40) / 2).toBe(20);
    expect([moves.has('A'), moves.has('B'), moves.has('r')]).toEqual([false, false, false]);
  });
});

describe('many branches moved out («Отодвигать многодетные ветки»)', () => {
  const family = (n: number, side: 1 | -1) => {
    const r = node('r', 0, 0), A = node('A', side > 0 ? 160 : -260, 0, { parent: 'r' });
    const kids = Array.from({ length: n }, (_, i) => node(`k${i}`, side > 0 ? 320 : -420, i * 56, { parent: 'A' }));
    const items = [r, A, ...kids], moves = spreadCousins(`k${n - 1}`, items, true);
    return (id: string) => moves.get(id)?.x ?? items.find((i) => i.id === id)!.x;
  };
  it('a few: the usual 60 off their parent', () => {
    expect(family(3, 1)('k0')).toBe(320);
  });
  it('many: out as far as their lines go 2 along for 1 out (8: the outer ones 196 along, so 98 out)', () => {
    const x = family(8, 1);
    expect([x('k0'), x('k7')]).toEqual([358, 358]);
  });
  it('so many: 120 out at most', () => {
    expect(family(20, 1)('k0')).toBe(380);
  });
  it('on the left alike, by their left edges', () => {
    expect(family(8, -1)('k0')).toBe(-260 - 98 - 100);
  });
  it('not without the switch', () => {
    const r = node('r', 0, 0), A = node('A', 160, 0, { parent: 'r' });
    const kids = Array.from({ length: 8 }, (_, i) => node(`k${i}`, 320, i * 56, { parent: 'A' }));
    expect(spreadCousins('k7', [r, A, ...kids]).get('k0')?.x ?? 320).toBe(320);
  });
});

describe('kin of other branches kept clear («Ровная ветка после плюсов»)', () => {
  it('moves the next family of that level (another grandparent\'s) twice the gap off', () => {
    const r = node('r', 0, 0), P1 = node('P1', 160, -100, { parent: 'r' }), P2 = node('P2', 160, 100, { parent: 'r' });
    const A = node('A', 320, -20, { parent: 'P1' }), B = node('B', 320, 40, { parent: 'P2' });
    const kids = [node('a1', 480, -60, { parent: 'A' }), node('a2', 480, -4, { parent: 'A' }), node('a3', 480, 52, { parent: 'A' }), node('b1', 480, 40, { parent: 'B' })];
    const items = [r, P1, P2, A, B, ...kids], moves = spreadCousins('a3', items);
    const y = (id: string) => moves.get(id)?.y ?? items.find((i) => i.id === id)!.y;
    // A's three round A (middle 0): -76, -20, 36 (bottom 76); B's one 32 below that.
    expect([y('a1'), y('a2'), y('a3'), y('b1')]).toEqual([-76, -20, 36, 108]);
  });
});
