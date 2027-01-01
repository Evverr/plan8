import {expect,it} from 'vitest';
import {systemPrompt} from '../server/ai/protocol';
import {prepare} from '../src/ai/actions';
import {boardAccess} from '../src/ai/boardScope';
import {namedStyleRequest,referenceAnswer,scopeCreation} from '../src/ai/requestedBlock';
import {selectionSnapshot} from '../src/ai/snapshot';
import type {Editor} from '../src/editor/editor';
import {Board} from '../src/model/board';
import {cardLayout} from '../src/model/card';
import {syncOps} from '../src/model/components';
import type {Item} from '../src/model/types';

function fixture(){
  const b=new Board();
  const rect:Item={id:'target',type:'rect',x:300,y:160,w:150,h:80,z:1,text:'Завтра',color:'red'};
  b.add(rect);
  b.add({...rect,id:'private-right',x:500,text:'Весна',color:'blue',ff:'onest',fs:22,tc:'#447788',lock:true});
  b.add({...rect,id:'private-left',x:80,text:'Осень',color:'green'});
  b.add({...rect,id:'outside',x:1200,text:'OFFSCREEN'});
  b.add({...rect,id:'invisible',x:495,hid:true,text:'HIDDEN'});
  b.add({...rect,id:'private-top',y:40,text:'Лето'});
  b.add({...rect,id:'private-bottom',y:300,text:'Зима'});
  const ed={board:b,selection:new Set(['target']),shown:()=>b.list()} as Editor;
  const snapshot=(prompt:string,personal=false,reference?:string)=>{
    const refs=new Map<string,string>();
    const snap=selectionSnapshot(ed,{x:0,y:0},{x:950,y:500},prompt,personal?new Set(ed.selection):ed.selection,
      personal?boardAccess(b,'test',prompt):undefined,refs,reference);
    return {...snap,refs};
  };
  return {b,snapshot};
}

const style={op:'apply',action:'style',source:'near:1',ids:['$selection']};
const reply={message:'OK',actions:[style]};
it('matches whole offscreen names without exposing unrelated objects or making the source editable',()=>{
  const {b,snapshot}=fixture();
  b.update('outside',{text:'Презентация2',color:'yellow'});
  b.update('private-right',{text:'Презентация'});
  b.update('private-left',{text:'Презентация20'});
  for(const personal of [false,true]) for(const prompt of ['возьми стиль у Презентация2','Возьми стиль у «ПРЕЗЕНТАЦИЯ 2»',
    'Перенеси оформление с презентация 2','Use the style of "Презентация2"']){
    const {items,nearby,refs}=snapshot(prompt,personal);
    expect(items.map(i=>i.id)).toEqual(['target']);
    expect([...refs.values()]).toEqual(['outside']);
    expect(nearby).toMatchObject([{byName:true,text:'Презентация2'}]);
    const result=namedStyleRequest(prompt,false,items,nearby)!;
    expect(result.actions).toEqual([{...style,ids:['target']}]);
    expect(()=>prepare(b,['target'],[{...style,ids:['outside']}],undefined,undefined,undefined,undefined,undefined,undefined,refs)).toThrow();
  }
  const qualified='Возьми стиль у Презентация2, но сохрани цвет';
  const s=snapshot(qualified);
  expect([...s.refs.values()]).toEqual(['outside']);
  expect(namedStyleRequest(qualified,false,s.items,s.nearby)).toBeUndefined();
  expect(snapshot('Сделай объект красным').nearby).toBeUndefined();
  expect(referenceAnswer('Возьми стиль у Презентация20','Презентация2')).toBe('Возьми стиль у "Презентация2"');
});

