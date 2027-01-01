import {expect,it,vi} from 'vitest';
import {guide} from '../server/ai/guide';
import {systemPrompt} from '../server/ai/protocol';
import {Board} from '../src/model/board';
import {Editor} from '../src/editor/editor';
import {inkNodes} from '../src/canvas/geometry';
import {addLayer,setLayerShown} from '../src/labs/layers';
import {STICKY_DEFAULT} from '../src/model/types';
import {prepare} from '../src/ai/actions';
import {boardAccess} from '../src/ai/boardScope';
import {scopeCreation} from '../src/ai/requestedBlock';
import {selectionSnapshot} from '../src/ai/snapshot';

vi.hoisted(()=>vi.stubGlobal('location',{search:''}));
const box={x:0,y:0,w:150,h:100,z:0};
const mark={op:'add_callout',where:{kind:'sticky'},template:'{n}',lang:'ru'};
const label={op:'label_callouts',ids:['$selection'],template:'{color}',lang:'ru'};
function view(ed:Editor,prompt:string,ids:string[],personal=false){
  ed.syncNow();
  return selectionSnapshot(ed,{x:-500,y:-500},{x:2000,y:1500},prompt,ids.length?new Set(ids):ed.selection,
    personal?boardAccess(ed.board,'test',prompt):undefined);
}
function stage(b:Board,s:ReturnType<typeof view>,...ops:unknown[]){
  const all=[...s.items,...s.links];
  return prepare(b,all.map(i=>i.id),ops,undefined,undefined,all.filter(i=>i.selected).map(i=>i.id),
    undefined,s.features,undefined,undefined,1,s);
}
function caption(b:Board,id:string){
  const card=b.get(b.get(id)!.feedbackCard!)!;
  return card.members!.map(k=>b.get(k)!).find(i=>i.type==='text')!.text;
}

it.each([false,true])('respects hidden layers and empty frames (personal %s)',personal=>{
  const b=new Board(),ed=new Editor(b),ly=addLayer(b);
  b.add({...box,type:'frame',id:'f',members:['visible','secret'],w:650,h:350});
  b.add({...box,type:'sticky',x:40,y:40,id:'visible',text:'Open',z:1});
  b.add({...box,type:'sticky',x:320,y:40,id:'secret',text:'Not for the AI',z:1,ly});
  b.add({...box,type:'sticky',x:5000,id:'far',text:'Outside'});
  const q='Покажи выносками все стикеры внутри этого фрейма';
  setLayerShown(ed,ly,false);
  try{
    const s=view(ed,q,['f'],personal);
    expect(s.items.map(i=>i.id)).toEqual(['f','visible']);
    expect(JSON.stringify(s)).not.toMatch(/secret|Not for the AI|Outside/);
    expect(stage(b,s,mark).selection).toHaveLength(1);
    expect(()=>stage(b,s,{op:'duplicate_items',ids:['f']})).toThrow();
    expect(()=>stage(b,s,{op:'update_items',changes:[{id:'f',x:100}]})).toThrow();
    expect(b.get('secret')?.x).toBe(320);
    stage(b,s,{op:'apply',action:'set',ids:['f'],inside:true,where:{kind:'sticky'},values:{color:'green'}}).commit();
    expect(b.get('visible')?.color).toBe('green');
    expect(b.get('secret')?.color).toBeUndefined();
    b.update('f',{members:[]});
    const empty=view(ed,q,['f'],personal);
    expect(empty.items.map(i=>i.id)).toEqual(['f']);
    expect(()=>stage(b,empty,mark)).toThrow();
  }finally{setLayerShown(ed,ly,true)}
});

it('keeps styles and links during a correction in a 4500-character document',()=>{
  const b=new Board(),ed=new Editor(b),text='Link typo '+'.'.repeat(4490);
  const links=[{s:0,e:4,url:'https://example.org'}],rs=[{s:0,e:4,b:true}];
  b.add({...box,type:'page',id:'d',text,rs,links});
  const s=view(ed,'Исправь опечатку в этом документе',['d']);
  expect(s.items[0]).toMatchObject({truncated:false,richText:true});
  expect(JSON.stringify(s)).not.toContain('https://example.org');
  stage(b,s,{op:'update_items',changes:[{id:'d',text:text.replace('typo','word')}]}).commit();
  expect(b.get('d')).toMatchObject({text:text.replace('typo','word'),links,rs});
  b.undo();
  expect(b.get('d')?.text).toBe(text);
});

