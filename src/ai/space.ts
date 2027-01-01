import type {Board} from '../model/board';
import {boundsOf,linkShape} from '../canvas/geometry';
import {comments,pinAt} from '../labs/comments';

const gap=32;
function obstacles(b:Board,own:Set<string>){
  const boxes=b.list().filter(i=>!own.has(i.id)).map(i=>boundsOf([i])!);
  for(const c of comments(b)){
    if(c.on&&own.has(c.on)) continue;
    const p=pinAt(c,id=>b.get(id));
    boxes.push({x:p.x-32,y:p.y-32,w:64,h:64});
  }
  for(const link of b.linkList()){
    if(own.has(link.from)||own.has(link.to)) continue;
    const shape=linkShape(link,id=>b.get(id));
    if(!shape) continue;
    const points=shape.curve??shape.pts;
    if(!points.length) continue;
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const x=Math.min(...xs),y=Math.min(...ys);
    boxes.push({x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y});
  }
  return boxes;
}

// Each obstacle forbids an interval of translations on either axis.
// Walk only the intervals connected to zero. This also finds gaps between objects.
function nearest(intervals:number[][]){
  let lo=0,hi=0;
  for(const [a,b] of intervals.sort((a,b)=>a[0]-b[0])){
    if(a>=hi) break;
    hi=Math.max(hi,b);
  }
  for(const [a,b] of intervals.sort((a,b)=>b[1]-a[1])){
    if(b<=lo) break;
    lo=Math.min(lo,a);
  }
  return hi<=-lo?hi:lo;
}

export function clearSpace(b:Board,ids:string[],attached:string[]=[]){
  const own=new Set([...ids,...attached]);
  const items=ids.flatMap(id=>b.get(id)??[]);
  const box=boundsOf(items);
  if(!box) return;
  const horizontal:number[][]=[],vertical:number[][]=[];
  for(const r of obstacles(b,own)){
    const l=Math.floor(r.x-box.x-box.w-gap),right=Math.ceil(r.x+r.w+gap-box.x);
    const t=Math.floor(r.y-box.y-box.h-gap),bottom=Math.ceil(r.y+r.h+gap-box.y);
    if(t<0&&bottom>0) horizontal.push([l,right]);
    if(l<0&&right>0) vertical.push([t,bottom]);
  }
  let dx=nearest(horizontal),dy=nearest(vertical);
  if(!dx||!dy) return;
  if(Math.abs(dx)<=Math.abs(dy)) dy=0;
  else dx=0;
  for(const i of items) b.update(i.id,{x:i.x+dx,y:i.y+dy});
  for(const l of b.linkList()) if(l.via&&own.has(l.from)&&own.has(l.to))
    b.updateLink(l.id,{via:l.via.map(p=>({x:p.x+dx,y:p.y+dy}))});
}
