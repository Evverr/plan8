import {expect,it} from 'vitest';
import {guide} from '../server/ai/guide';
import {codexSlideFormat,parseReply,systemPrompt} from '../server/ai/protocol';
import {prepare} from '../src/ai/actions';
import {renderDiagrams} from '../src/ai/diagrams';
import {scopeCreation,slideRequest} from '../src/ai/requestedBlock';
import {selectionSnapshot} from '../src/ai/snapshot';
import {itemKind} from '../src/ai/apply';
import type {Editor} from '../src/editor/editor';
import {presentationFrame,slideGroups} from '../src/labs/presentation';
import {cellEdges} from '../src/labs/tableGrid';
import {Board} from '../src/model/board';
import {POLYGONS} from '../src/model/types';

const prompt='Сделай презентацию про открытие кофейни';
const simple={op:'add_slides',slides:[{title:'Кофе',text:'Выбор поставщика'}]};
const rows=[['Вид','Чашки'],['Эспрессо',10],['Латте',15],['Капучино',12]];
const selected={id:'old',kind:'presentation',selected:true};

it('uses a native Codex array for a plain follow-up and preserves the current deck and memory',async()=>{
  const follow='Добавь в неё ещё пару слайдов';
  const input={prompt:follow,memory:{},board:{items:[selected]}};
  expect(slideRequest(follow)).toBe('append');
  const format=codexSlideFormat(input,false)!;
  expect(format.required).toContain('summary');
  expect(format.properties.operations).toMatchObject({type:'array',items:{required:['op','id','slides']}});
  const instructions=await systemPrompt(input,true);
  expect(instructions).toContain('без сериализации в строку');
  expect(instructions).toContain('board.nearby только для чтения');
  expect(instructions).not.toContain('operations — строка с сериализованным массивом');
  const b=new Board();
  b.add({type:'frame',...presentationFrame('first'),id:'old',x:0,y:0,z:1,members:['original']});
  b.add({type:'text',id:'original',slideId:'first',x:20,y:20,w:120,h:40,z:2,text:'Кофе'});
  const slides=['Первая смена','Возврат гостей'].map(title=>({title,text:'Кофе "с собой"\nи десерты',bullets:[]}));
  const reply=parseReply(JSON.stringify({message:'OK',summary:'Кофе',operations:[{op:'add_slides',id:'old',slides}]}));
  const scoped=scopeCreation(follow,reply,false,[selected]);
  prepare(b,['old'],scoped.actions).commit();
  expect(b.get('old')?.slides).toHaveLength(3);
  expect(b.get('original')?.text).toBe('Кофе');
  expect(codexSlideFormat({prompt},false)).toBeUndefined();
  expect(codexSlideFormat({prompt},true)?.properties.operations.items.required).toContain('title');
  expect(codexSlideFormat({prompt:'Добавь в неё два слайда с графиками'},false)).toBeUndefined();
  expect(codexSlideFormat({prompt:'Создай таблицу'},true)).toBeUndefined();
});

it('runs the actual coffee shop example as a native presentation with no orphan objects',async()=>{
  const b=new Board();
  const docs=await guide({prompt});
  const example=JSON.parse(docs.match(/^`(\[.*\])`$/m)![1]);
  const pending=prepare(b,[],example,'layer',{x:400,y:225});
  expect(b.list()).toHaveLength(0);
  pending.commit();
  const deck=b.get(pending.selection[0])!;
  expect(pending.selection).toEqual([deck.id]);
  expect(b.list().filter(i=>i.type==='frame')).toEqual([deck]);
  expect(deck.slides).toHaveLength(6);
  const slides=slideGroups(b,deck);
  for(const [key,group] of slides){
    expect(group.size).toBeGreaterThan(1);
    for(const id of group){
      const it=b.get(id)!;
      expect(it.ly).toBe('layer');
      expect(it.slideId).toBe(key);
      expect(it.x).toBeGreaterThanOrEqual(deck.x);
      expect(it.y).toBeGreaterThanOrEqual(deck.y);
      expect(it.x+it.w).toBeLessThanOrEqual(deck.x+deck.w);
      expect(it.y+it.h).toBeLessThanOrEqual(deck.y+deck.h);
    }
  }
  expect([...slides.values()].reduce((n,s)=>n+s.size,1)).toBe(b.list().length);
  expect(b.linkList()).toHaveLength(1);
  expect(b.list().some(i=>i.type==='table')).toBe(true);
  const ed={board:b,selection:new Set([deck.id]),shown:()=>b.list()} as Editor;
  const snapshot=selectionSnapshot(ed,{x:0,y:0},{x:800,y:450},'Добавь слайды');
  expect(snapshot.items[0]).toMatchObject({kind:'presentation',slideCount:6,activeSlide:1,selected:true});
  expect(snapshot.items.find(i=>i.type==='table')?.slide).toBe(3);
  b.undo();
  expect(b.list()).toEqual([]);
  expect(b.linkList()).toEqual([]);
});