it('protects incomplete text from rewrites and applies unambiguous edits in one undo',()=>{
  const b=new Board(),ed=new Editor(b),text='typo Link '+'.'.repeat(9090)+'TAIL';
  b.add({...box,type:'page',id:'d',text,rs:[{s:5,e:9,b:true}],links:[{s:5,e:9,url:'https://example.org'}]});
  const s=view(ed,'Сократи текст документа',['d']);
  expect(s.items[0].truncated).toBe(true);
  const change={op:'edit_text',id:'d',find:'typo',text:'fixed'};
  for(const op of [{op:'update_items',changes:[{id:'d',text:'Short'}]},
    {op:'apply',action:'set',ids:['d'],values:{text:'Short'}},{...change,find:'..'},{...change,find:'TAIL'}]){
    expect(()=>stage(b,s,op)).toThrow();
    expect(b.get('d')?.text).toBe(text);
  }
  stage(b,s,change,{op:'edit_text',id:'d',at:'end',text:'!'},{op:'edit_text',id:'d',at:'start',text:'*'}).commit();
  expect(b.get('d')).toMatchObject({text:'*'+text.replace('typo','fixed')+'!',rs:[{s:7,e:11,b:true}],links:[{s:7,e:11}]});
  b.undo();
  expect(b.get('d')?.text).toBe(text);
  b.update('d',{rs:[{s:1,e:2,o:'asset'}]});
  expect(()=>stage(b,s,change)).toThrow();
});

it('also blocks a shortened snapshot below the document length limit',()=>{
  const b=new Board(),ed=new Editor(b);
  const text='x'.repeat(720);
  b.add({...box,id:'n',type:'sticky',text});
  const s=view(ed,'Сделай синим',['n']);
  expect(s.items[0].truncated).toBe(true);
  expect(()=>stage(b,s,{op:'apply',ids:['n'],action:'set',values:{text:'lost'}})).toThrow();
  stage(b,s,{op:'apply',ids:['n'],action:'set',values:{color:'blue'}}).commit();
  expect(b.get('n')?.text).toBe(text);
});

it.each([false,true])('relabels existing annotations without duplicating or guessing (personal %s)',personal=>{
  const b=new Board(),ed=new Editor(b);
  for(const [k,color] of ['red','blue'].entries())b.add({...box,id:'s'+k,type:'sticky',color,x:k*550});
  const p=stage(b,view(ed,'Покажи выносками все стикеры',[],personal),mark);
  p.commit();
  const keys=b.list().map(i=>i.id),ids=p.selection;
  const follow=()=>view(ed,'Теперь напиши на каждой, какого цвета стикер',ids,personal);
  expect(follow().items.map(i=>i.kind)).toEqual(['callout','callout']);
  expect(JSON.stringify(follow())).toContain('pointsTo');
  stage(b,follow(),label).commit();
  expect(ids.map(id=>caption(b,id))).toEqual(['Красный','Голубой']);
  expect(b.list().map(i=>i.id)).toEqual(keys);
  b.update('s1',{color:'green'});
  stage(b,follow(),{...label,lang:'en'}).commit();
  expect(ids.map(id=>caption(b,id))).toEqual(['Red','Green']);
  b.update('s1',{x:1020});
  expect(()=>stage(b,follow(),label)).toThrow();
  expect(ids.map(id=>caption(b,id))).toEqual(['Red','Green']);
});