it('does not substitute a closer object for a missing, hidden or duplicated named sample',()=>{
  const {b,snapshot}=fixture();
  const ask=(prompt:string)=>{
    const {items,nearby}=snapshot(prompt,true);
    return namedStyleRequest(prompt,true,items,nearby);
  };
  expect(ask('Copy the style from HIDDEN')?.actions).toEqual([]);
  expect(ask('Возьми стиль у «Весна2»')?.actions).toEqual([]);
  b.update('outside',{text:'Весна'});
  expect(ask('Возьми стиль у Весна')?.actions).toEqual([]);
  expect(ask('Copy the style from Весна')?.message).toContain('Several objects');
});

it('resolves a named table by its attached title outside the viewport',()=>{
  const {b,snapshot}=fixture();
  b.update('outside',{type:'table',text:undefined,cols:[100],rows:[60],cells:['private cell']});
  b.add({type:'rect',hd:true,id:'tied',tie:'outside',text:'Мой план',x:1200,y:110,w:100,h:40,z:6});
  const {refs,nearby}=snapshot('Оформи по образцу таблицы «Мой план»');
  expect([...refs.values()]).toEqual(['outside']);
  expect(nearby?.[0]).toMatchObject({kind:'table',text:'Мой план',byName:true});
  expect(JSON.stringify(nearby)).not.toContain('private cell');
});
it('describes visible neighbors with ephemeral read-only handles in board and object chat',async()=>{
  const {b,snapshot}=fixture();
  for(const personal of [false,true]){
    for(const [prompt,label,side] of [
      ['Оформи как у фигуры справа','Весна','right'],['Use the style of the rectangle on the left','Осень','left'],
      ['Что написано сверху?','Лето','above'],['Compare with the one below','Зима','below']]){
      const {refs,...s}=snapshot(prompt,personal);
      expect(s.items.map(i=>i.id)).toEqual(['target']);
      expect(s.nearby).toHaveLength(1);
      expect(s.nearby?.[0]).toMatchObject({ref:'near:1',side,text:label});
      expect(refs.get('near:1')).toBe('private-'+(side==='above'?'top':side==='below'?'bottom':side));
      expect(JSON.stringify(s)).not.toMatch(/private-|HIDDEN|OFFSCREEN/);
    }
    expect(snapshot('Исправь опечатку',personal).nearby).toBeUndefined();
    expect(snapshot('Добавь справа квадрат',personal).nearby).toBeUndefined();
  }
  const prompt='Возьми стиль соседней фигуры справа';
  const {refs,...board}=snapshot(prompt,true);
  expect(await systemPrompt({prompt,board})).toContain('board.nearby');
  const before=b.list();
  const execute=(action:unknown)=>prepare(b,['target'],[action],undefined,undefined,undefined,undefined,undefined,undefined,refs);
  for(const action of [{...style,ids:['near:1']},{...style,ids:['private-right']},
    {...style,source:'private-right'},{...style,action:'copy',fields:['text']},
    {op:'update_items',items:[{id:'near:1',color:'red'}]}]) expect(()=>execute(action)).toThrow();
  expect(b.list()).toEqual(before);
  execute(style).commit();
  expect(b.get('target')).toMatchObject({color:'blue',text:'Завтра',fs:22,ff:'onest',x:300,y:160});
  expect(b.get('private-right')).toEqual(before.find(i=>i.id==='private-right'));
  b.undo();
  expect(b.list()).toEqual(before);
  execute({...style,action:'copy',fields:['color']}).commit();
  expect(b.get('target')).toMatchObject({color:'blue',text:'Завтра'});
  expect(b.get('target')?.ff).toBeUndefined();
});

it('does not guess when more than one example matches',()=>{
  const {b,snapshot}=fixture();
  b.add({...b.get('private-right')!,id:'other',x:730,text:'Апрель'});
  const prompt='Оформи как у фигуры справа',s=snapshot(prompt);
  expect(scopeCreation(prompt,reply,false,s.items,s.nearby).actions).toEqual([]);
  expect(scopeCreation('Match the shape on the right',reply,true,s.items,s.nearby).message).toContain('Which object');
  expect(scopeCreation('Оформи как у «Весна» справа',reply,false,s.items,s.nearby)).toEqual(reply);
  expect(referenceAnswer(prompt,'«Весна»')).toBe(prompt+'\n«Весна»');
  expect(referenceAnswer(prompt,'Удали фигуру')).toBeUndefined();
  expect(referenceAnswer(prompt,'Не надо')).toBeUndefined();
  expect(scopeCreation(prompt,reply,false,s.items,[]).actions).toEqual([]);
});

