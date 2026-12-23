import { expect, it } from 'vitest';
import { center, linkShape } from '../src/canvas/geometry';
import { replaceFlowchart } from '../src/labs/flowchart';
import { copiesOf } from '../src/editor/copies';
import { sequenceColumns, stretchSequence, wholeSequence } from '../src/labs/sequence';
import { labOn } from '../src/labs/labs';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

const original: Item = { id: 'seq', type: 'rect', x: 0, y: 0, z: 1, w: 320, h: 200,
  webObject: { kind: 'mermaid', code: 'sequenceDiagram\nA-->>B: Reply', preview: '' } };
const lane = (id:string, x:number) => ({ id, kind:'lifeline', group:id, text:'', fill:'#112233ff', stroke:'none',
  parts:[{ xy:[x,10,x+2,190], paint:'fill' }] });
const diagram = { sequence:true, x:0,y:0,w:320,h:200, nodes:[lane('a',19),lane('b',299)],
  edges:[{ from:'a', to:'b', type:'arrow_point', stroke:'dotted', text:'Reply', xy:[20,60,295,60] }] };

function converted() {
  const board = new Board();
  board.add(original);
  const rect = (id: string, kind: string, text: string, xy: number[], group?: string) =>
    ({ id, kind, text, group, parts: [{ xy, paint:'fill' }] });
  replaceFlowchart(board, original, { ...diagram, nodes: [
    ...diagram.nodes,
    rect('top','rect','Desk',[5,0,35,10],'a'),
    rect('bottom','rect','Desk',[5,190,35,200],'a'),
    rect('actor','actor','',[295,0,305,10],'b'),
    rect('dot','circle','1',[16,56,24,64],'a'),
    rect('frag','fragment','',[10,40,310,150]),
    rect('tab','tab','alt',[10,40,34,52]),
    rect('rule','separator','',[10,84,310,86]),
  ], edges: [...diagram.edges, { ...diagram.edges[0], to:'a', text:'Loop', xy:[20,95,47,95,47,118,20,118] }] });
  return board;
}

it('restricts complete column groups only and keeps copies independent', () => {
  const board = converted(), items = board.list();
  const group = items.find(i => i.text === 'Desk')!.gp![0];
  const column = items.filter(i => i.gp?.includes(group));
  const ids = (parts: Item[]) => new Set(parts.map(it => it.id));
  expect(sequenceColumns(items, ids(column))).toBe(true);
  expect(sequenceColumns(items, ids(column.slice(0,-1)))).toBe(false);
  expect(sequenceColumns(items, ids([...column, items[0]]))).toBe(false);
  expect(sequenceColumns(items, ids(items))).toBe(false);
  expect(wholeSequence(board, column)).toBe(false);
  expect(wholeSequence(board, items.slice(1))).toBe(false);
  expect(wholeSequence(board, items.slice(0, -1))).toBe(false);
  expect(wholeSequence(board, items)).toBe(true);
  const copy = copiesOf(items, board.linkList(), 300, 100);
  copy.items.forEach(i => board.add(i));
  copy.links.forEach(l => board.addLink(l));
  expect(wholeSequence(board, copy.items)).toBe(true);
  expect(wholeSequence(board, items)).toBe(true);
  expect(wholeSequence(board, board.list())).toBe(false);
  expect(copiesOf(column, [], 10, 100).items.every(it => !it.sequence)).toBe(true);
});

it('recognizes the remaining complete diagram after deleting its background, including after reload', () => {
  const board = converted(), [paper, ...parts] = board.list();
  expect(wholeSequence(board, parts)).toBe(false); // A partial selection while the background still exists.
  board.remove([paper.id]);
  const restored = new Board();
  for (const it of board.list()) restored.add(it);
  for (const l of board.linkList()) restored.addLink(l);
  expect(wholeSequence(restored, restored.list())).toBe(true);
  expect(wholeSequence(restored, restored.list().slice(1))).toBe(false);
  board.undo();
  expect(wholeSequence(board, parts)).toBe(false);
  expect(wholeSequence(board, board.list())).toBe(true);
});

it('keeps the sequence layout only when the surrounding frame holds exactly the diagram', () => {
  const board = converted(), parts = board.list();
  const frame: Item = { id: 'frame', type: 'frame', x: -20, y: -20, w: 360, h: 240, z: 0,
    members: parts.map(it => it.id) };
  board.add(frame);
  expect(wholeSequence(board, [frame, ...parts])).toBe(true);
  expect(wholeSequence(board, [...parts, { ...frame, lock: true }])).toBe(true);
  expect(wholeSequence(board, [...parts, { ...frame, members: [] }])).toBe(false);
  expect(wholeSequence(board, [frame, ...parts.slice(1)])).toBe(false);
  const number = parts.find(it => it.sequence?.role === 'number')!;
  stretchSequence(board, board.list(), [], frame, 1.5, 1);
  expect(board.get(frame.id)).toMatchObject({ w: 540, h: 240 });
  expect(board.get(number.id)).toMatchObject({ w: number.w, h: number.h });
});