it('uses the visible face of a card and keeps the tip on the final edge',()=>{
  const b=new Board();
  const out=prepare(b,[],[{op:'add_items',items:[{type:'card',ref:'c',text:'Каталог',color:'blue'}]},
    {op:'add_callout',target:'c',template:'{text} — {color}',lang:'ru',ref:'tag',side:'right'},
    {op:'update_items',changes:[{id:'tag',color:'#123456'}]}]);
  out.commit();
  const target=b.get(out.selection[0])!,line=b.get(out.selection[1])!;
  expect(caption(b,line.id)).toBe('Каталог — Голубой');
  expect(inkNodes(line)[1].p).toEqual({x:target.x+target.w,y:target.y+target.h/2});
});

it('moves new annotations with a resized target within a single reply',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_items',items:[{type:'rect',x:0,y:0,w:160,h:100,ref:'box',text:'Step'}]},
    {op:'add_callout',target:'box',side:'right',text:'Here',ref:'tag'},
    {op:'update_items',changes:[{id:'tag',color:'#123456'},{id:'box',w:240}]}]).commit();
  expect(inkNodes(b.list().find(i=>i.feedbackCard)!)[1].p).toEqual({x:240,y:50});
});

it('filters mixed selection by visible colour name or exact paint before validating targets',()=>{
  const b=new Board(),ed=new Editor(b);
  for(const [k,color] of [undefined,'yellow',STICKY_DEFAULT].entries())
    b.add({...box,id:'s'+k,type:'sticky',x:k*400,color});
  b.addLink({id:'edge',from:'s0',to:'s1'});
  b.add({...box,id:'r',type:'rect',lock:true});
  const s=view(ed,'Подпиши цвета всех выделенных стикеров',['s0','s1','s2','edge','r']);
  const op={...mark,ids:['$selection'],where:{kind:'sticky',color:'yellow'}};
  expect(stage(b,s,op).selection).toHaveLength(3);
  expect(stage(b,s,{...op,where:{kind:'sticky',color:STICKY_DEFAULT}}).selection).toHaveLength(2);
  stage(b,s,{op:'apply',action:'set',ids:['$selection'],where:op.where,values:{color:'red'}}).commit();
  expect(b.list().filter(i=>i.color==='red')).toHaveLength(3);
  expect(()=>stage(b,s,{op:'apply',action:'set',ids:['$selection'],where:{kind:'rect'},values:{color:'blue'}})).toThrow();
});

it('handles all visible stickers beyond the viewport sample and refuses an incomplete batch',()=>{
  const b=new Board(),ed=new Editor(b);
  for(let k=0;k<42;k++) b.add({...box,id:'s'+k,type:'sticky',x:k%7*275,y:Math.floor(k/7)*220});
  const q='Покажи выносками все стикеры';
  expect(stage(b,view(ed,q,[]),mark).selection).toHaveLength(42);
  const partial=view(ed,'Какие тут идеи?',[]);
  expect(partial.partial).toBe(true);
  expect(()=>stage(b,partial,mark)).toThrow();
});

it.each(['Ага','Го','Да','Делай','Давай','Go ahead'])('uses the proposed format for %s',async prompt=>{
  const history=[{role:'user',text:'Собери презентацию про кофейню'},{role:'assistant',text:'Взять за основу пять слайдов?'}];
  const names:string[]=[];
  await guide({prompt,history},names);
  expect(names).toContain('presentations');
  const fresh:string[]=[];
  await guide({prompt,history,board:{freshTopic:true}},fresh);
  expect(fresh).not.toContain('presentations');
});

it('keeps essential instructions for every part of a composite request',async()=>{
  const files:string[]=[];
  const prompt='Сделай презентацию из майнд-карты, по слайду на каждую ветку и график по данным таблицы';
  const docs=await guide({prompt,board:{selected:true,items:[{kind:'mind'}]}},files);
  expect(files).toEqual(expect.arrayContaining(['reasoning','structures','presentations','charts']));
  expect(docs).toContain('chartData');
  for(const q of ['Расставь их по окружности','Собери часы из стикеров','Arrange these into a star'])
    expect(await guide({prompt:q})).toContain('arrange_items');
});

