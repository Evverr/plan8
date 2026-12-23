import { expect, it } from 'vitest';
import { dashPattern } from '../src/labs/dashPattern';
import { Board } from '../src/model/board';
import { matchingMindLine } from '../src/labs/mindLineStyle';

it('keeps the old dash rhythm and cap allowance when lengths are missing or invalid', () => {
  expect(dashPattern({})).toEqual([8, 6]);
  expect(dashPattern({ dashLength: 0, dashGap: Infinity }, 2)).toEqual([8, 8]);
  expect(dashPattern({ dashLength: 15, dashGap: 4 }, 2)).toEqual([15, 6]);
});

it('inherits matching custom dashes on mind branches and keeps other lines independent', () => {
  const board = new Board();
  for (const [i,id] of ['root','a','b','c'].entries()) {
    board.add({ id, type:'mind', parent:i ? 'root' : undefined, x:i ? 250 : 0, y:100*i, w:100, h:50, z:i });
  }
  for (const id of ['a','b']) board.addLink({ id:'link-'+id, from:'root', to:id, mind:id, mindStart:true,
    color:'#123456', dash:true, dashLength:15, dashGap:4 });
  const next = () => matchingMindLine(board, board.get('root')!, board.get('c')!);
  expect(next()).toMatchObject({ dash:true, dashLength:15, dashGap:4 });
  board.updateLink('link-b', { dashGap:9 });
  expect(next()).toBeUndefined();
  expect(board.getLink('link-a')?.dashGap).toBe(4);
  board.undo();
  expect(next()?.dashGap).toBe(4);
});
