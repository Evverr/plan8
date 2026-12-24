import {expect,it} from 'vitest';
import {systemPrompt,codexSlideFormat} from '../server/ai/protocol';
import {prepare} from '../src/ai/actions';
import {namedStyleRequest,scopeCreation} from '../src/ai/requestedBlock';
import {selectionSnapshot} from '../src/ai/snapshot';
import type {Editor} from '../src/editor/editor';
import {presentationFrame,slideGroups} from '../src/labs/presentation';
import {Board} from '../src/model/board';
import type {Item} from '../src/model/types';

const prompt='Сделай презентацию по образцу про открытие кафе';
const selected={id:'example',selected:true,kind:'presentation',activeSlide:2};
const title={title:'Новый заголовок'};
const action={op:'add_slides',slides:[title]};
const table={kind:'table',title:'Итоги',rows:[['Напиток','Кол-во'],['Кофе',12],['Чай',7]]};
const photo='data:image/png;base64,Y29mZmVl';
function fixture(){
  const b=new Board();
  const slides=['text','photo','stats'];
  const items:Item[]=slides.map((slideId,i)=>({id:'title'+i,type:'text',slideId,x:120+i*10,y:130,z:i+2,
    w:700,h:70,fs:42-i*4,ff:['onest','nunito','serif'][i],fw:700,ta:'center',tc:'#447788',text:'Прежний заголовок'}));
  items.push({type:'text',id:'body',x:130,y:260,w:640,h:120,z:6,fs:24,ff:'hand',tc:'#111122',text:'Прежнее описание'},
    {type:'rect',id:'accent',x:120,y:220,w:700,h:4,color:'blue',z:7},
    {type:'image',id:'pic',slideId:'photo',x:540,y:220,w:300,h:270,z:8,src:photo,rad:14},
    {type:'table',id:'numbers',slideId:'stats',x:150,y:220,w:680,h:240,z:9,cols:[440,240],rows:[80,80,80],
      fs:19,cells:['Старое','Кол-во','А', '555','Б','888'],cellFmt:[{bg:'red',fw:700},null,{tc:'blue'},null,null,null]});
  b.add({type:'frame',...presentationFrame('text'),id:'example',slides,x:100,y:100,z:1,color:'#FFFEEF',members:items.map(i=>i.id)});
  items.forEach(i=>b.add(i));
  const ed={board:b,selection:new Set(['example']),shown:()=>[b.get('example')!]} as Editor;
  const snapshot=selectionSnapshot(ed,{x:0,y:0},{x:800,y:450},prompt);
  const scope=snapshot.items.map(i=>i.id);
  return {b,snapshot,scope};
}
function pages(b:Board,id:string){
  return [...slideGroups(b,b.get(id)!).values()].map(group=>[...group].map(key=>b.get(key)!));
}

function existing(){
  const {b,scope}=fixture();
  b.update('example',{text:'Шаблон'});
  const deck:Item={type:'frame',...presentationFrame('one'),id:'coffee',text:'Кофейня',slides:['one','two','three'],
    x:1020,y:100,z:10,members:['a','data','b','picture','c','description'],slideEffect:'rise'};
  const heading:Item={type:'text',id:'a',x:1040,y:120,w:700,h:80,z:11,fs:28,text:'Продажи',slideId:'one'};
  b.add(deck);
  b.add(heading);
  b.add({type:'table',id:'data',x:1040,y:240,w:600,h:200,z:12,cols:[300,300],rows:[100,100],
    cells:['Кофе','Чашки','Раф','120'],slideId:'one'});
  b.add({...heading,id:'b',text:'Бариста',slideId:'two'});
  b.add({type:'image',id:'picture',x:1120,y:220,w:200,h:180,z:13,slideId:'two',src:photo+'other'});
  b.add({...heading,id:'c',text:'Адрес',slideId:'three'});
  b.add({...heading,id:'description',y:280,fs:16,text:'На площади',slideId:'three',rs:[{s:0,e:2,l:'https://example.org'}]});
  const ed={board:b,selection:new Set([deck.id]),shown:()=>b.list()} as Editor;
  const refs=new Map<string,string>();
  const prompt='Переоформи эту презентацию по образцу слева';
  const s=selectionSnapshot(ed,{x:0,y:0},{x:2000,y:640},prompt,ed.selection,undefined,refs);
  const ids=s.items.map(i=>i.id);
  const command={op:'restyle_slides',id:deck.id,template:{id:'near:1'}};
  const apply=(ops:unknown,keys=ids)=>prepare(b,keys,ops,undefined,undefined,[deck.id],undefined,undefined,undefined,refs);
  return {b,deck,ids,s,refs,prompt,command,apply,scope};
}

