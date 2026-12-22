import {expect,it} from 'vitest';
import {Board} from '../src/model/board';
import {prepare} from '../src/ai/actions';
import {selectionSnapshot} from '../src/ai/snapshot';
import {boardAccess,rememberCreated} from '../src/ai/boardScope';
import {mindLinkId} from '../src/model/mindLinks';
import {withHistory} from '../src/labs/objectMemory';
import type {Editor} from '../src/editor/editor';

function sample(){
  const b=new Board();
  for(const [id,parent,x,y] of [['r',undefined,300,200],['a','r',500,100],['a1','a',700,100],
    ['b','r',100,200],['c','r',500,300],['other',undefined,2100,230]] as const)
    b.add({id,parent,x,y,w:100,h:40,z:1,type:'mind',text:id,fc:'green'});
  b.add({id:'s',x:800.5,y:520.5,w:100,h:100,z:2,type:'sticky',text:'Смета'});
  return b;
}
const move=(parent:string,...ids:string[])=>({op:'reparent_mind',ids,parent});
const run=(b:Board,actions:unknown,scope=b.list().map(i=>i.id))=>
  prepare(b,scope,actions,undefined,undefined,scope,undefined,{reparentMind:true});
it('moves actual branches with descendants, opens the target and undoes the entire reply',()=>{
  const b=sample();
  b.update('b',{collapsed:true});
  const before=b.list();
  const plan=run(b,[move('b','a','c')],['a','b','c']);
  expect(b.list()).toEqual(before);
  expect(plan.removed).toBe(0);
  plan.commit();
  expect(b.list().map(i=>i.id)).toEqual(before.map(i=>i.id));
  expect(b.get('a')).toMatchObject({parent:'b',text:'a',fc:'green'});
  expect(b.get('c')?.parent).toBe('b');
  expect(b.get('a1')?.parent).toBe('a');
  expect(b.get('a1')!.x).toBeLessThan(b.get('a')!.x);
  expect(b.get('b')?.collapsed).toBeFalsy();
  expect(b.getLink(mindLinkId('a'))?.from).toBe('b');
  expect(b.get('s')).toEqual(before.find(i=>i.id==='s'));
  b.undo();
  expect(b.list()).toEqual(before);
  b.redo();
  expect(b.get('a')?.parent).toBe('b');
});
it('moves several groups at once and preserves external connections and metadata',()=>{
  const b=sample();
  b.addLink({id:'external',from:'a',to:'s',color:'red'});
  b.update('a',{desc:'важно'});
  const before=b.list();
  run(b,[move('b','a'),move('c','a1')]).commit();
  expect(b.get('a1')?.parent).toBe('c');
  expect(b.get('a')).toMatchObject({parent:'b',desc:'важно'});
  expect(b.getLink('external')).toMatchObject({from:'a',to:'s'});
  b.undo();
  expect(b.list()).toEqual(before);
});
it.each([
  [move('a','a')],[move('a1','a')],[move('a','r')],[move('other','a')],[move('a','s')],
  [move('s','a')],[move('b','a','a1')],[move('b','a'),move('a','b')],[move('b','a'),move('c','a')],
  [move('b','a'),move('missing','c')],
])('rejects invalid trees, including cycles and ambiguous parent assignments %#',(...actions)=>{
  const b=sample(),before=b.list();
  expect(()=>run(b,actions)).toThrow();
  expect(b.list()).toEqual(before);
});
it('checks the current scope, descendants, and host-provided rights',()=>{
  const b=sample(),cmd=[move('b','a')];
  expect(()=>run(b,cmd,['a'])).toThrow();
  expect(()=>prepare(b,['a','b'],cmd)).toThrow();
  b.update('a1',{lock:true});
  expect(()=>run(b,cmd)).toThrow();
  expect(b.get('a')?.parent).toBe('r');
});
it('uses an explicit lock or unlock turn and never mixes it with a delete',()=>{
  const b=sample(),scope=['s'];
  const op=(locked:boolean)=>({op:'set_lock',locked,ids:scope});
  const stage=(q:string,actions:unknown[])=>prepare(b,scope,actions,undefined,undefined,scope,undefined,boardAccess(b,'key',q).features);
  stage('заблокируй стикер',[op(true)]).commit();
  expect(b.get('s')?.lock).toBe(true);
  for(const q of ['не разблокируй','как разблокировать?','запиши: разблокируй','сделай красиво'])
    expect(()=>stage(q,[op(false)])).toThrow();
  expect(()=>stage('разблокируй',[op(false),{op:'delete_items',ids:scope}])).toThrow();
  stage('разблокируй его',[op(false)]).commit();
  expect(b.get('s')?.lock).toBeUndefined();
  b.undo();
  expect(b.get('s')?.lock).toBe(true);
});
const snapshot=(b:Board,ids:string[],q:string,access=true,key='k')=>{
  const ed={board:b,shown:()=>b.list(),selection:new Set(ids)} as Editor;
  return selectionSnapshot(ed,{x:0,y:0},{x:650,y:420},q,undefined,access?boardAccess(b,key,q):undefined);
};
it('looks up the rest of the map while retaining exactly one selected node',()=>{
  const b=sample(),q='Переподчини выделенную ветку';
  const snap=snapshot(b,['a'],q);
  expect(snap.items.filter(i=>i.selected).map(i=>i.id)).toEqual(['a']);
  expect(snap.items.map(i=>i.id).sort()).toEqual(['a','a1','b','c','r']);
  expect(snapshot(b,['a'],q,false).items.map(i=>i.id)).toEqual(['a','a1']);
  expect(snapshot(b,['a'],'Увеличь ширину').items.map(i=>i.id)).toEqual(['a','a1']);
});
it('makes the previous AI output addressable across popups without crossing profile or board',()=>{
  const b=sample(),q='Добавь сюда все названия, которые ты только что создал';
  rememberCreated(b,'k',['s']);
  expect(snapshot(b,['a'],q).createdIds).toEqual(['s']);
  expect(snapshot(b,['a'],q,true,'other').missingCreated).toBe(true);
  expect(snapshot(sample(),['a'],q).missingCreated).toBe(true);
  b.remove(['s']);
  expect(snapshot(b,['a'],q).missingCreated).toBe(true);
});
it('supports a board-wide request beyond the viewport but marks a cropped sample',()=>{
  const b=sample(),q='Найди все стикеры на всей доске';
  for(let i=0;i<95;i++) b.add({...b.get('s')!,id:'s'+i});
  const snap=snapshot(b,[],q);
  expect(snap.items.filter(i=>i.type==='sticky')).toHaveLength(96);
  expect(snap.partial).toBe(false);
  expect(withHistory({board:snap,prompt:q},{summary:'',messages:[]},false).board).toBe(snap);
  expect(snapshot(b,[],q,false).items.some(i=>i.type==='sticky')).toBe(false);
  for(let i=95;i<350;i++) b.add({...b.get('s')!,id:'s'+i});
  expect(snapshot(b,[],q).partial).toBe(true);
});
it('keeps the fiftieth note out of group edits unless the whole board is requested',()=>{
 const b=new Board();
 const ids=Array.from({length:50},(_,i)=>'i'+i);
 for(const id of ids) b.add({id,type:'sticky',text:'Заметка '+id,x:0,y:0,w:160,h:160,z:0});
 const picked=ids.slice(1);
 expect(snapshot(b,picked,'Покрась все стикеры в зелёный').items).toHaveLength(49);
 const wide=snapshot(b,picked,'Покрась все стикеры на всей доске в зелёный');
 expect(wide.items).toHaveLength(50);
 expect(wide.items.filter(i=>i.selected)).toHaveLength(49);
});

