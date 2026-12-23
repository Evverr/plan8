import {expect,it} from 'vitest';
import {parseReply,systemPrompt} from '../server/ai/protocol';
import {prepare} from '../src/ai/actions';
import {requestedBlock,scopeCreation} from '../src/ai/requestedBlock';
import {Board} from '../src/model/board';

const doc={kind:'document',title:'План',text:'Цель\nЗапуск\n\nСрок\nМарт'};
const map={kind:'mind',title:'Запуск',nodes:[{text:'Сроки'},{text:'Март',parent:1}]};
const blocks=(...blocks:unknown[])=>({op:'add_blocks',blocks});
const stickers={op:'add_items',items:[1,2,3].map(n=>({type:'sticky',text:String(n)}))};
const reply=(...actions:unknown[])=>parseReply(JSON.stringify({
  message:'Создал всё',summary:'Дополнения тоже на доске',operations:JSON.stringify(actions),
}));

it.each([
  ['Создай документ с разделами','document'],
  ['Пожалуйста, составь мне документ с тремя разделами','document'],
  ['Создай, пожалуйста, документ на холсте','document'],
  ['Подготовь документ по этим стикерам','document'],
  ['Сделай майнд-карту','mind'],
  ['Сделай карту','mind'],
  ['Собери майнд‑карту по документу','mind'],
  ['Сделай мне, пожалуйста, карту на основе этих заметок','mind'],
  ['Создай ментальную карту «Маркетинг и продажи»','mind'],
  ['Create a document with sections.','document'],
  ['Please make a mind map from these notes','mind'],
  ['Make me a new mindmap','mind'],
])('scopes the instructions and the result for %s',async(prompt,kind)=>{
  expect(requestedBlock(prompt)).toBe(kind);
  const instructions=await systemPrompt({prompt,history:[{role:'user',text:'Добавь три стикера'}]});
  expect(instructions).toContain('с одним блоком kind '+kind);
  expect(scopeCreation(prompt,reply(blocks(doc,map)),false).actions).toEqual([blocks(kind==='mind'?map:doc)]);
});

it.each([
  'Создай документ и майнд-карту','Сделай карту, добавь три стикера','Сделай карту с документом',
  'Создай документ с разделами и три стикера','Сделай два документа','Добавь в документ раздел',
  'Сделай документ короче','Сделай карту синей','Сделай карту мира','Сделай дорожную карту',
  'Как создать документ?','Запиши: «Создай документ»','Да, давай','Create a document and a mind map',
  'Make a mind map with a separate document','Make a document shorter',
])('leaves compound requests, edits and other intents intact: %s',prompt=>{
  const proposal=reply(blocks(doc,map),stickers);
  expect(scopeCreation(prompt,proposal,false)).toBe(proposal);
});

it('keeps document sections, attached heading and undo but drops extra stickers and stale claims',()=>{
  const board=new Board();
  const proposal=reply(stickers,blocks(doc));
  const result=scopeCreation('Создай документ с разделами',proposal,false);
  expect(result).toEqual({message:'Документ создан.',actions:[blocks(doc)]});
  expect(proposal.actions).toHaveLength(2);
  prepare(board,[],result.actions).commit();
  const page=board.list().find(i=>i.type==='page')!;
  expect(page.text).toBe(doc.text);
  expect(board.list().find(i=>i.tie===page.id)?.text).toBe(doc.title);
  expect(board.list()).toHaveLength(2);
  board.undo();
  expect(board.list()).toHaveLength(0);
});

it('retains a whole tree without a companion document in the same or another operation',()=>{
  for(const proposal of [reply(blocks(map,doc)),reply(blocks(doc),blocks(map))]){
    const board=new Board();
    const result=scopeCreation('Make a mind map',proposal,true);
    expect(result).toEqual({message:'Mind map created.',actions:[blocks(map)]});
    prepare(board,[],result.actions).commit();
    expect(board.list().every(i=>i.type==='mind')).toBe(true);
    expect(board.list()).toHaveLength(3);
    expect(board.list().find(i=>i.text==='Март')?.parent).toBe(board.list().find(i=>i.text==='Сроки')?.id);
  }
});

it('keeps good replies and clarifications intact and never guesses a missing or ambiguous result',()=>{
  const prompt='Сделай майнд-карту';
  for(const ok of [reply(),reply(blocks(map))]) expect(scopeCreation(prompt,ok,false)).toBe(ok);
  expect(()=>scopeCreation(prompt,reply(blocks(doc)),false)).toThrow('Доска не изменилась');
  expect(()=>scopeCreation(prompt,reply(blocks(map,map)),true)).toThrow('unchanged');
  const bad=scopeCreation(prompt,reply(stickers,blocks({...map,nodes:[]})),false);
  expect(()=>prepare(new Board(),[],bad.actions)).toThrow();
});
