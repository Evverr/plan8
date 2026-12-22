import {expect,it} from 'vitest';
import {guide} from '../server/ai/guide';
import {prepare} from '../src/ai/actions';
import {selectionSnapshot} from '../src/ai/snapshot';
import type {Editor} from '../src/editor/editor';
import {Board} from '../src/model/board';
import {displayedMindFill} from '../src/model/mind';

it.each([
  ['Хочу понять, где застревают заказы','Выбор формата по следующему действию'],
  ['Разложи ремонт по неделям','"kind":"timeline"'],
  ['Покажи процесс согласования с развилкой','Схемы и связи'],
  ['Как включить голосование?','Как подсказать человеку'],
  ['Сравни варианты аренды','"kind":"table"'],
  ['Приведи выделенное в порядок','Продолжение работы'],
  ['Запиши на стикер','Короткие поручения'],
  ['Объедини их в рамку','Объединение и рамки'],
  ['Добавь оглавление','Документы и продолжение текста'],
  ['Кто ещё не оплатил заказ?','Просьбы на работе'],
  ['Ещё парочку','Короткие реплики'],
])('routes %s',async (prompt,expected)=>{
  expect(await guide({prompt})).toContain(expected);
});

it.each([
  ['Сделай чеклист','task'],
  ['Создай документ','page'],
  ['В рамку','frame'],
])('can run the first example for %s without special permissions',async(prompt,type)=>{
  const docs=await guide({prompt});
  const example=docs.match(/^`(\[.*\])`$/m);
  expect(example).not.toBeNull();
  const b=new Board();
  prepare(b,[],JSON.parse(example![1])).commit();
  const item=b.list().find(i=>i.type===type);
  expect(item).toBeDefined();
  if(type==='task') expect(item?.subs).toHaveLength(2);
  if(type==='page') expect(item?.text).toContain('Обсуждение');
  if(type==='frame') expect(b.list().filter(i=>i.type==='sticky')).toHaveLength(2);
});

it.each([
  ['Перенеси все оплаченные заказы в Готово','kanban','"op":"move_cards"'],
  ['Сдвинь график смен на неделю','timeline','"op":"schedule_tasks"'],
  ['Make a shift schedule','timeline','"op":"schedule_tasks"'],
  ['Разложи по полочкам, кто мне сколько должен, сделай таблицу','','"op":"set_cells"'],
])('keeps both work and object instructions for %s',async(prompt,kind,command)=>{
  const board={selected:!!kind,items:kind?[{kind,selected:true}]:[]};
  const docs=await guide({prompt,board});
  expect(docs).toContain('Просьбы на работе');
  expect(docs).toContain(command);
});

it.each(['Карта','Сделай карту','Дополни карту идеями','Поменяй цвет карты','Добавь к карте ещё одну тему'])(
  'routes %s like an explicit mind map request',async prompt=>{
    const files:string[]=[];
    const text=await guide({prompt},files);
    expect(files).toContain('structures');
    expect(text).toContain('## Майнд-карта');
    expect(text).toContain('«Сделай карту»');
  });

it.each(['Сделай дорожную карту','Покажи карту города','Географическая карта','Карта мира','Банковская карта','Добавь карточку','Вставь картинку'])(
  'does not assume a mind map for %s',async prompt=>{
    const files:string[]=[];
    await guide({prompt},files);
    expect(files).not.toContain('structures');
    if(prompt.includes('дорожную')) expect(files).toContain('planning');
  });

it('uses selection and relevant follow-ups without carrying unrelated topics forward',async()=>{
  const history=[{role:'user',text:'Бизнес-план'}];
  expect(await guide({history,prompt:'Да, продолжай'})).toContain('точка безубыточности');
  expect(await guide({history,prompt:'Сделай стикер зелёным'})).not.toContain('точка безубыточности');
  const result=await guide({prompt:'Ещё неделю',board:{selected:true,items:[{kind:'timeline'}]}});
  expect(result).toContain('Продолжение работы');
  expect(result).toContain('"kind":"timeline"');
});

it('loads and applies both sides of the mind map example with just the centre selected',async()=>{
  const b=new Board();
  const add=(id:string,x:number,y:number,parent?:string)=>b.add({
    id,type:'mind',parent,x,y,w:100,h:40,z:1,hideMindColors:false,color:'yellow',fc:'yellow',
  });
  add('centre',0,0);
  add('r',200,0,'centre'); add('r1',400,0,'r');
  add('a',-200,-80,'centre'); add('a1',-400,-80,'a');
  add('b',-200,80,'centre'); add('b1',-400,80,'b');
  const editor={board:b,shown:()=>b.list(),selection:new Set(['centre'])} as Editor;
  const history:{role:string;text:string}[]=[];
  const colors=()=>['centre','r','r1','a','a1','b','b1'].map(id=>displayedMindFill(b.get(id)!,key=>b.get(key)));
  async function step(prompt:string,index:number){
    const board=selectionSnapshot(editor,{x:-600,y:-300},{x:600,y:300},prompt);
    const docs=await guide({board,prompt,history});
    const example=docs.split('\n').find(line=>line.includes('Пример для карты «Сад»'));
    const commands=[...(example??'').matchAll(/`(\[.*?\])`/g)];
    expect(commands).toHaveLength(2);
    prepare(b,board.items.map(i=>i.id),JSON.parse(commands[index][1]),undefined,undefined,['centre']).commit();
    history.push({role:'user',text:prompt},{role:'assistant',text:'Готово'});
  }
  await step('Справа сделай всё оранжевым',0);
  const first=['yellow','orange','orange','yellow','yellow','yellow','yellow'];
  expect(colors()).toEqual(first);
  await step('А теперь слева тоже, на твой выбор',1);
  expect(colors()).toEqual(['yellow','orange','orange','green','green','blue','blue']);
  b.undo();
  expect(colors()).toEqual(first);
});

it('executes the actual skill examples on disposable boards',async()=>{
  const docs=await guide({prompt:'Сравни варианты, покажи схему и график'});
  const examples=[...docs.matchAll(/```json\n([\s\S]*?)\n```/g)];
  expect(examples.length).toBeGreaterThanOrEqual(3);
  const kinds=new Set<string>();
  let links=0;
  for(const [,json] of examples){
    const b=new Board();
    prepare(b,[],JSON.parse(json)).commit();
    for(const i of b.list()) kinds.add(i.tl?'timeline':i.kb?'kanban':i.type);
    links+=b.linkList().length;
  }
  for(const kind of ['timeline','kanban','mind','table','page','polygon']) expect(kinds.has(kind)).toBe(true);
  expect(links).toBeGreaterThanOrEqual(2);
});