it.each(['Сделай презентацию про кофейню и таблицу расходов вне презентации',
  'Сделай презентацию про кофейню и таблицу расходов на доске','Create a presentation about coffee and a table of expenses'])(
  'retains a second deliverable in %s',async prompt=>{
    const deck={op:'add_slides',slides:[{title:'Кофе',text:'План'}]};
    const table={op:'add_blocks',blocks:[{kind:'table',title:'Смета',rows:[['Кофе','100'],['Чай','120']]}]};
    const reply={message:'OK',actions:[deck,table]};
    const b=new Board();
    const cmd=scopeCreation(prompt,reply,false);
    expect(await systemPrompt({prompt})).not.toContain('одну команду add_slides с содержимым');
    prepare(b,[],cmd.actions).commit();
    expect(b.list().filter(i=>i.type==='table')).toHaveLength(1);
    expect(b.list().filter(i=>i.slides)).toHaveLength(1);
    expect(scopeCreation('Сделай презентацию про кофе и чай',reply,false).actions).toEqual([deck]);
  });

it('reads changes to the visible card parts through the same fields used for editing',()=>{
  const b=new Board(),ed=new Editor(b);
  const p=prepare(b,[],[{op:'add_items',items:[{type:'card',text:'Old',color:'blue'}]}]);
  p.commit();
  const [id]=p.selection;
  const get=()=>view(ed,'Обнови карточку',[id]);
  stage(b,get(),{op:'update_items',changes:[{id,text:'New',color:'red'}]}).commit();
  expect(get().items.find(i=>i.id===id)).toMatchObject({kind:'card',text:'New',color:'red'});
  b.undo();
  expect(get().items.find(i=>i.id===id)).toMatchObject({text:'Old',color:'blue'});
});

it('does not assign a copied annotation to its original or allow cross-board reads',()=>{
  const b=new Board(),ed=new Editor(b);
  b.add({...box,type:'sticky',id:'s',color:'red'});
  const first=stage(b,view(ed,'Покажи стикер выноской',['s']),mark);
  first.commit();
  const copy=stage(b,view(ed,'Дублируй',first.selection),{op:'duplicate_items',ids:first.selection});
  copy.commit();
  const next=view(ed,'А теперь подпиши цвет',copy.selection);
  expect(next.items[0]).toMatchObject({source:{relation:'copyOf'}});
  expect(()=>stage(b,next,label)).toThrow();
  const other=new Board();
  for(const i of b.list()) other.add(i);
  expect(()=>stage(other,view(new Editor(other),'А теперь подпиши цвет',first.selection),label)).toThrow();
});

it('applies a follow-up to the chosen subset, skipping completed tasks and unrelated sources',()=>{
  const b=new Board(),ed=new Editor(b);
  for(let i=0;i<3;i++) b.add({...box,id:'t'+i,x:i*400,type:'task',text:'Task '+i,
    due:'2026-04-0'+(i+1),done:i===1,st:i===2?'doing':undefined});
  const q=view(ed,'Покажи просроченные, кроме готовых',['t0','t1','t2']);
  expect(q.items[1].st).toBe('done');
  const p=stage(b,q,{op:'add_callout',ids:['t0','t2'],template:'{text}'});
  p.commit();
  const next=view(ed,'Теперь на каждой укажи срок',p.selection);
  stage(b,next,{...label,template:'Срок {due}'}).commit();
  expect(p.selection.map(id=>caption(b,id))).toEqual(['Срок 2026-04-01','Срок 2026-04-03']);
  expect(b.get('t1')?.done).toBe(true);
  expect(b.list().filter(i=>i.feedbackCard)).toHaveLength(2);
});

it('reports the operation budget separately from large explicit selections and prevents partial edits',()=>{
  const b=new Board(),ed=new Editor(b);
  const ids=Array.from({length:257},(_,k)=>'s'+k);
  for(const id of ids)b.add({...box,id,type:'sticky'});
  const s=view(ed,'Покажи выносками все стикеры',ids);
  expect(s.coverage).toEqual({included:257,selected:257,maxCallouts:256});
  expect(()=>stage(b,s,mark)).toThrow(/256/);
  expect(b.list()).toHaveLength(257);
});