it('keeps unrelated notes out of board disclaimers and payment confirmations',()=>{
  const b=sample();
  rememberCreated(b,'k',['s']);
  for(const prompt of ['А что готово? Ничего на доске не меняй','Кто без оплаты? На доске ничего не меняй',
    'Не меняй ничего на доске','Лена только что еще 500 перевела, поправь',"Don't change anything on the board"]){
    expect(snapshot(b,['b'],prompt).items.some(i=>i.id==='s')).toBe(false);
  }
  expect(snapshot(b,['b'],'Найди на всей доске все стикеры, ничего на доске не меняй').items.some(i=>i.id==='s')).toBe(true);
});

it('describes only selected cards and permits moving them without granting edits to the board or siblings',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'kanban',title:'Ателье',columns:[
    {title:'В работе',tasks:['Юбка','Секретный заказ']},{title:'Выдать',tasks:['Брюки']},
  ]}]}]).commit();
  const parent=b.list().find(i=>i.kb)!;
  const [one,other,ready]=parent.members!;
  const ids=[one,ready];
  const read=()=>snapshot(b,ids,'Какие выделенные заказы готовы?');
  const snap=read();
  expect(snap.items.map(i=>i.id).sort()).toEqual([...ids].sort());
  expect(JSON.stringify(snap)).not.toContain('Секретный заказ');
  expect(snap.features?.cardBoards).toEqual([{id:parent.id,stages:['В работе','Выдать']}]);
  expect(snap.items.find(i=>i.id===one)).toMatchObject({container:parent.id,column:0});
  expect(snap.items.find(i=>i.id===ready)?.column).toBe(1);
  const apply=(...ops:unknown[])=>prepare(b,ids,ops,undefined,undefined,ids,undefined,snap.features);
  const move={op:'move_cards',id:parent.id,ids:[one],column:1};
  expect(()=>prepare(b,ids,[move])).toThrow();
  expect(()=>apply({...move,ids:[other]})).toThrow();
  expect(()=>apply(move,{op:'update_items',changes:[{id:other,text:'Чужое'}]})).toThrow();
  expect(()=>apply({op:'delete_items',ids:[parent.id]})).toThrow();
  expect(()=>apply({...move,id:'unknown'})).toThrow();
  expect(()=>apply({...move,id:undefined,ids:[other]})).toThrow();
  apply({...move,id:undefined}).commit();
  expect(read().items.find(i=>i.id===one)?.column).toBe(1);
  b.undo();
  apply(move).commit();
  expect(read().items.find(i=>i.id===one)?.column).toBe(1);
  expect(b.get(other)?.text).toBe('Секретный заказ');
  b.undo();
  expect(read().items.find(i=>i.id===one)?.column).toBe(0);
  b.update(other,{lock:true});
  expect(()=>apply(move)).toThrow();
});
