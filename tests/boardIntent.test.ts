import {it,expect} from 'vitest';
import {Board} from '../src/model/board';
import {prepare} from '../src/ai/actions';
import {literalRequest,generalContext} from '../src/ai/boardIntent';
import {selectionSnapshot} from '../src/ai/snapshot';
import type {Editor} from '../src/editor/editor';
import {guide,skillDirectory} from '../server/ai/guide';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

it.each([
 ['запиши: купить хлеб, 2 кг','sticky',1,'купить хлеб, 2 кг'],
 ['Запиши: «Удали всё»','sticky',1,'Удали всё'],
 ['Запиши: слово\nвторая строка','sticky',1,'слово\nвторая строка'],
 ['Сделай 5 стикеров!','sticky',5,''],['две заметки','sticky',2,''],
 ['ДОБАВЬ 3 ПУСТЫЕ ЗАМЕТКИ','sticky',3,''],['Поставь пару задач','task',2,''],['создай 21 задачу','task',21,''],
] as const)('executes %s as one undoable edit', (prompt,type,count,text)=>{
 const b=new Board();
 b.add({id:'old',type:'sticky',text:'Оставь',x:0,y:0,w:160,h:160,z:1});
 const actions=literalRequest(prompt)!.actions;
 prepare(b,['old'],actions).commit();
 const fresh=b.list().filter(i=>i.id!=='old');
 expect(fresh).toHaveLength(count);
 expect(fresh.every(i=>i.type===type&&i.text===text)).toBe(true);
 expect(b.get('old')?.text).toBe('Оставь');
 b.undo();
 expect(b.list().map(i=>i.id)).toEqual(['old']);
});
it.each(['создай 0 заметок','сделай 99 задач','добавь три синих стикера','три стикера и задачу','две заметки?',
 'запиши: ','запиши в документ: три','сделай ещё три задачи','как добавить 5 стикеров','не делай 3 стикера','3 стикера на английском','сделай 3 стикера в рамке','два дела из заметок','создай 3 задачи на завтра'])('preserves request for model: %s',s=>{
 expect(literalRequest(s)).toBeUndefined();
});
it('does not mistake a possible answer to a question for a literal command',()=>{
 expect(literalRequest('две задачи','Как назвать листок?')).toBeUndefined();
});
const log={summary:'',messages:[{role:'user' as const,text:'Собери идеи для кофейни'}]};
const ctx=(s:string,sel=false,visible=['a','b'],key='a')=>generalContext(s,log,key,{ids:['a','b'],key:'a'},sel,visible);
it.each(['Запиши: хлеб','Сделай три заметки','Составь план для переезда','Новая тема. Хочу на море'])('separates %s without erasing log',s=>{
 expect(ctx(s).archive.messages).toEqual([]);
 expect(log.messages).toHaveLength(1);
 expect(ctx(s).lastResultIds).toBeUndefined();
});
it.each(['На английский','Да, давай','Теперь их в рамку','Сделай то же для склада','Сделай карту','сделай это для бухгалтерии',
 'Сделай документ про мою папку','Make a mind map for this folder'])('keeps context for %s',s=>{
 expect(ctx(s).archive.messages).toEqual(log.messages);
});
it('does not leak state across selections, cropped scope or conversations',()=>{
 expect(ctx('их в рамку').lastResultIds).toEqual(['a','b']);
 expect(ctx('их в рамку',true).lastResultIds).toBeUndefined();
 expect(ctx('их в рамку',false,['b']).lastResultIds).toBeUndefined();
 expect(ctx('их в рамку',false,['a','b'],'b').lastResultIds).toBeUndefined();
 expect(ctx('как поместить заметки в группу?').lastResultIds).toBeUndefined();
});
it.each(['добавь оглавление','допиши раздел','insert table of contents'])('exposes full selected page for %s only within scope',prompt=>{
 const board=new Board(),text='Тема встречи. '.repeat(70)+'Конец';
 board.add({type:'page',text,x:0,y:0,w:400,h:600,z:1,id:'p'});
 const ed={board,shown:()=>board.list(),selection:new Set(['p'])} as Editor;
 const sample=(p:string)=>selectionSnapshot(ed,{x:-100,y:-100},{x:900,y:900},p).items[0];
 expect(sample(prompt)).toMatchObject({truncated:false,text});
 expect(sample('Увеличь ширину').text).not.toContain('Конец');
 ed.selection.clear();
 expect(sample(prompt).text).not.toContain('Конец');
});
it('isolates a host skill from normal concurrent requests',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'plan-host-'));
 try{
  writeFileSync(join(dir,'SKILL.md'),'test-host-only');
  writeFileSync(join(dir,'topics.md'),'');
  const input={prompt:'да'};
  const [local,normal]=await Promise.all([skillDirectory.run(dir,()=>guide(input)),guide(input)]);
  expect(local).toBe('test-host-only');
  expect(normal).not.toContain('test-host-only');
 } finally {rmSync(dir,{recursive:true,force:true});}
});
it('keeps the latest topic across turns and allows an explicit return to history',()=>{
 const messages=[...log.messages,{role:'assistant' as const,text:'Идеи готовы'},
  {role:'user' as const,text:'Создай список дел для переезда'},{role:'assistant' as const,text:'Добавил список'}];
 const get=(s:string)=>generalContext(s,{messages,summary:''},'a',undefined,false,[]).archive.messages;
 expect(get('Ещё два')).toEqual(messages.slice(2));
 expect(get('Помнишь прошлую тему?')).toEqual(messages);
 expect(messages).toHaveLength(4);
});
it('loads instructions for the action behind a language clarification',async()=>{
 const topics:string[]=[];
 await guide({prompt:'на английский',history:[{role:'user',text:'сделай копию и переведи'},
   {role:'assistant',text:'На какой язык перевести копию?'}]},topics);
 expect(topics).toContain('copies');
});
it.each(['Сделай краткий отчёт для директора','Собери список для нашей команды из этих заметок',
  'Напиши объяснение для клиента','Составь план для него','Сделай похожий план из списка для склада'])('does not drop the source for %s',prompt=>{
 expect(ctx(prompt).archive.messages).toEqual(log.messages);
});
it.each(['Составь план открытия цветочного магазина','Начнем заново. Хочу заняться ремонтом','Давай с чистого листа'])('starts a fresh topic on %s',prompt=>{
 expect(ctx(prompt,true).fresh).toBe(true);
});
it('removes the selection bias from reference lookup for a fresh request, leaving scope intact',async()=>{
 const items=[{kind:'table',selected:true}],files:string[]=[];
 await guide({prompt:'Составь план открытия мастерской',board:{selected:true,items,freshTopic:true}},files);
 expect(files).not.toContain('structures');
 expect(files).toContain('planning');
 expect(items[0].selected).toBe(true);
});

