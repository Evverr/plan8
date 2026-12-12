import {it,expect} from 'vitest';
import {Board} from '../src/model/board';
import {syncOps} from '../src/model/components';
import {prepare} from '../src/ai/actions';
import {EMOJI} from '../src/emoji/emoji';

function sample(){
  const b=new Board();
  b.add({id:'face',type:'emoji',emoji:EMOJI[0].id,x:0,y:0,w:48,h:48,z:1});
  return b;
}

it('creates ten distinct native emoji and undoes the batch',()=>{
  const b=sample();
  prepare(b,['face'],[{op:'duplicate_items',ids:['face'],count:10,vary:['face']}]).commit();
  expect(new Set(b.list().map(i=>i.emoji)).size).toBe(11);
  expect(b.list().every(i=>i.type==='emoji')).toBe(true);
  b.undo();
  expect(b.list().map(i=>i.id)).toEqual(['face']);
});

it('makes five linked instances with independent flag replacements and text overrides',()=>{
  const b=sample();
  b.add({id:'label',type:'text',text:'Original',x:0,y:50,w:90,h:30,z:2});
  b.add({id:'card',type:'frame',comp:true,members:['face','label'],x:0,y:0,w:100,h:100,z:0});
  const variants=Array.from({length:5},(_,i)=>[{id:'label',text:String(i),fs:20+i}]);
  prepare(b,['card'],[{op:'duplicate_items',ids:['card'],count:5,vary:['face'],variants}]).commit();
  b.sync(syncOps(b.list(),b.linkList()));
  const instances=b.list().filter(i=>i.inst==='card');
  expect(instances).toHaveLength(5);
  expect(new Set(instances.map(i=>b.get(i.id+'~face')?.emoji)).size).toBe(5);
  expect(instances.map(i=>b.get(i.id+'~label')?.text).sort()).toEqual(['0','1','2','3','4']);
  expect(b.get('label')?.text).toBe('Original');
  const id=instances[0].id;
  prepare(b,[id],[{op:'duplicate_items',ids:[id],variants:[[{id:id+'~label',text:'New'}]]}]).commit();
  b.sync(syncOps(b.list(),b.linkList()));
  expect(b.list().filter(i=>i.text==='New')).toHaveLength(1);
  const removal=prepare(b,[id],[{op:'delete_items',ids:[id]}]);
  expect(()=>removal.commit()).toThrow();
  removal.commit(true);
  expect(b.get(id+'~face')).toBeUndefined();
  expect(b.get('card')).toBeDefined();
  b.undo();
  expect(b.get(id+'~face')).toBeDefined();
});

it('copies a group with its internal link, rejects foreign and unsafe patches atomically',()=>{
  const b=sample();
  b.update('face',{gp:['g']});
  b.add({id:'box',type:'rect',x:80,y:0,w:60,h:60,z:2,gp:['g']});
  b.addLink({id:'line',from:'face',to:'box',dash:true});
  const copy={op:'duplicate_items',ids:['face','box'],variants:[[{id:'box',rad:12,fo:.4,sw:3}]]};
  prepare(b,['face','box'],[copy]).commit();
  const box=b.list().find(i=>i.rad===12)!;
  expect(box.gp).not.toEqual(['g']);
  expect(b.linkList().find(l=>l.to===box.id)?.dash).toBe(true);
  for(const bad of [{id:'box',host:'fake'},{id:'face',emoji:'missing'},{id:box.id,text:'foreign'}]){
    expect(()=>prepare(b,['face','box'],[copy,{op:'update_items',changes:[bad]}])).toThrow();
  }
  expect(b.list()).toHaveLength(4);
});


it('keeps individual titles, geometry and replacements after sync and master movement',()=>{
  const b=sample();
  b.add({id:'master',type:'frame',comp:true,members:['face'],x:0,y:0,w:150,h:120,z:0,text:'Master'});
  const p=prepare(b,['master','face'],[{op:'duplicate_items',ids:['$selection'],variants:[
    [{id:'master',text:'Local'},{id:'face',w:60,h:60,x:12,fo:.6,emoji:EMOJI[3].id}]
  ]}],undefined,undefined,['master']);
  p.commit();
  const id=p.copies[0];
  b.sync(syncOps(b.list(),b.linkList()));
  expect(b.get(id)?.text).toBe('Local');
  expect(b.get(id+'~face')).toMatchObject({x:b.get(id)!.x+12,w:60,h:60,fo:.6,emoji:EMOJI[3].id});
  b.update('face',{x:5});
  b.sync(syncOps(b.list(),b.linkList()));
  expect(b.get(id+'~face')?.x).toBe(b.get(id)!.x+17);
  expect(b.get('face')?.w).toBe(48);
});

it('deletes the last instance and stowed master only after confirmation and restores them',()=>{
  const b=sample();
  b.add({id:'master',type:'frame',comp:true,members:['face'],x:0,y:0,w:150,h:120,z:0,stowed:true});
  b.add({id:'i',type:'frame',inst:'master',x:200,y:0,w:150,h:120,z:2});
  b.sync(syncOps(b.list(),[]));
  const p=prepare(b,['i'],[{op:'delete_items',ids:['i']}]);
  expect(p.removedMasters).toBe(1);
  expect(()=>p.commit()).toThrow();
  p.commit(true);
  expect(b.list()).toHaveLength(0);
  b.undo();
  expect(b.get('i~face')?.host).toBe('i');
});

it('copies frame contents, edits a selected connector and protects locked children',()=>{
  const b=sample();
  b.add({id:'f',type:'frame',members:['face'],x:0,y:0,w:80,h:80,z:0});
  prepare(b,['f'],[{op:'duplicate_items',ids:['f']}]).commit();
  const f=b.list().find(i=>i.type==='frame'&&i.id!=='f')!;
  expect(f.members).toHaveLength(1);
  expect(f.members).not.toContain('face');
  b.addLink({id:'l',from:'face',to:f.members![0]});
  prepare(b,['l'],[{op:'update_items',changes:[{id:'l',style:'arc',lw:4,dash:true}]}]).commit();
  expect(b.getLink('l')).toMatchObject({style:'arc',lw:4,dash:true});
  b.update('face',{lock:true});
  expect(()=>prepare(b,['f'],[{op:'delete_items',ids:['f']}])).toThrow();
  expect(()=>prepare(b,['f'],[{op:'update_items',changes:[{id:'f',x:500}]}])).toThrow();
});

it('supplies the copy instructions to the assistant for a selected object',async()=>{
  const {systemPrompt}=await import('../server/ai/protocol');
  const prompt=await systemPrompt({prompt:'Ещё пять разных',board:{selected:true}});
  expect(prompt).toContain('"vary":["face"]');
  expect(prompt).toContain('variants');
});
