import {expect,it} from 'vitest';
import {guide} from '../server/ai/guide';
import {prepare} from '../src/ai/actions';
import {selectionSnapshot} from '../src/ai/snapshot';
import {family} from '../src/ai/family';
import {inkNodes,pathCrosses} from '../src/canvas/geometry';
import type {Editor} from '../src/editor/editor';
import {Board} from '../src/model/board';
import {syncOps} from '../src/model/components';
import {STICKY_SWATCHES} from '../src/model/types';

function notes(){
  const b=new Board();
  for(const [k,color] of [undefined,'blue',STICKY_SWATCHES[5][0],'#123abc'].entries())
    b.add({id:'n'+k,type:'sticky',x:k*500,y:0,w:160,h:160,z:k,text:'Idea '+k,color});
  b.add({id:'pad',type:'sticky',pad:true,x:-500,y:0,w:160,h:160,z:5});
  return b;
}
function snapshot(b:Board,ids:string[],prompt=''){
  const ed={board:b,selection:new Set(ids),shown:()=>b.list()} as Editor;
  return selectionSnapshot(ed,{x:-2000,y:-2000},{x:2000,y:2000},prompt);
}
function pair(b:Board,id:string){
  const line=b.get(id)!,card=b.get(line.feedbackCard!)!;
  const part=(type:string)=>card.members!.map(k=>b.get(k)!).find(i=>i.type===type)!;
  return {line,card,label:part('text'),face:part('rect'),tip:inkNodes(line)[1].p};
}
const all=(b:Board)=>b.list().map(i=>i.id);
const mark={op:'add_callout',where:{kind:'sticky'},template:'{n}. {color}',lang:'ru'};
it('keeps the pointer clear of the adjacent mind branch when another side is free',()=>{
  const b=new Board();
  const node={type:'mind' as const,z:1,h:32};
  b.add({...node,id:'winter',x:1194,y:839,w:232,text:'Зимний корм'});
  b.add({...node,id:'summer',x:1094,y:798,w:332,text:'Летний корм'});
  b.add({...node,id:'parent',x:1476,y:818,w:176,text:'Рацион'});
  const p=prepare(b,all(b),[{op:'add_callout',target:'winter',text:'Зимой зайцы едят кору и молодые побеги.'}]);
  p.commit();
  const {line}=pair(b,p.selection[0]),path=inkNodes(line).map(n=>n.p);
  expect(pathCrosses(path,b.get('winter')!)).toBe(true);
  expect(pathCrosses(path,b.get('summer')!)).toBe(false);
  expect(pathCrosses(path,b.get('parent')!)).toBe(false);
});

