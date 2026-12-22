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

it('places a built-in doodle on an empty layer, confirms deletion and supports undo',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_doodles',items:[{doodle:'bright-01-grapes'}]}],'layer-2',{x:200,y:300}).commit();
  const [item]=b.list();
  expect(item).toMatchObject({type:'image',doodle:'bright-01-grapes',ly:'layer-2',x:136,y:236,w:128,h:128});
  const del=prepare(b,[item.id],[{op:'delete_items',ids:['$selection']}]);
  expect(()=>del.commit()).toThrow(/Подтверди/);
  del.commit(true);
  expect(b.list()).toHaveLength(0);
  b.undo();
  expect(b.get(item.id)?.doodle).toBe(item.doodle);
});

it('accepts any doodle but rejects unknown assets without partial changes',()=>{
  const b=new Board();
  expect(()=>prepare(b,[],[{op:'add_doodles',items:[{doodle:'any'},{doodle:'missing'}]}])).toThrow();
  expect(b.list()).toHaveLength(0);
  prepare(b,[],[{op:'add_doodles',items:[{doodle:'any'},{doodle:'any'}]}]).commit();
  const [a,c]=b.list();
  expect(a.doodle).toBeTruthy();
  expect(c.x).not.toBe(a.x);
});

it('creates three doodles and three native emojis on an empty layer in one undo',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_doodles',items:Array(3).fill({doodle:'any'})},
    {op:'add_items',items:Array(3).fill({type:'emoji',emoji:'any'})}],'layer-2').commit();
  const all=b.list();
  expect(all).toHaveLength(6);
  expect(all.every(i=>i.ly==='layer-2')).toBe(true);
  for(const key of ['emoji','doodle'] as const)
    expect(new Set(all.map(i=>i[key]).filter(Boolean)).size).toBe(3);
  for(const a of all)for(const b of all)if(a!==b)
    expect(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y).toBe(true);
  b.undo();
  expect(b.list()).toHaveLength(0);
});
it('creates editable objects, resolves references and rejects unknown assets atomically',()=>{
  const b=new Board();
  const items=[{type:'card',text:'План'},{type:'icon',ref:'a'},{type:'emoji',ref:'b'},
    {type:'code',text:'let x=1'},{type:'form'},{type:'pad'},{type:'polygon',shape:'cloud'},
    {type:'ink',points:[[0,0],[50,40]]}];
  expect(()=>prepare(b,[],[{op:'add_items',items:[...items,{type:'emoji',emoji:'invalid-id'}]}])).toThrow();
  expect(b.list()).toHaveLength(0);
  prepare(b,[],[{op:'add_items',items},{op:'add_links',links:[{from:'a',to:'b'}]}]).commit();
  expect(b.linkList()).toHaveLength(1);
  expect(b.list().some(i=>i.host&&i.text==='План')).toBe(true);
  expect(b.list().some(i=>i.shape==='cloud')).toBe(true);
});

it('executes the mixed creation example shipped to the assistant',async()=>{
  const {systemPrompt,parseReply}=await import('../server/ai/protocol');
  const prompt=await systemPrompt({prompt:'3 doodles and 3 emoji',board:{items:[]}});
  const example=prompt.match(/`(\[\{"op":"add_items","items":\[\{"type":"doodle".*?\]\}\])`/)![1];
  const reply=parseReply(JSON.stringify({message:'OK',operations:example}));
  const b=new Board();
  prepare(b,[],reply.actions).commit();
  expect(b.list().filter(i=>i.type==='emoji')).toHaveLength(3);
  expect(b.list().filter(i=>i.doodle)).toHaveLength(3);
});
it('groups, builds a master and attaches an undoable comment using temporary references',()=>{
  const b=new Board();
  prepare(b,[],[add[0],{op:'group_items',ids:['a','b']},{op:'make_component',ids:['a','b'],ref:'master'},
    {op:'add_comment',on:'master',text:'Review'}]).commit();
  expect(b.list().find(i=>i.comp)?.members).toHaveLength(2);
  expect(b.list().filter(i=>i.gp)).toHaveLength(2);
  expect(b.doc.getMap('comments').size).toBe(1);
  b.undo();
  expect(b.doc.getMap('comments').size).toBe(0);
});

