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
  expect(all.find(i=>i.type==='table')?.cells?.[3]).toBe('Уточнить');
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