it('recognizes the original converted files on read without writing to their shared document', () => {
  const board = converted();
  for (const it of board.list()) board.update(it.id, { sequence: undefined });
  const version = board.getDataVersion();
  const items = board.list();
  expect(wholeSequence(board, items)).toBe(true);
  expect(items.filter(it => it.sequence?.role === 'lane')).toHaveLength(2);
  expect(board.getDataVersion()).toBe(version);
  expect([...board.items.values()].some(it => it.has('sequence'))).toBe(false);
});

it('stretches intervals and self-call bends while keeping headers, tabs, numbers, strokes and type fixed', () => {
  const board = converted(), items = board.list(), multi = labOn('multi');
  const bends = board.linkList().filter(l => l.via?.length);
  expect(bends).toHaveLength(1);
  expect(bends[0]).toMatchObject({ style:'elbow', elbowRadius:'max' });
  expect(board.linkList().find(l => l.from !== l.to)?.elbowRadius).toBeUndefined();
  const after = (it: Item) => board.get(it.id)!;
  const paper = items[0];
  board.transact(() => stretchSequence(board, items, bends, paper, 2, 1.5));
  for (const it of items) {
    const next = after(it);
    expect([next.fs,next.sw]).toEqual([it.fs,it.sw]);
    switch (it.sequence!.role) {
      case 'lane':
        expect(next.w).toBe(it.w);
        expect(next.h).toBeCloseTo(it.h*1.5);
        break;
      case 'paper': case 'area':
        expect([next.w,next.h]).toEqual([it.w*2,it.h*1.5]);
        break;
      case 'rule':
        expect([next.w,next.h]).toEqual([it.w*2,it.h]);
        break;
      default:
        expect([next.w,next.h]).toEqual([it.w,it.h]);
    }
  }
  const tab = items.find(it => it.text === 'alt')!, area = items.find(it => it.sequence?.role === 'area')!;
  // Converted sizes are rounded to tenths, so the two original corners can differ slightly.
  expect(after(tab).x - after(area).x).toBeCloseTo(2 * (tab.x - area.x));
  expect(after(tab).y - after(area).y).toBeCloseTo(1.5 * (tab.y - area.y));
  const dot = items.find(it => it.text === '1')!;
  expect(center(after(dot)).x).toBeCloseTo(center(dot).x*2);
  expect(center(after(dot)).y).toBeCloseTo(center(dot).y*1.5);
  board.getLink(bends[0].id)!.via!.forEach((p,i) => {
    expect(p.x).toBeCloseTo(bends[0].via![i].x*2);
    expect(p.y).toBeCloseTo(bends[0].via![i].y*1.5);
  });
  const reply = board.linkList().find(l => l.from !== l.to)!;
  const path = linkShape(reply,id => board.get(id))!.pts;
  expect(center(after(dot)).y).toBeCloseTo(path[0].y, 1);
  expect(path[0].y).toBeCloseTo(path.at(-1)!.y);
  expect(labOn('multi')).toBe(multi);
  board.undo();
  expect(board.list()).toEqual(items);
});

it('keeps a reply on its lifelines, above an unbroken path when a column moves', () => {
  const board = new Board();
  board.add(original);
  const before = board.list();
  replaceFlowchart(board, original, diagram);
  const [l] = board.linkList();
  expect(l).toMatchObject({ dash:true, dashLength:3, dashGap:3, fromSide:'right', toSide:'left' });
  const label = () => board.get(l.inserts![0].id)!;
  const route = () => linkShape(l, id => board.get(id))!;
  expect(route().cuts).toEqual([]);
  expect(label().y+label().h).toBeLessThan(route().pts[0].y);
  const x = center(label()).x;
  board.update(l.to, { x: board.get(l.to)!.x+60 });
  expect(center(label()).x).toBeCloseTo(x+30);
  board.undo();
  board.undo();
  expect(board.list()).toEqual(before);
  expect(board.linkList()).toHaveLength(0);
});

it('does not touch the original when the rendered sequence has an unknown endpoint or invalid paint', () => {
  const board = new Board();
  board.add(original);
  const before = board.list();
  for (const bad of [{ to:'missing' }, { color:'url(#bad)' }]) {
    expect(() => replaceFlowchart(board, original, { ...diagram, edges:[{ ...diagram.edges[0], ...bad }] })).toThrow();
    expect(board.list()).toEqual(before);
  }
});