it('uses the named deck outside the viewport for restyling, creation or appending',async()=>{
  const {b,deck,command}=existing();
  b.update('example',{text:'Презентация2'});
  b.add({...deck,id:'closer',text:'Презентация',x:1140,y:620,members:[]});
  const ed={board:b,selection:new Set([deck.id]),shown:()=>b.list()} as Editor;
  for(const prompt of ['Возьми стиль у Презентация2','Создай презентацию про чай в стиле Презентация2',
    'Добавь два слайда в стиле Презентация2']){
    const refs=new Map<string,string>();
    const s=selectionSnapshot(ed,{x:1010,y:10},{x:1900,y:760},prompt,ed.selection,undefined,refs);
    expect([...refs.values()]).toEqual(['example']);
    expect(s.nearby?.[0].byName).toBe(true);
    expect(s.items.some(i=>i.id==='example')).toBe(false);
    const literal=namedStyleRequest(prompt,false,s.items,s.nearby);
    if(prompt.startsWith('Возьми')){
      expect(literal?.actions).toEqual([command]);
      const pending=prepare(b,s.items.map(i=>i.id),literal!.actions,undefined,undefined,[deck.id],undefined,undefined,undefined,refs);
      pending.commit();
      expect(b.get('a')?.ff).toBe('serif');
      expect(b.get('example')?.text).toBe('Презентация2');
    }else{
      expect(literal).toBeUndefined();
      const reply=scopeCreation(prompt,{message:'OK',actions:[action]},false,s.items,s.nearby);
      expect(reply.actions[0]).toMatchObject({template:{id:'near:1'}});
      expect(await systemPrompt({prompt,board:s})).toContain('byName=true');
    }
  }
});

it('restyles an existing deck from a neighboring template, keeping identities, order and editable contents',async()=>{
  const {b,deck,s,refs,prompt,command,apply,scope}=existing();
  expect(s.nearby).toHaveLength(1);
  expect(refs.get('near:1')).toBe('example');
  expect(JSON.stringify(s.nearby)).not.toMatch(/Прежний|555|data:image|"example"/);
  expect(s.nearby![0].slideExamples?.map(i=>i.role)).toEqual(['text','image','table']);
  const reply={actions:[command],message:'OK'};
  expect(scopeCreation(prompt,reply,false,s.items,s.nearby)).toEqual(reply);
  expect(scopeCreation(prompt,{...reply,actions:[action]},false,s.items,s.nearby).actions).toEqual([]);
  expect(await systemPrompt({prompt,board:s})).toContain('restyle_slides');
  const before=b.list(),pending=apply([command]);
  expect(b.list()).toEqual(before);
  expect(pending.selection).toEqual(['coffee']);
  pending.commit();
  expect(b.list()).toHaveLength(before.length);
  for(const id of scope) expect(b.get(id)).toEqual(before.find(i=>i.id===id));
  expect(b.get('coffee')).toMatchObject({...deck,color:'#FFFEEF'});
  expect(b.get('a')).toMatchObject({text:'Продажи',ff:'serif',x:1060,y:130,fs:34});
  expect(b.get('data')).toMatchObject({cells:['Кофе','Чашки','Раф','120'],fs:19});
  expect(b.get('data')?.cellFmt?.[0]).toMatchObject({bg:'red',fw:700});
  expect(b.get('picture')).toMatchObject({rad:14,src:photo+'other',x:1460,y:220});
  expect(b.get('b')).toMatchObject({text:'Бариста',ff:'nunito'});
  expect(b.get('c')).toMatchObject({text:'Адрес',ff:'onest'});
  expect(b.get('description')).toMatchObject({text:'На площади',ff:'hand',rs:[{s:0,e:2,l:'https://example.org'}]});
  b.undo();
  expect(b.list()).toEqual(before);
});