it('moves an explicit diagram together off an occupied area and selects its new objects',()=>{
  const b=new Board();
  b.add({id:'old',type:'frame',x:-50,y:-50,w:500,h:300,z:1});
  const p=prepare(b,[],add);
  p.commit();
  const made=b.list().filter(i=>i.id!=='old');
  expect(new Set(p.selection)).toEqual(new Set(made.map(i=>i.id)));
  expect(made[1].x-made[0].x).toBe(220);
  expect(made[1].y).toBe(made[0].y);
  for(const i of made) expect(i.x>=450||i.x+i.w<=-50||i.y>=250||i.y+i.h<=-50).toBe(true);
  expect(b.get('old')?.x).toBe(-50);
});
it('selects the card as one object and keeps explicit copies clear of their source',()=>{
  const b=new Board();
  const p=prepare(b,[],[{op:'add_items',items:[{type:'card',x:0,y:0}]}]);
  p.commit();
  expect(p.selection).toHaveLength(1);
  const q=prepare(b,p.selection,[{op:'duplicate_items',ids:['$selection'],count:1,x:0,y:0}]);
  q.commit();
  const i=b.get(q.selection[0])!;
  expect(Math.abs(i.x)>=i.w||Math.abs(i.y)>=i.h).toBe(true);
});

it('keeps a new component together during the final placement check',()=>{
  const b=new Board();
  const p=prepare(b,[],[add[0],{op:'make_component',ids:['a','b'],ref:'master'},
    {op:'update_items',changes:[{id:'a',text:'Updated'}]}]);
  p.commit();
  expect(p.selection).toHaveLength(1);
  const frame=b.get(p.selection[0])!;
  expect(frame.comp).toBe(true);
  for(const id of frame.members!){
    const i=b.get(id)!;
    expect(i.x>=frame.x&&i.y>=frame.y&&i.x+i.w<=frame.x+frame.w&&i.y+i.h<=frame.y+frame.h).toBe(true);
  }
});

it('accepts echoed metadata only for the same kind and actual type',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'document',title:'Памятка',text:'Открыть дверь'}]}]).commit();
  const doc=b.list().find(i=>i.type==='page')!;
  const edit=(extra:object)=>prepare(b,[doc.id],[{op:'update_items',changes:[{id:doc.id,text:'Сверить кассу. Открыть дверь',...extra}]}]);
  for(const data of [{kind:'table'},{kind:'document',type:'task'},{kind:'document',selected:true}]){
    expect(()=>edit(data)).toThrow();
    expect(b.get(doc.id)).toEqual(doc);
  }
  edit({kind:'document',type:'page'}).commit();
  expect(b.get(doc.id)).toMatchObject({type:'page',text:'Сверить кассу. Открыть дверь'});
  b.undo();
  expect(b.get(doc.id)).toEqual(doc);
});

it('shows a new checklist as one native task, carries ticks across edits and undoes them',async()=>{
  const {toggleSub}=await import('../src/model/task');
  const b=new Board();
  const subs=[{t:'Паспорт',done:true},{t:'Зарядка',done:false}];
  prepare(b,[],[{op:'add_items',items:[{type:'task',text:'Сборы',subs}]}],undefined,undefined,[],undefined,{checklists:true}).commit();
  const item=b.list()[0];
  expect(item).toMatchObject({type:'task',tv:'full',tsb:true,subs});
  const updated=[...subs,{t:'Переходник',done:false}];
  prepare(b,[item.id],[{op:'update_items',changes:[{id:item.id,kind:'task',subs:updated}]}],
    undefined,undefined,[item.id],undefined,{checklists:true}).commit();
  expect(b.get(item.id)!.h).toBeGreaterThan(item.h);
  expect(b.get(item.id)?.subs).toEqual(updated);
  b.undo();
  expect(b.get(item.id)?.subs).toEqual(subs);
  toggleSub(b,b.get(item.id)!,1);
  expect(b.get(item.id)?.subs?.every(s=>s.done)).toBe(true);
});