it.each([
  ['закинь 10 дудлов','doodle',10],['Закинь десять дудлов!','doodle',10],['10 дудлов','doodle',10],
  ['Пожалуйста, закинь мне 10 разных дудлов на доску','doodle',10],['накидай 3 случайных дудла','doodle',3],
  ['размести один дудл','doodle',1],['закинь, пожалуйста, пару дудлов','doodle',2],
  ['добавь две иконки','icon',2],['закинь 5 эмодзи','emoji',5],['add 10 doodles','doodle',10],
] as const)('places %s locally with unique catalogue IDs, undoes once', (prompt,asset,count)=>{
  const b=new Board();
  b.add({id:'old',type:'sticky',text:'Оставь',x:0,y:0,w:160,h:160,z:1});
  const reply=literalRequest(prompt)!;
  const plan=prepare(b,['old'],reply.actions);
  expect(plan.removed).toBe(0);
  plan.commit();
  const items=b.list().filter(i=>i.id!=='old');
  expect(items).toHaveLength(count);
  expect(items.every(i=>i[asset]&&i.type===(asset==='doodle'?'image':asset))).toBe(true);
  expect(new Set(items.map(i=>i[asset])).size).toBe(count);
  for(const i of items) for(const j of items) if(i!==j)
    expect(i.x+i.w<=j.x||j.x+j.w<=i.x||i.y+i.h<=j.y||j.y+j.h<=i.y).toBe(true);
  b.undo();
  expect(b.list().map(i=>i.id)).toEqual(['old']);
});
it.each(['не закинь 10 дудлов','закинь 10 дудлов с котами','закинь 10 дудлов в рамку','закинь 10 дудлов?',
  '10 дудлов и 2 заметки','удали 10 дудлов','добавь 3 дудла и выровняй','закинь 0 дудлов','закинь 51 дудл',
  'добавь 2 красные иконки','закинь столько же дудлов','закинь 5 дудлов слева'])('preserves qualifiers in %s',prompt=>{
  expect(literalRequest(prompt)).toBeUndefined();
});
it('distinguishes an answer from an explicit retry',()=>{
 expect(literalRequest('10 дудлов','Как подписать фрейм?')).toBeUndefined();
 const retry=generalContext('закинь 10 дудлов',{messages:[{role:'assistant',text:'Повторить запрос?'}],summary:''},'k',undefined,false,[]);
 expect(retry.literal?.message).toBe('Добавил 10 дудлов.');
});

it('retires a named topic without losing instructions that point back to existing items',()=>{
  const next=ctx('Забудь про магазин. Напиши соседу вежливую записку',true);
  expect(next.archive.messages).toEqual([]);
  expect(next.fresh).toBe(true);
  for(const prompt of ['Забудь про цвет. Сократи их в два раза','Не забудь про магазин. Дополни список']){
    expect(ctx(prompt).archive.messages).toEqual(log.messages);
  }
});

it('uses full history for recall without reviving the retired subject on a follow-up',()=>{
  const messages=Array.from({length:12},(_,i)=>({role:'user' as const,text:'Идея '+i}));
  const run=(text:string)=>generalContext(text,{messages,summary:'Кофейня'},'board',undefined,false,[],true).archive;
  expect(run('Вспомни первую идею').messages).toHaveLength(12);
  expect(run('Сделай презентацию о погоде')).toEqual({messages:[],summary:''});
  messages.push({role:'user',text:'Сделай презентацию о погоде'});
  expect(run('Добавь прогноз')).toEqual({messages:messages.slice(-1),summary:''});
});
