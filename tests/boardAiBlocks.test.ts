import {it,expect} from 'vitest';
import {Board} from '../src/model/board';
import {prepare} from '../src/ai/actions';
import {guide} from '../server/ai/guide';

const blocks=[
  {kind:'mind',title:'Кофейня',nodes:[{text:'Гости'},{text:'Соседи',parent:1},{text:'Продукт'}]},
  {kind:'table',title:'Финансы',rows:[['Показатель','Значение'],['Аренда','Уточнить']]},
  {kind:'kanban',title:'Запуск',columns:[{title:'План',tasks:['Проверить спрос','Найти помещение']},{title:'Готово',tasks:[]}]},
  {kind:'timeline',title:'Пилот',start:'2027-02-01',tasks:[{text:'Интервью',day:0,days:7}]},
  {kind:'document',title:'Риски',text:'Проверить трафик.'}
];
it('uses board mind switches for a new AI map',()=>{
  const b=new Board();
  b.add({id:'old',type:'mind',x:0,y:0,w:100,h:40,z:1});
  b.configureMind('old',{mw:['down'],mrd:false});
  prepare(b,[],[{op:'add_blocks',blocks:[blocks[0]]}]).commit();
  expect(b.list().find(i=>i.text==='Кофейня')).toMatchObject({mw:['down'],mrd:false});
});

it('creates an editable business plan and undoes it together',()=>{
  const b=new Board();
  const p=prepare(b,[],[{op:'add_blocks',blocks}]);
  expect(b.list()).toHaveLength(0);
  p.commit();
  const all=b.list(), find=(t:string)=>all.find(i=>i.text===t)!;
  expect(find('Соседи').parent).toBe(find('Гости').id);
  expect(find('Гости').parent).toBe(find('Кофейня').id);
  expect(all.find(i=>i.kb)?.members).toContain(find('Проверить спрос').id);
  expect(all.find(i=>i.tl)?.members).toContain(find('Интервью').id);
  const table=all.find(i=>i.type==='table')!;
  expect(table.cells?.[3]).toBe('Уточнить');
  expect(find('Финансы')).toMatchObject({hd:true,tie:table.id,icon:'none'});
  expect(find('Проверить трафик.').type).toBe('page');
  b.undo();
  expect(b.list()).toHaveLength(0);
});
it('rejects bad dates, ragged rows and cyclic branches without partial edits',()=>{
  const b=new Board();
  for(const bad of [{...blocks[3],start:'2027-02-30'},{...blocks[1],rows:[['a'],['b','c']]},{...blocks[0],nodes:[{text:'цикл',parent:1}]}])
    expect(()=>prepare(b,[],[{op:'add_blocks',blocks:[blocks[1],bad]}])).toThrow();
  expect(b.list()).toHaveLength(0);
});
it('loads business guidance only when relevant',async()=>{
  expect(await guide({prompt:'Создай бизнес-план кофейни'})).toContain('точка безубыточности');
  expect(await guide({prompt:'Сделай стикер красным'})).not.toContain('точка безубыточности');
});
it('continues an existing kanban, edits a cell and keeps a single undo step',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:blocks.slice(1,3)}]).commit();
  const k=b.list().find(i=>i.kb)!,t=b.list().find(i=>i.type==='table')!;
  prepare(b,[k.id,t.id],[
    {op:'add_cards',id:k.id,column:1,tasks:['Провести интервью']},
    {op:'set_cells',id:t.id,cells:[{row:1,col:1,text:'500'}]}
  ]).commit();
  const card=b.list().find(i=>i.text==='Провести интервью')!;
  expect(b.get(k.id)?.members).toContain(card.id);
  expect(card.x).toBeGreaterThan(b.get(k.members![0])!.x);
  expect(b.get(t.id)?.cells?.[3]).toBe('500');
  b.undo();
  expect(b.get(card.id)).toBeUndefined();
  expect(b.get(t.id)?.cells?.[3]).toBe('Уточнить');
});
it('keeps a new section clear of an existing section and uses palette keys',()=>{
  const b=new Board(), op={op:'add_blocks',blocks:[blocks[1]]};
  const first=prepare(b,[],[op]); first.commit();
  const second=prepare(b,[],[op]); second.commit();
  expect(second.focus!.y).toBeGreaterThan(first.focus!.y+first.focus!.h);
  prepare(b,[],[{op:'add_items',items:[{ref:'s',type:'sticky',x:0,y:0,color:'green'}]}]).commit();
  expect(b.list().find(i=>i.type==='sticky')?.color).toBe('green');
});

