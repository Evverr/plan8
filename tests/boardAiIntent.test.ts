import {expect,it} from 'vitest';
import {parseReply,systemPrompt} from '../server/ai/protocol';
import {renderFormulas} from '../src/ai/math';
import {guide} from '../server/ai/guide';
import {Board} from '../src/model/board';
import {prepare} from '../src/ai/actions';
import {selectionSnapshot} from '../src/ai/snapshot';
import type {Editor} from '../src/editor/editor';

const ask=(prompt:string,kind?:string)=>systemPrompt({prompt,board:{selected:!!kind,items:kind?[{kind,selected:true}]:[]}});
it.each([
  ['Добавь ещё строчку','table','extend_table'],
  ['Добавь столбец для проверки','kanban','add_stage'],
  ['Move the first task to Done','kanban','move_cards'],
  ['Перенеси финал на пятницу','timeline','schedule_tasks'],
  ['накинь еще пару веточек','mind','extend_mind'],
  ['Сделай таймлан на 2 недели',undefined,'"kind":"timeline"'],
  ['I need to see where orders get stuck',undefined,'Выбор формата'],
  ['Хочу разложить мысли по полочкам',undefined,'Выбор формата'],
  ['Show the checkout flow including failures',undefined,'Схемы и связи'],
  ['How do I set up voting?',undefined,'Как подсказать человеку'],
  ['I need a monthly budget for a bakery',undefined,'точка безубыточности'],
  ['Напиши формулу площади круга',undefined,'latex'],
  ['Сделай 3 копии с разными значками','instance','"vary":["face"]'],
])('covers %s',async (prompt,kind,detail)=>{
  expect(await ask(prompt,kind)).toContain(detail);
});
it('keeps proposals relevant for short replies, never splices object content into system instructions',async()=>{
  const history=[{role:'user',text:'Нужна помощь'},{role:'assistant',text:'Собрать график запуска на таймлайне? SECRET'}];
  const answer=await guide({history,prompt:'Да, давай',board:{items:[{text:'SECRET'}]}});
  expect(answer).toContain('"kind":"timeline"');
  expect(answer).not.toContain('SECRET');
  expect(await guide({history,prompt:'Как поменять цвет?' })).not.toContain('"kind":"timeline"');
});
it('keeps routine instructions compact and separates channel-specific material',async()=>{
  const simple=await ask('Сделай его синим','sticky');
  expect(simple.length).toBeLessThan(12500);
  expect(simple).not.toContain('"vary":["face"]');
  expect(simple).not.toContain('точка безубыточности');
  expect(simple).not.toContain('references/');
});
function snapshot(b:Board,ids:string[],prompt=''){
  const e={shown:()=>b.list(),board:b,selection:new Set(ids)} as Editor;
  return selectionSnapshot(e,{x:-1000,y:-1000},{x:3000,y:3000},prompt);
}
it('extends a native table, preserving existing cells, titles and formatting',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'table',title:'Расходы',rows:[['Имя','Цена'],['Чай',24]]}]}]).commit();
  const {id,cellFmt}=b.list().find(i=>i.type==='table')!;
  const before=b.get(id);
  const proposal=prepare(b,[id],[
    {op:'extend_table',id,columns:[['Валюта','руб.']]},
    {op:'extend_table',id,rows:[['Кофе',42,'руб.']]},
  ]);
  proposal.commit();
  expect(b.get(id)?.cells).toEqual(['Имя','Цена','Валюта','Чай','24','руб.','Кофе','42','руб.']);
  expect(b.get(id)?.cellFmt?.[1]).toEqual(cellFmt?.[1]);
  expect(b.list().filter(i=>i.type==='table')).toHaveLength(1);
  b.undo();
  expect(b.get(id)).toEqual(before);
  expect(()=>prepare(b,[id],[{op:'extend_table',id,rows:[['Partial']]}])).toThrow();
});
it('moves an existing task to a new native stage and reports its column',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'kanban',title:'Q',columns:[{title:'Queue',tasks:['First','Second']}]}]}]).commit();
  const f=b.list().find(i=>i.kb)!, [id,other]=f.members!;
  const change=[{op:'add_stage',id:f.id,title:'Test'},{op:'move_cards',id:f.id,column:1,ids:[id]}];
  prepare(b,[f.id,id,other],change).commit();
  const info=snapshot(b,[f.id]);
  expect(info.items.find(i=>i.id===id)).toMatchObject({column:1,container:f.id});
  expect(info.items.find(i=>i.id===other)).toMatchObject({column:0});
  expect(b.get(f.id)?.kb?.[1].n).toBe('Test');
  b.undo();
  expect(b.get(f.id)?.kb).toHaveLength(1);
  b.update(other,{lock:true});
  expect(()=>prepare(b,[f.id,id,other],change)).toThrow();
  expect(b.get(f.id)?.kb).toHaveLength(1);
});
it('moves and appends tasks by calendar day, retaining task identity and one undo',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'timeline',title:'T',start:'2027-01-01',tasks:[{text:'Draft',day:0,days:3}]}]}]).commit();
  const f=b.list().find(i=>i.tl)!,id=f.members![0];
  const change=[{op:'schedule_tasks',id:f.id,tasks:[{id,day:6,days:2},{text:'Review',day:9,days:1}]}];
  prepare(b,[f.id,id],change).commit();
  const {items}=snapshot(b,[f.id]);
  expect(items.find(i=>i.id===id)).toMatchObject({day:6,days:2,container:f.id});
  expect(items.find(i=>i.text==='Review')).toMatchObject({day:9,days:1});
  expect(b.get(f.id)!.w).toBeGreaterThan(f.w);
  b.undo();
  expect(b.get(f.id)?.members).toEqual([id]);
  expect(()=>prepare(b,[f.id],change)).toThrow();
});
it('accepts one fenced response but rejects ambiguous or embedded requests',()=>{
  const answer={message:'Готово',operations:[{op:'add_items',items:[]}]};
  const encoded=JSON.stringify(answer);
  expect(parseReply('```json\n'+encoded+'\n```')).toEqual({message:answer.message,actions:answer.operations});
  expect(()=>parseReply('Example: '+encoded)).toThrow();
  expect(()=>parseReply(JSON.stringify({...answer,actions:[]}))).toThrow();
  expect(()=>parseReply(encoded+encoded)).toThrow();
});
it('validates inline object and connector properties before committing either',()=>{
  const b=new Board();
  const items=[{ref:'a',type:'rect',x:0,y:0,rad:16,shadow:true},{ref:'b',type:'sticky',x:360,y:0}];
  const add={op:'add_items',items};
  const link={from:'a',to:'b',dash:true,endTip:'bar',lw:3};
  expect(()=>prepare(b,[],[add,{op:'add_links',links:[{...link,host:'bad'}]}])).toThrow();
  expect(b.list()).toHaveLength(0);
  prepare(b,[],[add,{op:'add_links',links:[link]}]).commit();
  expect(b.list().find(i=>i.type==='rect')).toMatchObject({rad:16,shadow:true});
  expect(b.linkList()[0]).toMatchObject({dash:true,endTip:'bar',lw:3});
  b.undo();
  expect(b.list()).toHaveLength(0);
});
it('uses inclusive calendar dates across months, rejects invalid days and ambiguous spans',()=>{
  const b=new Board();
  const range={start:'2028-02-29',finish:'2028-03-02'};
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'timeline',title:'T',start:'2028-02-28',tasks:[{text:'Draft',...range}]}]}]).commit();
  const f=b.list().find(i=>i.tl)!,id=f.members![0];
  const task=()=>snapshot(b,[f.id]).items.find(i=>i.id===id);
  expect(task()).toMatchObject({day:1,days:3,taskStart:range.start,taskFinish:range.finish});
  const move=(values:object)=>prepare(b,[f.id,id],[{op:'schedule_tasks',id:f.id,tasks:[{...range,id,...values}]}]);
  expect(()=>move({start:'2028-02-30'})).toThrow();
  expect(()=>move({days:100})).toThrow();
  move({start:range.finish}).commit();
  expect(task()).toMatchObject({day:3,days:1});
  b.undo();
  expect(task()).toMatchObject({day:1,days:3});
});
it('prioritizes a named visible item without broadening an explicit selection',()=>{
  const b=new Board();
  for(let i=0;i<43;i++) b.add({id:String(i),type:'text',text:i===42?'Результаты опроса':'Note '+i,x:i*24,y:20,w:24,h:24,z:i});
  const ask='Покрась «Результаты опроса» в зелёный';
  const view=snapshot(b,[],ask);
  expect(view.partial).toBe(true);
  expect(view.items.length).toBeLessThanOrEqual(40);
  expect(view.items[0].id).toBe('42');
  expect(snapshot(b,['2'],ask).items.map(i=>i.id)).toEqual(['2']);
  b.update('42',{x:8000});
  expect(snapshot(b,[],ask).items.some(i=>i.id==='42')).toBe(false);
});
it('makes more of a selected long text available only on a content request',()=>{
  const b=new Board();
  const text='Тема встречи. '.repeat(70)+'Итог';
  b.add({id:'a',type:'text',text,x:10,y:10,w:500,h:500,z:1});
  expect(snapshot(b,['a'],'Перескажи текст').items[0]).toMatchObject({text,truncated:false});
  expect(snapshot(b,['a'],'Сделай красным').items[0].text).not.toContain('Итог');
  expect(snapshot(b,[],'Перескажи текст').items[0].text).not.toContain('Итог');
});
it('rejects unsafe notation before loading the formula renderer',async()=>{
  const signal=new AbortController().signal;
  await expect(renderFormulas([{op:'set_formula',latex:'\\href{https://example.org}{x}'}],signal)).rejects.toThrow();
  await expect(renderFormulas([{op:'add_items',items:[{type:'formula',latex:'\\frac'}]}],signal)).rejects.toThrow();
});

