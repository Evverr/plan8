import { expect, it } from 'vitest';
import { Board } from '../src/model/board';
import { prepare } from '../src/ai/actions';
const add = [{op:'add_items',items:[{ref:'a',type:'sticky',x:0,y:0,text:'Идея'},{ref:'b',type:'sticky',x:220,y:0}]},
  {op:'add_links',links:[{from:'a',to:'b'}]}];
it('links new items and undoes just this request', () => {
  const b = new Board();
  const p = prepare(b,[],add);
  p.commit();
  expect(b.linkList()).toHaveLength(1);
  expect(()=>p.commit()).toThrow();
  b.undo();
  expect(b.list()).toHaveLength(0);
  expect(b.linkList()).toHaveLength(0);
});
it('rejects partial, stale, locked and out-of-scope edits', () => {
  const b = new Board();
  expect(()=>prepare(b,[],[...add,{op:'delete_items',ids:['foreign']}])).toThrow();
  expect(b.list()).toHaveLength(0);
  const stale = prepare(b,[],add);
  prepare(b,[],add).commit();
  expect(()=>stale.commit()).toThrow();
  const id=b.list()[0].id, del=[{op:'delete_items',ids:[id]}];
  expect(()=>prepare(b,[],del)).toThrow();
  expect(prepare(b,[id],del).removed).toBeGreaterThan(0);
  b.update(id,{lock:true});
  expect(()=>prepare(b,[id],del)).toThrow();
});
it('requires confirmation for a deletion including its link and restores both',()=>{
  const b=new Board();
  prepare(b,[],add).commit();
  const id=b.list()[0].id;
  const p=prepare(b,[id],[{op:'delete_items',ids:[id]}]);
  expect(p.removed).toBe(2);
  expect(()=>p.commit()).toThrow();
  p.commit(true);
  expect(b.list()).toHaveLength(1);
  b.undo();
  expect(b.list()).toHaveLength(2);
  expect(b.linkList()).toHaveLength(1);
});
it('does not change existing data on a malformed last operation',()=>{
  const b=new Board();
  prepare(b,[],add).commit();
  const id=b.list()[0].id;
  expect(()=>prepare(b,[id],[{op:'update_items',changes:[{id,text:'changed'}]},{op:'run'}])).toThrow();
  expect(b.get(id)?.text).toBe('Идея');
});