it('loads the native timeline example for scheduling requests', async () => {
  for (const prompt of ['Сделай таймлайн', 'Построй диаграмму Ганта', 'Create a timeline']) {
    expect(await guide({prompt})).toContain('"kind":"timeline"');
  }
});

it('auto-arranges just the edited map after several changes, including deletion and extension',async()=>{
  const {tidyBranches}=await import('../src/model/mind');
  const b=new Board();
  const node={type:'mind' as const,x:0,y:200,w:110,h:40,z:1};
  b.add({...node,id:'root',mhand:true});
  b.add({...node,id:'a',parent:'root',x:540,y:730});
  b.add({...node,id:'b',parent:'root',x:370,y:535});
  b.add({...node,id:'other',y:1400});
  b.add({...node,id:'untouched',parent:'other',x:280,y:1739});
  const op=prepare(b,['a'],[
    {op:'extend_mind',parent:'a',texts:['Первая','Вторая']},
    {op:'update_items',changes:[{id:'a',text:'Новый заголовок'}]}
  ]);
  expect(b.get('a')?.y).toBe(730);
  op.commit();
  expect(tidyBranches('root',b.list()).size).toBe(0);
  expect(b.get('root')?.mhand).toBeUndefined();
  expect(b.get('untouched')?.y).toBe(1739);
  b.undo();
  expect(b.get('a')?.y).toBe(730);
  expect(b.get('root')?.mhand).toBe(true);
  prepare(b,['b'],[{op:'delete_items',ids:['b']}]).commit(true);
  expect(tidyBranches('root',b.list()).size).toBe(0);
});

it('places a finished mind map exactly as the native auto-layout would',async()=>{
  const {tidyBranches}=await import('../src/model/mind');
  const b=new Board(),nodes:{text:string,parent?:number}[]=[];
  for(let k=0;k<7;k++){
    const parent=nodes.push({text:'Topic '+k});
    for(let j=0;j<3;j++) nodes.push({parent,text:'Detail '+j});
  }
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'mind',title:'Root',nodes}]}]).commit();
  const items=b.list(),root=items.find(i=>!i.parent)!;
  expect(items).toHaveLength(29);
  expect(tidyBranches(root.id,items).size).toBe(0);
});

it('accepts flat row-major cells without a title, header or extra objects and rejects invalid shapes',()=>{
  const b=new Board(),cells=['кот','пчела','рыба','собака','птица','белка'];
  const table={type:'table',rows:2,cols:3,cells};
  const run=(item:unknown)=>prepare(b,[],[{op:'add_items',items:[item]}]);
  for(const invalid of [{rows:1},{cols:3.5},{rows:31},{cells:[{},...cells.slice(1)]},{header:1}])
    expect(()=>run({...table,...invalid})).toThrow();
  run(table).commit();
  expect(b.list()).toHaveLength(1);
  const t=b.list()[0];
  expect(t.cells).toEqual(cells);
  expect(t.cellFmt).toBeUndefined();
  expect(t.cols).toHaveLength(3);
  expect(t.rows).toHaveLength(2);
  expect(t.w).toBe(t.cols!.reduce((a,n)=>a+n));
  b.undo();
  run({...table,header:true,cells:[0,...cells.slice(1)]}).commit();
  expect(b.list()[0].cellFmt).toHaveLength(3);
  expect(b.list()[0].cells?.[0]).toBe('0');
});
