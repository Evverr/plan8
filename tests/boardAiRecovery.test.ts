import {it,expect} from 'vitest';
import {Board} from '../src/model/board';
import type {Editor} from '../src/editor/editor';
import {recoverTurn,resolveTurn} from '../src/ai/chatRecovery';

const original='Сделай выделенное синим';
const pinned=new Set(['a','b']);
function editor(visible:string[],selected=['c']){
  const board=new Board();
  for(const id of ['a','b','c']) board.add({id,type:'sticky',x:0,y:0,w:120,h:100,z:1,text:'Заметка '+id});
  return {board,selection:new Set(selected),shown:()=>board.list().filter(i=>visible.includes(i.id))} as Editor;
}
it.each(['да','давай','с оставшимися','продолжай','Да, с ним','ок'])('offers the visible subset and replays only on consent %s',answer=>{
  const ed=editor(['a','c']);
  const ask=resolveTurn(ed,'k',original,pinned);
  expect(ask.question).toContain('Заметка a');
  expect(ask.pending?.offered).toEqual(['a']);
  expect(resolveTurn(ed,'k',answer,pinned,ask.pending)).toEqual({prompt:original,target:new Set(['a'])});
});
it('checks that nothing changed between the question and the answer',()=>{
  const ask=resolveTurn(editor(['a']),'k',original,pinned);
  for(const visible of [[],['b'],['a','b']]){
    const next=resolveTurn(editor(visible),'k','да',pinned,ask.pending);
    expect(next.question).toContain('?');
    expect(next.target).toBeUndefined();
  }
});
it('does not borrow the original command from another conversation',()=>{
  const ask=resolveTurn(editor(['a']),'k',original,pinned);
  expect(resolveTurn(editor(['c']),'else','да',undefined,ask.pending).prompt).toBe('да');
});
it('confirms the original targets when a general chat retries after selection changed',()=>{
 const ids=['a','b'],ed=editor(['a','b','c']);
 const retry=recoverTurn('k',original,'Failed to fetch',false,ids);
 ids.splice(0);
 const choice=resolveTurn(ed,'k','да',undefined,retry.pending);
 expect(choice.question).toContain('прежнего');
 expect(choice.target).toBeUndefined();
 for(const reply of ['да','прежние','original selection']){
   expect(resolveTurn(ed,'k',reply,undefined,choice.pending)).toEqual({prompt:original,target:pinned});
 }
 for(const reply of ['текущие','текущее выделение','current']){
   const result=resolveTurn(ed,'k',reply,undefined,choice.pending);
   expect(result.prompt).toBe(original);
   expect(result.target??ed.selection).toEqual(new Set(['c']));
 }
 expect(resolveTurn(ed,'k','нет',undefined,choice.pending).pending).toBeUndefined();
 expect(resolveTurn(ed,'k','Покажи план',undefined,choice.pending).prompt).toBe('Покажи план');
 expect(resolveTurn(ed,'other','да',undefined,retry.pending).prompt).toBe('да');
});
it('retries directly on reordered selections, and never substitutes new objects for missing ones',()=>{
 const retry=recoverTurn('k',original,'Failed to fetch',false,['a','b']);
 expect(resolveTurn(editor(['a','b'],['b','a']),'k','да',undefined,retry.pending)).toEqual({prompt:original,target:pinned});
 const ed=editor(['a','c']);
 const changed=resolveTurn(ed,'k','yes',undefined,retry.pending,true);
 expect(changed.question).toContain('selection changed');
 const subset=resolveTurn(ed,'k','yes',undefined,changed.pending,true);
 expect(subset.question).toContain('1 of 2');
 expect(resolveTurn(ed,'k','yes',undefined,subset.pending,true).target).toEqual(new Set(['a']));
 expect(resolveTurn(editor(['c']),'k','да',undefined,changed.pending).question).toContain('готово');
});
it('asks before retrying an unselected request with a new selection',()=>{
 const retry=recoverTurn('k',original,'Failed to fetch',true,[]);
 const changed=resolveTurn(editor(['c']),'k','yes',undefined,retry.pending,true);
 expect(changed.question).toContain('no selection');
 expect(resolveTurn(editor(['c']),'k','yes',undefined,changed.pending,true).question).toBeTruthy();
 expect(resolveTurn(editor(['c'],[]),'k','yes',undefined,changed.pending,true).prompt).toBe(original);
});
it('never falls back to the viewport when the whole selection disappeared',()=>{
  const ed=editor([],[]);
  const first=resolveTurn(ed,'k',original,pinned);
  expect(first.question).toContain('готово');
  for(const answer of ['да','готово','по новому выделению']){
    expect(resolveTurn(ed,'k',answer,pinned,first.pending).question).toBeTruthy();
  }
  expect(resolveTurn(editor(['c']),'k','готово',pinned,first.pending)).toEqual({prompt:original,target:new Set(['c'])});
});
it('cancels an outstanding offer without applying any changes',()=>{
  const ed=editor(['b']);
  const ask=resolveTurn(ed,'k',original,pinned);
  expect(resolveTurn(ed,'k','нет',pinned,ask.pending)).toEqual({prompt:'нет',question:'Хорошо, оставляю всё как есть.'});
});
it.each(['Доска изменилась. Повтори запрос.','Не удалось получить ответ помощника. Доска не изменилась.','Failed to fetch'])('offers to retry %s against the current state',reason=>{
  const ask=recoverTurn('k',original,reason);
  expect(ask.question).toContain('?');
  expect(resolveTurn(editor(['c']),'k','да',undefined,ask.pending).prompt).toBe(original);
  expect(resolveTurn(editor(['c']),'k','Расскажи шутку',undefined,ask.pending).prompt).toBe('Расскажи шутку');
});
it.each(['Объект недоступен. Проверь выделение и блокировку.','Выделение изменилось. Открой меню нужного объекта ещё раз.',
  'Слишком много данных. Выдели меньше объектов или сократи запрос.','Недоступное свойство: parent','Ветку нельзя поместить внутрь неё самой. Куда её перенести?'])('uses a conversation for %s',reason=>{
  const ask=recoverTurn('k',original,reason);
  expect(ask.question).toContain('?');
  expect(ask.question).not.toContain('Открой меню');
  expect(ask.question).not.toContain('parent');
  expect(ask.pending?.retry).toBe(false);
  expect(recoverTurn('k',original,reason,true).question).toContain('?');
});
it('distinguishes a Codex connection failure from a misunderstood request',()=>{
 const plan=recoverTurn('k','закинь 10 дудлов','Не удалось подключить изолированный Codex. Проверь версию CLI и вход в ChatGPT.');
 expect(plan.question).toContain('связаться с Codex');
 expect(resolveTurn(editor([],[]),'k','да',undefined,plan.pending).prompt).toBe('закинь 10 дудлов');
});

it('keeps the actual Codex failure and lets the user retry the original request',async()=>{
  const {codexErrors}=await import('../src/ai/codexErrors');
  for(const [ru,en] of Object.values(codexErrors)){
    const plan=recoverTurn('k',original,ru);
    expect(plan.question).toContain(ru);
    expect(recoverTurn('k',original,ru,true).question).toContain(en);
    expect(resolveTurn(editor([],[]),'k','да',undefined,plan.pending).prompt).toBe(original);
    expect(resolveTurn(editor([],[]),'k','нет',undefined,plan.pending).pending).toBeUndefined();
  }
});