it('copies neighboring table formatting without its cell text or dimensions',()=>{
  const {b,snapshot}=fixture();
  b.update('target',{type:'table',cols:[75,75],rows:[40,40],cells:['A','B','C','D']});
  b.update('private-right',{type:'table',cols:[150],rows:[80],cells:['Private'],cellFmt:[{bg:'blue',fw:700}]});
  const {refs,nearby}=snapshot('Возьми стиль таблицы справа');
  expect(JSON.stringify(nearby)).not.toContain('Private');
  prepare(b,['target'],[style],undefined,undefined,undefined,undefined,undefined,undefined,refs).commit();
  expect(b.get('target')).toMatchObject({cells:['A','B','C','D'],cols:[75,75],rows:[40,40]});
  expect(b.get('target')?.cellFmt?.[1]).toMatchObject({bg:'blue',fw:700});
});

it('uses the visible face and text of a built-in card, keeping its content and emoji',()=>{
  const b=new Board();
  for(const [id,x,color,text] of [['a',0,'blue','Сегодня'],['b',450,'green','Пример']] as const)
    b.add({id,type:'frame',inst:'@object',members:[],x,y:20,w:404,h:235,z:1,objectLayout:cardLayout(text,color)});
  b.sync(syncOps(b.list(),b.linkList()));
  b.update('b~text',{ff:'onest',fs:20});
  const ed={board:b,selection:new Set(['a']),shown:()=>b.list()} as Editor;
  const refs=new Map<string,string>();
  const s=selectionSnapshot(ed,{x:0,y:0},{x:920,y:400},'Сделай как у карточки справа',ed.selection,undefined,refs);
  expect(s.nearby).toHaveLength(1);
  expect(s.nearby![0]).toMatchObject({color:'green',text:'Пример',kind:'card',fs:20});
  const emoji=b.get('a~emoji'),before=b.get('b~shape');
  prepare(b,s.items.map(i=>i.id),[style],undefined,undefined,['a'],undefined,undefined,undefined,refs).commit();
  expect(b.get('a~shape')?.color).toBe('green');
  expect(b.get('a~text')).toMatchObject({text:'Сегодня',ff:'onest',fs:20});
  expect(b.get('a~emoji')).toEqual(emoji);
  expect(b.get('b~shape')).toEqual(before);
});

it('uses only the explicit reference, never a lookalike or an extra editable target',async()=>{
  const {b,snapshot}=fixture();
  const prompt='Перенеси стиль';
  b.update('outside',{color:'yellow'});
  const s=snapshot(prompt,true,'outside');
  expect(s.items.map(i=>i.id)).toEqual(['target']);
  expect([...s.refs.values()]).toEqual(['outside']);
  expect(s.nearby).toMatchObject([{color:'yellow',ref:'near:1'}]);
  const direct=namedStyleRequest(prompt,false,s.items,s.nearby,true)!;
  expect(direct.actions).toEqual([{...style,ids:['target']}]);
  prepare(b,['target'],direct.actions,undefined,undefined,undefined,undefined,undefined,undefined,s.refs).commit();
  expect(b.get('target')?.color).toBe('yellow');
  expect((await systemPrompt({prompt,board:{reference:'near:1',nearby:s.nearby}}))).toContain('явно выбрал');
  expect(namedStyleRequest('Перенеси стиль, но оставь шрифт',false,s.items,s.nearby,true)).toBeUndefined();
  for(const ref of ['target','unknown','invisible']) expect(()=>snapshot(prompt,true,ref)).toThrow(/Образец/);
});