it('keeps an entire explicit selection and applies a large edit in one undo step',async()=>{
  const b=new Board();
  const ids=Array.from({length:320},(_,i)=>'target'+i);
  for(const [i,id] of [...ids,'other'].entries())
    b.add({id,type:'rect',x:i*24,y:0,w:20,h:20,z:i,text:'Тест '+i,color:'blue'});
  const board=snapshot(b,ids);
  expect(board.partial).toBe(false);
  expect(board.items.map(i=>i.id)).toEqual(ids);
  const actions=[{op:'apply',action:'add',ids:['$selection'],values:{x:10}}];
  const scope=board.items.map(i=>i.id);
  prepare(b,scope,actions).commit();
  expect(ids.every((id,i)=>b.get(id)?.x===i*24+10)).toBe(true);
  expect(b.get('other')?.x).toBe(320*24);
  b.undo();
  expect(ids.every((id,i)=>b.get(id)?.x===i*24)).toBe(true);
  const edits=ids.slice(0,75).map(id=>({op:'update_items',changes:[{id,text:'OK'}]}));
  await renderFormulas(edits,new AbortController().signal);
  prepare(b,scope,edits).commit();
  expect(b.get(ids[74])?.text).toBe('OK');
  b.update(ids[312],{lock:true});
  expect(()=>prepare(b,scope,actions)).toThrow();
  expect(b.get(ids[0])?.x).toBe(0);
});

