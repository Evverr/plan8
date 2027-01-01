import {arranged} from '../../server/mcp';
import {boundsOf,center,inkNodes} from '../canvas/geometry';
import type {Board} from '../model/board';
import {editTarget} from './apply';
import {calloutCard,family} from './family';
import {number,requireValue as check} from './properties';

// A composition positions logical objects by their centres. Keep a paired
// annotation together even for the standard row/grid/alignment operations.
export function compose(b:Board,ids:string[],a:Record<string,unknown>,implicit:Set<string>,zoom:number){
  const roots=new Set(ids);
  const items=ids.map(id=>{
    const item=b.get(id)!;
    check(!item.host&&!item.parent&&!item.inDoc&&!item.tie);
    if(item.type==='frame') check(family(b,[id]).every(i=>i.id===id||!roots.has(i.id)));
    const card=calloutCard(b,item);
    if(!card) return item;
    const tip=inkNodes(item)[1].p;
    const projected=[item,card].map(i=>({...i,x:tip.x+(i.x-tip.x)/zoom,y:tip.y+(i.y-tip.y)/zoom,w:i.w/zoom,h:i.h/zoom}));
    return {...item,...boundsOf(projected)!};
  });
  const box=boundsOf(items)!;
  const gap=number(a.gap??24,0,1e6);
  const x=a.x===undefined?undefined:number(a.x,-1e7,1e7);
  const y=a.y===undefined?undefined:number(a.y,-1e7,1e7);
  const positions=new Map<string,{x:number;y:number}>();
  if(a.layout==='circle'||a.layout==='path'){
    check(a.columns===undefined);
    const points=a.points;
    if(a.layout==='path') check(Array.isArray(points)&&points.length===items.length&&x===undefined&&y===undefined&&a.gap===undefined);
    else check(points===undefined);
    const diameter=Math.max(...items.map(i=>Math.hypot(i.w,i.h)));
    const radius=items.length===1?0:(diameter+gap)/(2*Math.sin(Math.PI/items.length));
    for(const [k,i] of items.entries()){
      const angle=2*Math.PI*k/items.length;
      const p=Array.isArray(points)?points[k]:[(x??center(box).x)+radius*Math.sin(angle),(y??center(box).y)-radius*Math.cos(angle)];
      check(Array.isArray(p)&&p.length===2);
      positions.set(i.id,{x:number(p[0],-1e7,1e7)-i.w/2,y:number(p[1],-1e7,1e7)-i.h/2});
    }
  }else{
    check(a.points===undefined&&['grid','row','column','left','center','right','top','middle','bottom'].includes(String(a.layout)));
    for(const [id,p] of arranged(items,a.layout as Parameters<typeof arranged>[1],gap,a.columns as number|undefined,x,y))
      positions.set(id,p);
  }
  for(const i of items){
    const p=positions.get(i.id)!,original=b.get(i.id)!;
    editTarget(b,i.id,{x:original.x+p.x-i.x,y:original.y+p.y-i.y},implicit,zoom);
  }
}
