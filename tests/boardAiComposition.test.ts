import {expect,it} from 'vitest';
import {guide} from '../server/ai/guide';
import {prepare} from '../src/ai/actions';
import {center,inkNodes} from '../src/canvas/geometry';
import {Board} from '../src/model/board';

function scene(){
  const b=new Board();
  prepare(b,[],[{op:'add_items',items:[{type:'sticky',text:'Note'},{type:'task',text:'Task'},
    {type:'rect',text:'Shape'},{type:'card',text:'Card'}]}]).commit();
  const ids=b.list().filter(i=>!i.host).map(i=>i.id);
  return {b,ids};
}
it('composes different kinds in a ring in the requested order, keeping card contents together',()=>{
  const {b,ids}=scene();
  const source=b.list();
  const child=source.find(i=>i.host&&i.type==='text')!;
  const card=b.get(child.host!)!;
  prepare(b,ids,[{op:'arrange_items',ids,layout:'circle',x:100,y:200}]).commit();
  const [top,right,bottom,left]=ids.map(id=>center(b.get(id)!));
  expect(top.x).toBeCloseTo(100);
  expect(top.y).toBeLessThan(200);
  expect(right.x).toBeGreaterThan(100);
  expect(right.y).toBeCloseTo(200);
  expect(top.y+bottom.y).toBeCloseTo(400);
  expect(left.x+right.x).toBeCloseTo(200);
  expect(b.get(child.id)!.x-b.get(card.id)!.x).toBeCloseTo(child.x-card.x);
  b.undo();
  expect(b.list()).toEqual(source);
});
it('follows a custom path, preserving annotations, and rejects missing centres without partial changes',()=>{
  const {b,ids}=scene();
  const pair=prepare(b,ids,[{op:'add_callout',target:ids[0],text:'Check'}]);pair.commit();
  const id=pair.selection[0],line=b.get(id)!,card=b.get(line.feedbackCard!)!;
  const steps={op:'arrange_items',ids:[id,ids[1]],layout:'path',points:[[100,300],[400,50]]};
  expect(()=>prepare(b,[...ids,id],[{...steps,points:[[10,20]]}])).toThrow();
  expect(b.get(id)).toEqual(line);
  prepare(b,[...ids,id],[steps]).commit();
  expect(center(b.get(ids[1])!)).toEqual({x:400,y:50});
  const tip=inkNodes(b.get(id)!)[1].p,old=inkNodes(line)[1].p;
  expect(tip.x-old.x).toBeCloseTo(b.get(card.id)!.x-card.x);
  expect(tip.y-old.y).toBeCloseTo(b.get(card.id)!.y-card.y);
});
it('executes the free layout example loaded by the skill',async()=>{
  const doc=await guide({prompt:'Расставь по кругу'});
  const example=doc.match(/`(\{"op":"arrange_items",.*?"circle".*?\})`/);
  expect(example).toBeTruthy();
  const {b,ids}=scene();
  prepare(b,ids,[JSON.parse(example![1])]).commit();
  expect(center(b.get(ids[0])!).x).toBeCloseTo(center(b.get(ids[2])!).x);
});

it('preserves a compact two-row layout beside a table while avoiding actual collisions',()=>{
  const b=new Board();
  prepare(b,[],[{op:'add_items',items:[{type:'table',cols:3,rows:2,x:420,y:360}]}]).commit();
  const table=b.list()[0];
  const items=Array.from({length:6},(_,i)=>({type:'sticky',x:420+i%3*125,y:470+Math.floor(i/3)*125,w:110,h:110}));
  const add=(notes:typeof items)=>prepare(b,[table.id],[{op:'add_items',items:notes}]).commit();
  add(items);
  const notes=b.list().filter(i=>i.type==='sticky'),first=notes[0];
  expect(first.y).toBeGreaterThanOrEqual(table.y+table.h);
  expect(notes.map(i=>[i.x-first.x,i.y-first.y])).toEqual([[0,0],[125,0],[250,0],[0,125],[125,125],[250,125]]);
  b.undo();
  add([items[0],items[0]]);
  const [a,c]=b.list().filter(i=>i.type==='sticky');
  expect(c.y).toBeGreaterThanOrEqual(a.y+a.h);
});

it('accepts explicit vertical centering for a clock, preserving the order and a single undo',()=>{
  const b=new Board();
  const items=Array.from({length:12},(_,i)=>({type:'sticky',text:String(i||12),w:110,h:110,fs:40,ta:'center',va:'middle'}));
  const action={op:'add_items',items};
  const layout={op:'arrange_items',ids:['$result'],layout:'circle',x:600,y:400,gap:30};
  prepare(b,[],[action,layout]).commit();
  expect(b.list()).toHaveLength(12);
  const radius=400-center(b.list()[0]).y;
  expect(radius).toBeGreaterThan(110);
  for(const it of b.list()){
    const angle=Number(it.text)*Math.PI/6;
    expect(center(it).x).toBeCloseTo(600+radius*Math.sin(angle));
    expect(center(it).y).toBeCloseTo(400-radius*Math.cos(angle));
    expect(it.va).toBeUndefined();
    expect(it.ta).toBe('center');
  }
  b.undo();
  expect(b.list()).toHaveLength(0);
  expect(()=>prepare(b,[],[{...action,items:[items[0],{...items[1],va:'left'}]}])).toThrow();
  expect(b.list()).toHaveLength(0);
});
