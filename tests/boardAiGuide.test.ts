import {expect,it} from 'vitest';
import {guide} from '../server/ai/guide';
import {prepare} from '../src/ai/actions';
import {Board} from '../src/model/board';

it.each([
  ['Хочу понять, где застревают заказы','Выбор формата по следующему действию'],
  ['Разложи ремонт по неделям','"kind":"timeline"'],
  ['Покажи процесс согласования с развилкой','Схемы и связи'],
  ['Как включить голосование?','Как подсказать человеку'],
  ['Сравни варианты аренды','"kind":"table"'],
  ['Приведи выделенное в порядок','Продолжение работы'],
])('routes %s',async (prompt,expected)=>{
  expect(await guide({prompt})).toContain(expected);
});

it('uses selection and relevant follow-ups without carrying unrelated topics forward',async()=>{
  const history=[{role:'user',text:'Бизнес-план'}];
  expect(await guide({history,prompt:'Да, продолжай'})).toContain('точка безубыточности');
  expect(await guide({history,prompt:'Сделай стикер зелёным'})).not.toContain('точка безубыточности');
  const result=await guide({prompt:'Ещё неделю',board:{selected:true,items:[{kind:'timeline'}]}});
  expect(result).toContain('Продолжение работы');
  expect(result).toContain('"kind":"timeline"');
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