it('accepts two selected presentations and fails atomically on locks, partial targets or mixed operations',()=>{
  const {b,ids,deck,command,apply,scope}=existing();
  const before=b.list();
  expect(()=>apply([command],ids.filter(id=>id!=='c'))).toThrow();
  expect(()=>apply([command,{op:'apply',action:'set',ids:['a'],values:{text:'bad'}}])).toThrow();
  expect(()=>apply([{...command,template:{id:deck.id}}])).toThrow();
  expect(()=>apply([{...command,template:{id:'example'}}])).toThrow();
  expect(b.list()).toEqual(before);
  const named={...command,template:{id:'example',slides:[2,1],mode:'cycle'}};
  const both=[{...selected,text:'Зима'},{...selected,id:'coffee',text:'Кофейня'}];
  const prompt='Возьми оформление из презентации «Зима» и примени его к презентации «Кофейня». Сохрани порядок слайдов.';
  const valid={actions:[named],message:'OK'};
  expect(scopeCreation(prompt,valid,false,both)).toEqual(valid);
  const swapped={actions:[{...named,id:'example',template:{id:'coffee'}}],message:'OK'};
  expect(scopeCreation(prompt,swapped,false,both).actions).toEqual([]);
  expect(scopeCreation('Перенеси оформление с одной презентации на другую',valid,false,both).actions).toEqual([]);
  b.update('c',{lock:true});
  expect(()=>prepare(b,[...ids,...scope],[named])).toThrow();
  expect(b.get('coffee')).toEqual(before.find(i=>i.id==='coffee'));
  b.update('c',{lock:undefined});
  prepare(b,[...ids,...scope],[named]).commit();
  expect(b.get('a')?.ff).toBe('nunito');
  expect(b.get('b')?.ff).toBe('onest');
  expect(b.get('c')?.ff).toBe('nunito');
  expect(b.get('example')).toEqual(before.find(i=>i.id==='example'));
});

it('matches three example roles out of order, styles new editable contents and leaves samples unchanged',()=>{
  const {b,snapshot,scope}=fixture(),before=b.list();
  expect(snapshot.items[0].slideExamples).toEqual([{slide:1,role:'text'},{slide:2,role:'image'},{slide:3,role:'table'}]);
  expect(JSON.stringify(snapshot)).not.toContain(photo);
  const pending=prepare(b,scope,[{...action,template:{id:'example'},slides:[
    {title:'Итоги',blocks:[table]},{...title,text:'Выбор места'},{...title,imageId:'pic'}
  ]}],undefined,{x:1600,y:360});
  expect(b.list()).toEqual(before);
  pending.commit();
  const id=pending.slideView!.id,deck=b.get(id)!;
  const [stats,text,image]=pages(b,id);
  expect(deck.color).toBe('#FFFEEF');
  expect(stats.find(i=>i.type==='text')).toMatchObject({text:'Итоги',ff:'serif',fs:34,x:deck.x+40});
  expect(stats.find(i=>i.type==='table')).toMatchObject({x:deck.x+50,y:deck.y+120,w:680,h:240,fs:19,
    cols:[440,240],cells:['Напиток','Кол-во','Кофе','12','Чай','7']});
  expect(stats.find(i=>i.type==='table')!.cellFmt?.[0]).toMatchObject({bg:'red',fw:700});
  expect(text.find(i=>i.text===title.title)).toMatchObject({ff:'onest',tc:'#447788',fw:700,fs:42,x:deck.x+20,y:deck.y+30,ta:'center'});
  expect(text.find(i=>i.text==='Выбор места')).toMatchObject({ff:'hand',fs:24,x:deck.x+30,y:deck.y+160});
  expect(text.find(i=>i.type==='rect')).toMatchObject({w:700,h:4,color:'blue'});
  expect(image.find(i=>i.type==='image')).toMatchObject({x:deck.x+440,y:deck.y+120,src:photo,rad:14});
  expect(JSON.stringify([stats,text,image])).not.toContain('Прежн');
  expect(before.map(i=>b.get(i.id))).toEqual(before);
  b.undo();
  expect(b.list()).toEqual(before);
});

