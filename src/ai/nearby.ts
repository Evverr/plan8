import type {Board} from '../model/board';
import type {Item} from '../model/types';
import {itemKind,styleParts} from './apply';
import {slideExamples} from './slideTemplates';
import {activeSlide} from '../labs/presentation';
import {asksForSample} from './requestedBlock';
import {referenceName,titleKey} from './referenceNames';

type Point={x:number;y:number};
const sides={
  left:/слева|лево(?:го|й|му)|\bleft\b/i,
  right:/справа|право(?:го|й|му)|\bright\b/i,
  above:/сверху|выше|над (?:ним|ней)|\babove\b/i,
  below:/снизу|ниже|под (?:ним|ней)|\bbelow\b/i,
};
type Side=keyof typeof sides;

export function nearbyRequest(prompt:string){
  const q=prompt.replace(/«[^»]*»|"[^"]*"|“[^”]*”/gu,'');
  if(/без (?:образц|шаблон)|не (?:бери|используй|копируй)|without (?:a )?template/i.test(q)) return;
  const directions=(Object.keys(sides) as Side[]).filter(side=>sides[side].test(q));
  const adjacent=/сосед|по соседству|окружающ|вокруг|рядом стоящ|\b(?:neighbou?rs?|neighbou?ring|nearby|surrounding|adjacent|next to)\b/i.test(q);
  const sample=asksForSample(q)||/стил|оформлен|оформи|шаблон|(?:бери|перенеси|скопируй|возьми) (?:цвет|шрифт|заливку)|style|match|like the|same (?:colou?r|font|fill)/i.test(q);
  const spatial=directions.length||/рядом|поблизости|\bnear\b/i.test(q);
  const read=/что |како|чем |сравни|из (?:текста|таблиц|стикер)|возьми|бери|посмотр|прочитай|\b(?:which|what|compare|read|take|using|from)\b/i.test(q);
  const name=referenceName(prompt);
  if(!name&&!adjacent&&!(spatial&&(sample||read))&&!(sample&&/шаблон|референс|образц|образец|template|reference|как у |[«"“]/i.test(prompt))) return;
  return {side:directions.length===1?directions[0]:undefined,sample:sample||!!name,spatial:!!spatial||adjacent,name};
}

// Keep the real keys on this client for this request only. A reference is not an
// editable ID. In particular, never expose the children of an adjacent deck.
export function nearbyObjects(board:Board,shown:Item[],roots:Item[],own:ReadonlySet<string>,start:Point,end:Point,
  prompt:string,request:NonNullable<ReturnType<typeof nearbyRequest>>,refs?:Map<string,string>,hidden:ReadonlySet<string>=new Set(),reference?:string){
  const nested=new Set<string>();
  for(const i of shown) if(i.slides?.length&&!i.members?.some(id=>own.has(id)))
    for(const id of i.members??[]) nested.add(id);
  const bounds=roots.reduce((r,i)=>({x:Math.min(r.x,i.x),y:Math.min(r.y,i.y),
    right:Math.max(r.right,i.x+i.w),bottom:Math.max(r.bottom,i.y+i.h)}),
    {x:Infinity,y:Infinity,right:-Infinity,bottom:-Infinity});
  const titles=new Map<string,string>();
  for(const i of shown) if(i.tie&&i.hd&&i.text&&!i.hid&&!i.stowed) titles.set(i.tie,i.text);
  const q=prompt.toLowerCase(),name=request.name;
  const candidates=shown.flatMap(i=>{
    if(reference&&i.id!==reference) return [];
    if(own.has(i.id)||(!reference&&nested.has(i.id))||i.members?.some(id=>hidden.has(id))||i.hid||i.host||i.stowed||i.inDoc||i.tie) return [];
    const onScreen=i.x+i.w>=start.x&&i.y+i.h>=start.y&&i.x<=end.x&&i.y<=end.y;
    if(!onScreen&&!name&&!reference) return [];
    const card=styleParts(board,i);
    const label=card?.label.text??titles.get(i.id)??i.text;
    const key=name&&label&&label.length<=320?titleKey(label):undefined;
    const match=key&&key===name?.full?2:key&&key===name?.key?1:0;
    if(!reference&&!match&&(!onScreen||name?.explicit)) return [];
    const dx=i.x+i.w/2-(bounds.x+bounds.right)/2,dy=i.y+i.h/2-(bounds.y+bounds.bottom)/2;
    const gx=Math.max(0,bounds.x-i.x-i.w,i.x-bounds.right);
    const gy=Math.max(0,bounds.y-i.y-i.h,i.y-bounds.bottom);
    const side:Side=(gx||gy?gx>=gy:Math.abs(dx)>=Math.abs(dy))?(dx<0?'left':'right'):(dy<0?'above':'below');
    if(!match&&request.side&&request.side!==side) return [];
    const named=!!match||!!label&&label.length>=3&&q.includes(label.trim().toLowerCase());
    if(!request.spatial&&roots.length>1&&!named) return [];
    return [{i,card,side,named,match,label,distance:Math.hypot(gx,gy)}];
  });
  const best=candidates.reduce((n,i)=>Math.max(n,i.match),0);
  const matches=candidates.filter(i=>i.match===best);
  return matches.filter(i=>!request.side||matches.length===1||i.side===request.side)
    .sort((a,b)=>Number(b.named)-Number(a.named)||a.distance-b.distance).slice(0,8)
    .map(({i,card,side,distance,match,label},index)=>{
      const ref='near:'+(index+1);
      refs?.set(ref,i.id);
      const {type,x,y,w,h,emoji,icon}=i;
      const {color,fo,sc,so,sw,rad,shape}=card?.face??i;
      const {tc,fs,ff,fw}=card?.label??i;
      const deck=i.slides?.length&&!i.fold;
      const members=deck?new Map((i.members??[]).map(id=>[id,board.get(id)] as const)
        .filter((pair):pair is readonly [string,Item]=>!!pair[1])):undefined;
      return {ref,side,distance:Math.round(distance),kind:itemKind(i),type,x,y,w,h,color,tc,fs,ff,fw,fo,sc,so,sw,rad,shape,emoji,icon,
        byName:match?true:undefined,text:label?.slice(0,160),rowCount:i.rows?.length,columnCount:i.cols?.length,
        cells:!request.sample?i.cells?.slice(0,12).map(c=>c.slice(0,60)):undefined,
        slideCount:i.slides?.length,activeSlide:deck?i.slides!.indexOf(activeSlide(board,i))+1:undefined,
        slideExamples:members?slideExamples(i,members).slice(0,12):undefined};
    });
}
