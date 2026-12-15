import {expect,it} from 'vitest';
import {prepare} from '../src/ai/actions';
import {capabilities} from '../src/ai/apply';
import {systemPrompt} from '../server/ai/protocol';
import {Board} from '../src/model/board';
import {syncOps} from '../src/model/components';

const selection=['$selection'],result=['$result'];
const unpack={op:'apply',action:'unpack',ids:selection};
function example(){
  const b=new Board();
  for(const [k,id] of ['a','b','c'].entries())
    b.add({id,type:k===2?'rect':'sticky',text:id,x:20+k*80,y:20,w:60,h:60,z:k+1,color:'blue'});
  b.addLink({id:'ab',from:'a',to:'b',heads:'both',lw:2});
  b.add({id:'master',type:'frame',comp:true,members:['a','b','c'],x:0,y:0,w:260,h:100,z:0});
  for(const [k,id] of ['one','two'].entries())
    b.add({id,type:'frame',inst:'master',members:[],x:300+k*300,y:100,w:260,h:100,z:k+4});
  b.sync(syncOps(b.list(),b.linkList()));
  b.update('one~a',{text:'Edited'});
  return b;
}

it('detaches in place, filters the result, keeps internal links, and undoes the entire request',()=>{
  const b=example(),original=b.get('one~a')!,other=b.get('two~a'),line=b.getLink('one~ab');
  expect(line).toBeDefined();
  const proposal=prepare(b,['one'],[unpack,{op:'apply',action:'set',ids:result,where:{kind:'sticky'},values:{color:'green'}}]);
  expect(proposal.selection.sort()).toEqual(['one~a','one~b','one~c']);
  expect(proposal.unpackOnly).toBe(true);
  expect(()=>proposal.commit()).toThrow();
  expect(b.get('one')).toBeDefined();
  proposal.commit(true);
  b.sync(syncOps(b.list(),b.linkList()));
  expect(b.get('one')).toBeUndefined();
  expect(b.get('one~a')).toMatchObject({x:original.x,y:original.y,w:original.w,h:original.h,text:'Edited',color:'green'});
  for(const k of ['host','from','localGeometry','ovr']) expect(b.get('one~a')).not.toHaveProperty(k);
  expect(b.get('one~c')?.color).toBe('blue');
  expect(b.get('two~a')).toEqual(other);
  expect(b.get('a')?.text).toBe('a');
  expect(b.getLink('one~ab')).toEqual(line);
  b.undo();
  expect(b.get('one')?.inst).toBe('master');
  expect(b.get('one~a')).toEqual(original);
});

it('checks external links in the deletion warning and rejects locked, foreign and invalid targets atomically',()=>{
  const b=example();
  b.addLink({id:'edge',from:'one',to:'two'});
  const p=prepare(b,['one'],[unpack]);
  expect(p.removed).toBe(2);
  expect(p.unpackOnly).toBe(false);
  expect(()=>p.commit()).toThrow();
  for(const bad of [{action:'copy',source:'two',fields:['text']},{action:'set',values:{host:'two'}},
      {action:'set',values:{w:-1}},{action:'constructor'},{action:'set',values:{lock:false}}]){
    expect(()=>prepare(b,['one'],[unpack,{op:'apply',ids:result,...bad}])).toThrow();
    expect(b.get('one~a')?.host).toBe('one');
  }
  expect(()=>prepare(b,['master'],[unpack])).toThrow();
  b.update('one~a',{lock:true});
  expect(()=>prepare(b,['one'],[unpack])).toThrow();
  expect(b.getLink('edge')).toBeDefined();
});

it('chains relative transforms, style transfer, grouping and frame operations on existing items',()=>{
  const b=new Board();
  for(const [i,id] of ['a','b','other'].entries())
    b.add({id,type:'rect',x:i*100,y:10,w:50,h:40,z:i,color:i?'blue':'green',rad:9});
  const ids=['a','b'];
  prepare(b,ids,[
    {op:'apply',action:'copy',source:'a',ids:['b'],fields:['color','rad']},
    {op:'apply',action:'add',ids:selection,values:{x:20,rot:10}},
    {op:'apply',action:'multiply',ids:result,values:{w:1.5}},
    {op:'apply',action:'front',ids:result},
    {op:'group_items',ids:result},
  ]).commit();
  expect(b.get('b')).toMatchObject({w:75,rot:10,x:120,color:'green'});
  expect(b.get('a')?.z).toBeGreaterThan(b.get('other')!.z);
  expect(b.get('a')?.gp).toHaveLength(1);
  prepare(b,ids,[unpack,{op:'frame_items',ids:result,text:'Together'}]).commit();
  expect(b.get('a')?.gp).toBeUndefined();
  const frame=b.list().find(i=>i.type==='frame')!;
  expect(frame.members).toEqual(ids);
  prepare(b,[frame.id],[unpack,{op:'arrange_items',ids:result,layout:'row',gap:10}]).commit(true);
  expect(b.get('b')?.x).toBe(b.get('a')!.x+85);
  expect(b.get('other')?.x).toBe(200);
});

it('edits matching parts inside new copies without detaching or changing other copies',()=>{
  const b=example();
  prepare(b,['master'],[{op:'duplicate_items',ids:selection,count:2},
    {op:'apply',ids:result,inside:true,where:{kind:'rect'},action:'set',values:{shadow:true,shadowOpacity:.2}}]).commit();
  b.sync(syncOps(b.list(),b.linkList()));
  const changed=b.list().filter(i=>i.shadow);
  expect(changed).toHaveLength(2);
  expect(changed.every(i=>i.type==='rect'&&i.shadowOpacity===.2&&!!i.host&&b.get(i.host)?.inst==='master')).toBe(true);
  expect(b.get('one~c')?.shadow).toBeUndefined();
  expect(b.get('c')?.shadow).toBeUndefined();
  expect(()=>prepare(b,['two'],[{op:'apply',ids:selection,inside:true,action:'set',values:{color:'green'}}])).toThrow();
});

it('applies the live property catalogue to copies and connectors',async()=>{
  const b=example();
  prepare(b,['a'],[{op:'duplicate_items',ids:selection,count:2},
    {op:'apply',ids:result,action:'set',values:{color:'green'}}]).commit();
  expect(b.list().filter(i=>i.color==='green')).toHaveLength(2);
  expect(b.get('a')?.color).toBe('blue');
  prepare(b,['ab'],[{op:'apply',ids:selection,action:'set',values:{endTip:'ring',tipScale:150}}]).commit();
  expect(b.getLink('ab')).toMatchObject({endTip:'ring',tipScale:150});
  expect(capabilities.links).toContain('tipScale');
  expect(capabilities.items).not.toContain('host');
  expect(capabilities.actions).toHaveProperty('unpack');
  for(const lang of ['en','ru']){
    const prompt=await systemPrompt({lang,prompt:'detach instance'});
    expect(prompt).toContain('board.capabilities');
    expect(prompt).toContain('"action":"unpack"');
    expect(prompt).toContain('$result');
  }
});