it('cycles only the designated examples, honours explicit overrides and scales to the destination',()=>{
  const {b,scope}=fixture();
  b.add({type:'frame',...presentationFrame('start'),id:'target',x:2000,y:50,z:10,w:400,h:225});
  prepare(b,[...scope,'target'],[{...action,id:'target',template:{id:'example',slides:[3,1],mode:'cycle'},
    slides:[title,title,title,{...title,templateSlide:3}]}]).commit();
  const headings=pages(b,'target').map(items=>items.find(i=>i.type==='text')!);
  expect(headings.map(i=>i.ff)).toEqual(['serif','onest','serif','serif']);
  expect(headings[0]).toMatchObject({x:2020,y:65,fs:17});
  expect(b.get('example')!.slides).toHaveLength(3);
});

it('reuses a shape with its own text insets, without transferring its original words',()=>{
  const {b,scope}=fixture();
  b.update('body',{type:'rect',rad:15,textPaddingX:14,textPaddingY:9,color:'green'});
  const pending=prepare(b,scope,[{...action,template:{id:'example',slides:[1]},slides:[{...title,text:'Новый текст'}]}]);
  pending.commit();
  const [slide]=pages(b,pending.slideView!.id);
  expect(slide.find(i=>i.text==='Новый текст')).toMatchObject({type:'rect',color:'green',rad:15,textPaddingX:14,textPaddingY:9,
    w:640,h:120,fs:24,ff:'hand'});
});

it('keeps a distinct table caption in the sample footprint',()=>{
  const {b,scope}=fixture();
  const pending=prepare(b,scope,[{...action,template:{id:'example'},slides:[{...title,blocks:[table]}]}]);
  pending.commit();
  const deck=b.get(pending.slideView!.id)!;
  const stats=pages(b,deck.id)[0].find(i=>i.type==='table')!;
  const caption=b.list().find(i=>i.tie===stats.id)!;
  expect(caption).toMatchObject({text:'Итоги',x:stats.x,y:deck.y+120,w:stats.w});
  expect(stats.y+stats.h).toBeCloseTo(deck.y+360,0);
  expect(stats.cellFmt?.[0]).toMatchObject({bg:'red',fw:700});
});

it('maps two points to separate captions on one line and keeps unmatched lists together',()=>{
  const b=new Board();
  b.add({type:'frame',...presentationFrame('one'),id:'ref',x:0,y:0,z:1,members:['head','left','right','box']});
  b.add({id:'head',type:'text',x:83,y:51,z:2,w:289,h:82,fs:64,tc:'teal',text:'Пример',autoWidth:true});
  for(const [i,id] of ['left','right'].entries()) b.add({id,type:'text',x:148+i*97,y:159,z:i+3,w:73,h:21,fs:16,
    text:'Подпись',autoWidth:true,ff:i?'onest':'inter'});
  b.add({id:'box',type:'rect',x:564,y:324,z:5,w:180,h:110,color:'blue',rad:20});
  const points=['Кофе','Чай'];
  const pending=prepare(b,b.list().map(i=>i.id),[{...action,template:{id:'ref'},slides:[
    {title:'Кафе',bullets:points},{title:'Меню',bullets:[...points,'Сок']}
  ]}]);
  pending.commit();
  const deck=b.get(pending.slideView!.id)!;
  const [pair,list]=pages(b,deck.id);
  expect(pair.find(i=>i.text==='Кафе')).toMatchObject({x:deck.x+83,y:deck.y+51,fs:64,tc:'teal'});
  const left=pair.find(i=>i.text==='Кофе')!,right=pair.find(i=>i.text==='Чай')!;
  expect(left).toMatchObject({x:deck.x+148,y:deck.y+159,fs:16,ff:'inter'});
  expect(right).toMatchObject({x:deck.x+245,y:deck.y+159,fs:16,ff:'onest'});
  expect(left.ls).toBeUndefined();
  expect(right.x-left.x-left.w).toBeCloseTo(24);
  expect(pair.find(i=>i.type==='rect')).toMatchObject({x:deck.x+564,y:deck.y+324,color:'blue',rad:20});
  expect(list.find(i=>i.ls==='bullet')?.text).toBe('Кофе\nЧай\nСок');
});