it('annotates each matching sticker once, using real colours and the chosen layer',()=>{
  const b=notes(),before=b.list();
  const result=prepare(b,all(b),[mark],'layer');
  expect(result.selection).toHaveLength(4);
  result.commit();
  const pairs=result.selection.map(id=>pair(b,id));
  expect(pairs.map(p=>p.label.text)).toEqual(['1. Жёлтый','2. Голубой','3. Зелёный','4. #123ABC']);
  for(const [k,p] of pairs.entries()){
    expect(p.line).toMatchObject({ly:'layer',fo:.85,color:'#E9393F'});
    expect(p.face).toMatchObject({fo:.7,sc:'#E9393F',so:.4});
    expect(p.card.members).toHaveLength(2);
    const x=p.tip.x-k*500,y=p.tip.y;
    expect(Math.abs(x-80)+Math.abs(y-80)).toBeCloseTo(80);
    expect(Math.min(Math.abs(x-80),Math.abs(y-80))).toBeCloseTo(0);
    for(const target of before) expect(p.face.x>=target.x+target.w||p.face.x+p.face.w<=target.x||
      p.face.y>=target.y+target.h||p.face.y+p.face.h<=target.y).toBe(true);
  }
  b.undo();
  expect(b.list()).toEqual(before);
});
it('exposes one id from either part, moves the card, edits the colour, copies and deletes the whole pair only',()=>{
  const b=notes();
  const p=prepare(b,['n0'],[mark]);p.commit();
  const id=p.selection[0],old=pair(b,id);
  for(const part of [id,old.card.id,old.label.id]){
    const snap=snapshot(b,[part]);
    expect(snap.items).toHaveLength(1);
    expect(snap.items[0]).toMatchObject({id,selected:true,kind:'callout',text:'1. Жёлтый'});
  }
  prepare(b,[id],[{op:'update_items',changes:[{id,cardAt:[320,-190],text:'Check',color:'blue'}]}]).commit();
  const edited=pair(b,id);
  expect(edited.tip).toEqual(old.tip);
  expect(edited.label.text).toBe('Check');
  expect(edited.card).toMatchObject({x:320,y:-190});
  expect(edited.face.sc).toBe('#55ACFB');
  expect(edited.line.color).toBe('blue');
  expect(syncOps(b.list(),[]).change.size).toBe(0);
  prepare(b,[id],[{op:'apply',action:'add',ids:['$selection'],values:{x:100,y:50}}]).commit();
  expect(pair(b,id).card).toMatchObject({x:420,y:-140});
  expect(pair(b,id).tip.x).toBeCloseTo(old.tip.x+100);
  const copy=prepare(b,[id],[{op:'duplicate_items',ids:[id],independent:true,variants:[[{id,text:'Copy'}]]}]);
  copy.commit();
  const twin=pair(b,copy.copies[0]);
  expect(twin.label.text).toBe('Copy');
  expect(twin.card.id).not.toBe(old.card.id);
  const del=prepare(b,[id],[{op:'delete_items',ids:[id]}]);
  expect(()=>del.commit()).toThrow();
  del.commit(true);
  expect(b.get(old.card.id)).toBeUndefined();
  expect(b.get(old.label.id)).toBeUndefined();
  expect(b.get('n0')).toBeDefined();
  expect(family(b,[twin.line.id])).toHaveLength(4);
  b.undo();
  expect(pair(b,id).label.text).toBe('Check');
});
it('points at newly created objects using refs, respects selection, locks and atomic rollback',()=>{
  const b=notes();
  const result=prepare(b,all(b),[{...mark,ids:['$selection'],template:'{text} {size}'}],undefined,undefined,['n2']);
  result.commit();
  const id=result.selection[0],p=pair(b,id);
  expect(p.label.text).toBe('Idea 2 160 × 160');
  b.update(p.face.id,{lock:true});
  expect(()=>prepare(b,[id],[{op:'delete_items',ids:[id]}])).toThrow();
  expect(()=>prepare(b,['n0'],[{op:'add_callout',target:'n1'}])).toThrow();
  expect(()=>prepare(b,['n0'],[mark,{op:'add_callout',tip:[NaN,0]}])).toThrow();
  expect(()=>prepare(b,['n0'],[{...mark,template:'{due}'}])).toThrow();
  expect(b.list().filter(i=>i.feedbackCard)).toHaveLength(1);
  prepare(b,[],[{op:'add_items',items:[{type:'rect',ref:'new',text:'Step'}]},
    {op:'add_callout',target:'new',template:'{text}',ref:'mark'},
    {op:'update_items',changes:[{id:'mark',color:'#123456'}]}]).commit();
  expect(b.list().some(i=>i.feedbackCard&&i.color==='#123456')).toBe(true);
});
it('finds annotations by tip on a selected frame, without pulling in unrelated marks',()=>{
  const b=notes();
  b.add({id:'f',type:'frame',x:0,y:0,w:200,h:200,z:0,members:['n0']});
  prepare(b,all(b),[mark]).commit();
  expect(snapshot(b,['f'],'Удали выноски на фрейме').items.map(i=>i.kind)).toEqual(['frame','callout','sticky']);
  expect(snapshot(b,['f'],'Переименуй').items.map(i=>i.kind)).toEqual(['frame','sticky']);
});
it('draws a free pentagram from five editable arrows at fixed zoom',()=>{
  const b=new Board();
  const path=Array.from({length:6},(_,k)=>[500*Math.sin(k*4*Math.PI/5),-500*Math.cos(k*4*Math.PI/5)]);
  const p=prepare(b,[],path.slice(1).map((tip,k)=>({op:'add_callout',tail:path[k],tip,text:''})),
    undefined,undefined,[],undefined,undefined,undefined,undefined,2);
  p.commit();
  expect(p.selection).toHaveLength(5);
  p.selection.forEach((id,k)=>{
    const {line,tip,label}=pair(b,id),tail=inkNodes(line)[0].p;
    expect(label.text).toBe('');
    expect(tip.x).toBeCloseTo(path[k+1][0]);
    expect(tip.y).toBeCloseTo(path[k+1][1]);
    expect((tip.x+tail.x)/2).toBeCloseTo(path[k][0]);
    expect((tip.y+tail.y)/2).toBeCloseTo(path[k][1]);
  });
});
it('converts an existing chart to a funnel without losing series, id or table binding',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_blocks',blocks:[{kind:'chart',chart:'bar',title:'Sales',showTable:true,
    rows:[['Stage','Count'],['Start',120],['Paid',60]]}]}]).commit();
  const graph=b.list().find(i=>i.chart)!,source=graph.chart!.source!;
  const change=(chart:string)=>prepare(b,[graph.id],[{op:'update_items',changes:[{id:graph.id,chart}]}]);
  change('funnel').commit();
  expect(b.get(graph.id)?.chart).toEqual({...graph.chart,kind:'funnel'});
  const snap=snapshot(b,[graph.id]);
  expect(snap.items.some(i=>i.id===source)).toBe(false);
  expect(snap.items.find(i=>i.id===graph.id)).toMatchObject({chartData:{labels:['Start','Paid'],series:[{values:[120,60]}]}});
  expect(b.get(source)?.type).toBe('table');
  expect(()=>change('unsupported')).toThrow();
  expect(()=>change('radar')).toThrow();
});
it('combines callouts with sources, copies style to both parts and keeps the source on deletion',()=>{
  const b=notes();
  const p=prepare(b,all(b),[{op:'add_callout',ids:['n0','n1'],template:'{color}',lang:'en'}]);p.commit();
  const [a,c]=p.selection;
  expect(pair(b,a).label.text).toBe('Yellow');
  prepare(b,[a,c],[{op:'update_items',changes:[{id:a,color:'#112233'}]},
    {op:'apply',action:'style',source:a,ids:[c]}]).commit();
  expect(pair(b,c).face.sc).toBe('#112233');
  prepare(b,[a,'n0'],[{op:'group_items',ids:[a,'n0']}]).commit();
  const {line,card}=pair(b,a);
  expect(line.gp).toBeTruthy();
  expect(card.gp).toEqual(line.gp);
  prepare(b,[a],[{op:'delete_items',ids:[a]}]).commit(true);
  expect(b.get('n0')).toBeDefined();
});
it.each(['Покажи выносками все стикеры','Нарисуй выносками звезду','Label with arrows','Add a callout'])('routes %s to the annotation guide',async prompt=>{
  expect(await guide({prompt})).toContain('Выноски и свободные композиции');
});
it('uses the actual colour example and can find an existing annotation by its displayed text',async()=>{
  const b=notes();
  const doc=await guide({prompt:'Покажи выносками все стикеры и укажи их цвет'});
  const examples=[...doc.matchAll(/`(\{"op":"add_callout".*?\})`/g)].map(m=>JSON.parse(m[1]));
  const color=examples.find(a=>a.template==='{color}');
  expect(color).toBeDefined();
  const added=prepare(b,all(b),[color]);added.commit();
  const ids=added.selection;
  prepare(b,ids,[{op:'apply',action:'set',ids:['$selection'],where:{text:'Жёлтый'},values:{color:'purple'}}]).commit();
  expect(ids.filter(id=>b.get(id)?.color==='purple')).toEqual([ids[0]]);
  expect(pair(b,ids[0]).face.sc).toBe('#7E5CF9');
});
it.each(['Покажи где застревают заказы','По одному примеру из каждой ветки на слайд','Arrange as a clock'])('teaches generalization for %s',async prompt=>{
  expect(await guide({prompt})).toContain('Составные и открытые задачи');
});