it('appends to the selected deck, uses the empty starter once and undoes a batch at once',()=>{
  const b=new Board();
  b.add({type:'frame',id:'old',...presentationFrame('first'),ly:'design',x:56,y:140,z:1,w:1000,h:570});
  const reply=scopeCreation('Добавь слайды',{message:'OK',actions:[simple]},false,[selected]);
  prepare(b,['old'],reply.actions).commit();
  const old=b.list();
  expect(b.get('old')!.slides).toEqual(['first']);
  const more={...simple,id:'old',slidePlayback:'click',slides:[{title:'Стоимость'},{title:'Пробная смена'}]};
  const patch=prepare(b,['old'],[more]);
  patch.commit();
  expect(patch.slideView!.key).toBe(b.get('old')!.slides![1]);
  expect(patch.selection).toEqual(['old']);
  expect(b.get('old')).toMatchObject({x:56,y:140,w:1000,h:570,slidePlayback:'click'});
  expect(b.get('old')!.slides).toHaveLength(3);
  expect(b.list().every(i=>i.ly==='design')).toBe(true);
  b.undo();
  expect(b.list()).toEqual(old);
});

it('keeps explicit multi-output requests, rejects frame substitutes and ambiguous appends',()=>{
  const frames={op:'add_items',items:[{type:'frame'}]};
  expect(()=>scopeCreation(prompt,{message:'OK',actions:[frames]},false)).toThrow();
  expect(scopeCreation(prompt,{message:'OK',actions:[simple,frames]},false).actions).toEqual([simple]);
  expect(scopeCreation('Добавь два слайда',{message:'OK',actions:[simple]},false,[selected,{...selected,id:'other'}]).actions).toEqual([]);
  expect(slideRequest('Сделай презентацию и таблицу отдельно')).toBeUndefined();
  expect(slideRequest('Как создать презентацию?')).toBeUndefined();
  expect(slideRequest('Сделай презентацию синей')).toBeUndefined();
  expect(slideRequest('Добавь график на слайд')).toBeUndefined();
  expect(slideRequest('Create a presentation about tea')).toBe('new');
  expect(slideRequest('Add two more slides')).toBe('append');
});

it('protects existing objects, rejects foreign refs, bogus nesting and late failures atomically',()=>{
  const b=new Board();
  b.add({type:'frame',...presentationFrame('first'),id:'old',x:0,y:0,z:1});
  const a={...simple,id:'old'};
  expect(()=>prepare(b,[],[a])).toThrow();
  b.update('old',{lock:true});
  expect(()=>prepare(b,['old'],[a])).toThrow();
  b.update('old',{lock:false});
  const before=b.list();
  for(const invalid of [{},{op:'delete_items',ids:['old']},{items:[{type:'frame',slides:['x']}]},
    {items:[{type:'sticky',ref:'a'}],links:[{from:'a',to:'old'}]},{items:[{type:'mermaid',code:'bad',preview:'raw'}]}]){
    expect(()=>prepare(b,['old'],[{...a,slides:[{title:'OK'},invalid]}])).toThrow();
    expect(b.list()).toEqual(before);
  }
  const p=prepare(b,['old'],[a]);
  b.update('old',{text:'Changed'});
  expect(()=>p.commit()).toThrow();
  expect(b.get('old')!.text).toBe('Changed');
});

