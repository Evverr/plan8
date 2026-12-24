import { describe, expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { asOne, groupBox, groupGripAt, resizeGroup, scaled, scaleFor, scaleOrigin, setGroupResize } from '../src/labs/multi';
import { labOn, setLab } from '../src/labs/labs';
import { Board } from '../src/model/board';
import { copiesOf } from '../src/editor/copies';
import type { Editor } from '../src/editor/editor';

const item = (id: string, extra: Partial<Item> = {}): Item => ({ id, type: 'sticky', x: 0, y: 0, w: 100, h: 100, z: 1, ...extra });

describe('several picked at once', () => {
  it('keeps resize local to a saved group, including nesting, ungrouping and duplication', () => {
    const multi = labOn('multi'), groups = labOn('groups');
    const board = new Board(), selection = new Set(['a', 'b']);
    const ed = { board, selection, selectedItems: () => board.list().filter(i => selection.has(i.id)),
      requestRender() {}, tool: 'select', cam: { z: 1 }, reach: (n: number) => n, toScreen: (p: unknown) => p } as unknown as Editor;
    try {
      setLab('groups', true);
      setLab('multi', false);
      board.add(item('a'));
      board.add(item('b', {x: 150}));
      board.add(item('c', {x: 300}));
      expect(groupBox(ed)).toBeNull();
      for (const id of selection) board.update(id, {gp: ['inner']});
      expect(resizeGroup(ed)).toEqual({id: 'inner', on: true});
      expect(groupGripAt(ed, {x: 253, y: 50})).toBe('right');
      setGroupResize(ed, 'inner', false);
      expect(labOn('multi')).toBe(false);
      setLab('multi', true);
      expect(groupBox(ed)).toBeNull();
      selection.add('c');
      for (const id of selection) board.update(id, {gp: ['outer', ...board.get(id)!.gp ?? []]});
      expect(resizeGroup(ed)).toEqual({id: 'outer', on: true});
      const copy = copiesOf(ed.selectedItems(), [], 10, 4).items.find(i => i.gp?.length === 2)!;
      const [outer, inner] = copy.gp!;
      expect(inner).not.toBe('inner');
      expect(copy.groupResize).toEqual({[outer]: true, [inner]: false});
      for (const id of selection) board.update(id, {gp: board.get(id)!.gp!.slice(1)});
      selection.delete('c');
      expect(resizeGroup(ed)).toEqual({id: 'inner', on: false});
      expect(board.get('a')!.groupResize).toEqual({inner: false});
      expect(board.get('c')!.groupResize).toBeUndefined();
      for (const id of selection) board.update(id, {gp: ['legacy'], groupResize: undefined});
      expect(resizeGroup(ed)?.on).toBe(true);
      setLab('multi', false);
      expect(resizeGroup(ed)?.on).toBe(false);
    } finally {
      setLab('multi', multi);
      setLab('groups', groups);
      board.doc.destroy();
    }
  });

  it('keeps proportions with Shift at the corner, never below a tenth', () => {
    const box = { x: 0, y: 0, w: 200, h: 100 }, start = { x: 200, y: 100 };
    expect(scaleFor(box, start, { x: 400, y: 120 }, true)).toEqual([2, 2]);
    expect(scaleFor(box, start, { x: 220, y: 200 }, true)).toEqual([2, 2]);
    expect(scaleFor(box, start, { x: -500, y: -500 }, true)).toEqual([0.1, 0.1]);
  });

  it('scales positions and sizes independently by default, without stretching letters', () => {
    const box = { x: 30, y: 40, w: 200, h: 100 }, start = { x: 233, y: 143 };
    const axes = scaleFor(box, start, { x: 433, y: 93 });
    expect(axes).toEqual([2, 0.5]);
    expect(scaleFor(box, start, { x: -100, y: 243 })).toEqual([0.1, 2]);
    expect(scaled(item('a', { x: 80, y: 60, fs: 16 }), box, ...axes))
      .toEqual({ x: 130, y: 50, w: 200, h: 50, fs: 8 });
    expect(scaled(item('b', { type: 'table', cols: [40, 60], rows: [30, 70] }), box, ...axes))
      .toMatchObject({ cols: [80, 120], rows: [15, 35], w: 200, h: 50 });
  });

  it('only changes the dimension normal to the edge and anchors the opposite edge', () => {
    const box = { x: 20, y: 40, w: 200, h: 100 }, a = item('a', box);
    const end = { x: 100, y: 50 };
    const resize = (side: 'left'|'right'|'top'|'bottom', shift = false) =>
      scaled(a, scaleOrigin(box, side), ...scaleFor(box, { x: 0, y: 0 }, end, shift, side));
    expect(resize('left')).toMatchObject({ x: 120, y: 40, w: 100, h: 100 });
    expect(resize('right')).toMatchObject({ x: 20, y: 40, w: 300, h: 100 });
    expect(resize('top')).toMatchObject({ x: 20, y: 90, w: 200, h: 50 });
    expect(resize('bottom')).toMatchObject({ x: 20, y: 40, w: 200, h: 150 });
    expect(resize('left', true)).toMatchObject({ x: 120, y: 65, w: 100, h: 50 });
    expect(resize('bottom', true)).toMatchObject({ x: -30, y: 40, w: 300, h: 150 });
  });

  it('each scaled from the top left, text along; an instance only moves', () => {
    expect(scaled(item('a', { x: 50, y: 20, fs: 16 }), { x: 0, y: 0 }, 2)).toEqual({ x: 100, y: 40, w: 200, h: 200, fs: 32 });
    const text = item('t', { type: 'text', x: 10, y: 10, w: 200, h: 26 });
    expect(scaled(text, { x: 10, y: 10 }, 0.5)).toEqual({ x: 10, y: 10, w: 100, h: 13, fs: 8 });
    expect(scaled({ ...text, fs: 20 }, { x: 10, y: 10 }, 0.5)).toEqual({ x: 10, y: 10, w: 100, h: 13, fs: 10 });
    expect(scaled(item('i', { type: 'frame', inst: 'c', x: 100, y: 0 }), { x: 0, y: 0 }, 1.5)).toEqual({ x: 150, y: 0 });
  });

  it('the text panel takes them as one, with only what they share', () => {
    setLab('multi', false);
    const one = asOne([item('a', { text: 'A', fw: 700, ff: 'inter', x: 0 }), item('b', { text: 'B', fw: 700, ff: 'onest', x: 300 })])!;
    expect(one.fw).toBe(700);
    expect(one.ff).toBeUndefined();
    expect([one.x, one.w]).toEqual([0, 400]);
    const icon = item('icon', { type: 'icon', fs: 12 });
    expect(asOne([item('a'), icon])).toBeNull();
    expect(asOne([icon, item('b', { text: 'Text', fs: 32 })])?.fs).toBe(32);
    expect(asOne([icon, item('b', { nt: true, type: 'rect', text: 'Disabled' })])).toBeNull();
  });
});