it('requires accessible examples and photos, never silently creates fallback slides from a bad reference',()=>{
  const {b,scope}=fixture(),before=b.list();
  for(const template of [{id:'external'},{id:'example',slides:[4]},{id:'example',slides:[1,1]},{id:'example',mode:'other'}])
    expect(()=>prepare(b,scope,[{...action,template}])).toThrow();
  expect(()=>prepare(b,['example'],[{...action,template:{id:'example'}}])).toThrow();
  expect(()=>prepare(b,scope,[{...action,template:{id:'example',slides:[2]},slides:[{...title,templateSlide:1}]}])).toThrow();
  expect(()=>prepare(b,['example'],[{...action,slides:[{imageId:'pic'}]}])).toThrow();
  expect(b.list()).toEqual(before);
});

it('resolves the sample separately from the target, asks if ambiguous and keeps regular requests intact',async()=>{
  const reply={message:'OK',actions:[action]};
  expect(scopeCreation(prompt,reply,false,[selected]).actions).toEqual([{...action,template:{id:'example',mode:'match'}}]);
  expect(scopeCreation('Добавь два слайда по образцу этого слайда',reply,false,[selected]).actions)
    .toEqual([{...action,id:'example',template:{id:'example',slides:[2],mode:'match'}}]);
  expect(scopeCreation('Make a presentation like this slide',reply,true,[selected]).actions)
    .toEqual([{...action,template:{id:'example',slides:[2],mode:'match'}}]);
  expect(scopeCreation(prompt,reply,false,[selected,{...selected,id:'two'}]).actions).toEqual([]);
  expect(scopeCreation('Сделай презентацию в стиле минимализма',reply,false).actions).toEqual([action]);
  expect(codexSlideFormat({prompt},true)).toBeUndefined();
  const instructions=await systemPrompt({prompt,board:{items:[selected]}});
  for(const term of ['templateSlide','imageId','slideExamples','"action":"style"']) expect(instructions).toContain(term);
  expect(await systemPrompt({prompt:'Оформи вторую фигуру как первую'})).toContain('"action":"style"');
  expect(await systemPrompt({prompt:'Сделай его синим'})).not.toContain('"action":"style"');
});

it('copies compatible styles outside presentations, preserving the recipients, their contents and geometry',()=>{
  const b=new Board();
  b.add({type:'rect',id:'sample',x:0,y:0,w:200,h:80,z:1,text:'Вчера',color:'blue',tc:'#445566',fs:22,ff:'onest',textPaddingX:8});
  b.add({type:'ellipse',id:'target',x:350,y:30,w:150,h:120,z:2,text:'Завтра',color:'red'});
  const sample=b.get('sample');
  const command={op:'apply',action:'style',source:'sample',ids:['$selection']};
  expect(()=>prepare(b,['target'],[command])).toThrow();
  prepare(b,['sample','target'],[command]).commit();
  expect(b.get('sample')).toEqual(sample);
  expect(b.get('target')).toMatchObject({type:'ellipse',x:350,y:30,w:150,h:120,text:'Завтра',color:'blue',tc:'#445566',ff:'onest',fs:22,textPaddingX:8});
});