it.each(['bar','pie','radar','line','funnel'])('keeps linked %s charts on the slide, and supports independent charts',chart=>{
  const b=new Board(),block={kind:'chart',chart,title:'Напитки',rows};
  prepare(b,[],[{op:'add_slides',slides:[{title:'Продажи',blocks:[{...block,showTable:true}]},{blocks:[block]}]}]).commit();
  const tables=b.list().filter(i=>i.type==='table'),charts=b.list().filter(i=>i.chart);
  expect(tables).toHaveLength(1);
  expect(charts).toHaveLength(2);
  expect(charts[0].chart?.source).toBe(tables[0].id);
  expect(charts[1].chart?.source).toBeUndefined();
  expect(b.linkList()).toHaveLength(1);
  const id=tables[0].id;
  prepare(b,[id],[{op:'set_cells',id,cells:[{row:1,col:1,text:'86'}]}]).commit();
  expect(b.get(charts[0].id)?.chart?.series[0].values[0]).toBe(86);
  expect(b.get(charts[1].id)?.chart?.series[0].values[0]).toBe(10);
});

it('styles only selected cells and draws a linked chart from the original table',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'table',title:'Данные',rows}]}]).commit();
  const t=b.list().find(i=>i.type==='table')!,id=t.id;
  prepare(b,[id],[{op:'format_cells',id,cells:[{row:1,col:0}],fill:{color:'yellow'},horizontal:{color:'red'},vertical:{color:'blue'}},
    {op:'add_chart',id,chart:'bar'}]).commit();
  const edited=b.get(id)!;
  expect(edited.cellFmt?.[2]?.bg).toBe('yellow');
  expect(edited.cellFmt?.[3]?.bg).toBe(t.cellFmt?.[3]?.bg);
  expect(cellEdges(edited,2).left?.color).toBe('blue');
  expect(cellEdges(edited,2).bottom?.color).toBe('red');
  expect(cellEdges(edited,7)).toEqual(cellEdges(t,7));
  expect(b.list().find(i=>i.chart)?.chart?.source).toBe(id);
});

it('creates every native polygon, tuned geometry and two-point lines',()=>{
  const b=new Board();
  const items:unknown[]=POLYGONS.map(shape=>({type:'polygon',shape,textPaddingX:4,textPaddingY:2,sw:3,
    ...(shape==='star'&&{corners:8,rayDepth:32}),...(shape==='flowDocument'&&{waveHeight:18}),...(shape==='trapezoid'&&{shapeAngle:12})}));
  for(const type of ['line','arrow']) items.push({type,points:[[0,50],[100,0]]});
  prepare(b,[],[{op:'add_items',items}]).commit();
  expect(b.list().filter(i=>i.shape).map(i=>i.shape)).toEqual(POLYGONS);
  expect(b.list().find(i=>i.shape==='star')).toMatchObject({rayDepth:32,corners:8,sw:3,textPaddingX:4,textPaddingY:2});
  expect(b.list().find(i=>i.shape==='flowDocument')?.waveHeight).toBe(18);
  expect(b.list().slice(-2).map(itemKind)).toEqual(['line','arrow']);
});

it('only prepares the exact HTTPS embed from the current request',async()=>{
  const signal=new AbortController().signal;
  const item={type:'embed',url:'https://example.org/page'};
  const actions=[{op:'add_items',items:[item]}];
  await expect(renderDiagrams(actions,'Встрой https://example.org/page2',signal)).rejects.toThrow();
  const web=await renderDiagrams(actions,'Встрой '+item.url,signal);
  const b=new Board();
  prepare(b,[],actions,undefined,undefined,undefined,undefined,undefined,web).commit();
  expect(b.list()[0].webObject).toEqual({kind:'embed',url:item.url});
});

it('routes slide requests, selection, quantities and chart requests to the right instructions',async()=>{
  for(const q of [{prompt},{prompt:'make a deck about tea'},{prompt:'Ещё два',board:{selected:true,items:[selected]}},
    {prompt:'14',history:[{role:'user',text:prompt},{role:'assistant',text:'Сделать 6 или 14 слайдов?'}]}]){
    expect(await guide(q)).toContain('"op":"add_slides"');
  }
  expect(await systemPrompt({prompt:'Добавь слайды'})).toContain('по id текущей презентации');
  expect(await guide({prompt:'Построй график по этой таблице'})).toContain('"op":"add_chart"');
  expect(await guide({prompt:'Текстовая диаграмма'})).toContain('"type":"mermaid"');
});