it('keeps all members of an explicitly selected frame and more than 60 links',()=>{
  const b=new Board();
  const members=Array.from({length:81},(_,i)=>'member'+i);
  const ids:string[]=[];
  for(const [i,id] of members.entries()){
    b.add({id,type:'rect',x:i*30,y:0,w:20,h:20,z:i+1});
    if(i) {
      ids.push('link'+i);
      b.addLink({id:'link'+i,from:members[i-1],to:id,lw:1});
    }
  }
  b.add({id:'frame',type:'frame',x:0,y:0,w:2600,h:100,z:0,members});
  const frame=snapshot(b,['frame']);
  expect(frame.items.find(i=>i.id==='frame')?.members).toEqual(members);
  expect(frame.items).toHaveLength(82);
  expect(frame.links).toHaveLength(80);
  const links=snapshot(b,ids);
  expect(links.links.every(l=>l.selected)).toBe(true);
  expect(links.links).toHaveLength(80);
  const change=prepare(b,ids,[{op:'apply',action:'set',ids:['$selection'],values:{lw:4}}]);
  change.commit();
  expect(change.affected).toHaveLength(ids.length);
  expect(ids.every(id=>b.getLink(id)?.lw===4)).toBe(true);
});

it('omits the doodle catalogue for business statuses and preserves it for pictures',async()=>{
  const {boardAccess}=await import('../src/ai/boardScope');
  const b=new Board(),e={board:b,shown:()=>b.list(),selection:new Set()} as Editor;
  const choices=(q:string)=>selectionSnapshot(e,{x:0,y:0},{x:300,y:300},q,undefined,boardAccess(b,'chat',q)).choices;
  for(const prompt of ['У Паши заказ в работе','Что уже готово?','4 идеи на стикерах','Во сколько дедлайн?'])
    expect(choices(prompt).doodle).toBeUndefined();
  for(const prompt of ['Нужен дудл с котом','Вставь наклейку «Готово»','Добавь виноград'])
    expect(choices(prompt).doodle?.length).toBeGreaterThan(1);
});

it('keeps all editable subtasks in a small selected checklist',async()=>{
  const {boardAccess}=await import('../src/ai/boardScope');
  const b=new Board(),q='Добавь ещё один пункт';
  const subs=Array.from({length:15},(_,i)=>({t:'Проверка '+i,done:i%2===0}));
  b.add({id:'t',type:'task',text:'Задача',subs,w:230,h:55,x:0,y:0,z:1});
  const ed={board:b,shown:()=>b.list(),selection:new Set(['t'])} as Editor;
  const snap=selectionSnapshot(ed,{x:0,y:0},{x:300,y:300},q,undefined,boardAccess(b,'chat',q));
  expect(snap.items[0]).toMatchObject({subs,truncated:false});
});
