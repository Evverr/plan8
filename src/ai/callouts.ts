import {center,inkNodes,pathCrosses,type Point,type Rect} from '../canvas/geometry';
import {feedbackFit,feedbackGrowth,feedbackLayout,feedbackPort,feedbackStroke,FEEDBACK_RED,placeFeedback} from '../labs/feedbackArrow';
import {labOn} from '../labs/labs';
import {syncOps} from '../model/components';
import {DEFAULTS,INK_COLORS,uid,type Item} from '../model/types';
import type {Board} from '../model/board';
import {calloutCard} from './family';
import {editItem,number,requireValue as check} from './properties';

type Data=Record<string,unknown>;
const coord=(v:unknown)=>number(v,-1e7,1e7);
function point(v:unknown){
  check(Array.isArray(v)&&v.length===2);
  return {x:coord(v[0]),y:coord(v[1])};
}
function ink(v:unknown){
  check(typeof v==='string'&&(Object.hasOwn(INK_COLORS,v)||/^#[0-9a-f]{6}$/i.test(v)));
  return v;
}
const directions={right:[1,0],left:[-1,0],top:[0,-1],bottom:[0,1]} as const;
function sides(side:unknown){
  if(side===undefined) return Object.values(directions);
  check(typeof side==='string'&&Object.hasOwn(directions,side));
  return [directions[side as keyof typeof directions]];
}

// Work at 100% like the pen tool, even in fixed-size mode. Only the tip is
// anchored in board coordinates. Try nearby gaps before extending the tail.
function automatic(b:Board,region:Rect,w:number,h:number,side:unknown,z:number,options:{skip?:string;target?:string;face?:Point}){
  const {skip,target,face}=options;
  const choices=sides(side),c=center(region);
  const boxes=b.list().filter(i=>!i.host&&!i.stowed&&!i.hid&&i.id!==skip&&!i.feedbackCard&&
    !(i.type==='frame'&&!i.inst&&region.x>=i.x&&region.y>=i.y&&region.x+region.w<=i.x+i.w&&region.y+region.h<=i.y+i.h));
  let best,least=Infinity;
  for(const gap of [96,180,300,480,720]) for(const offset of [0,1,-1,2,-2]) for(const [dx,dy] of choices){
    const tip={x:c.x+dx*region.w/2,y:c.y+dy*region.h/2};
    const pos={x:tip.x+dx*(gap+w/2)-w/2+dy*offset*(w+12),y:tip.y+dy*(gap+h/2)-h/2+dx*offset*(h+12)};
    const x=tip.x+(pos.x-tip.x)/z,y=tip.y+(pos.y-tip.y)/z;
    let hits=boxes.reduce((sum,i)=>sum+Number(x<i.x+i.w+6&&x+w/z+6>i.x&&y<i.y+i.h+6&&y+h/z+6>i.y),0);
    // Prefer a clear pointer, but never cover a label with the card to achieve it.
    if(!hits&&target&&face){
      const cx=pos.x+w/2,cy=pos.y+h/2;
      const port=feedbackPort({x:tip.x-cx,y:tip.y-cy},{w:w-2*face.x,h:h-2*face.y});
      const path=[tip,{x:tip.x+(cx+port.x-tip.x)/z,y:tip.y+(cy+port.y-tip.y)/z}];
      if(boxes.some(i=>i.id!==target&&pathCrosses(path,i))) hits=.5;
    }
    if(!hits) return {tip,pos};
    if(hits<least){least=hits;best={tip,pos};}
  }
  return best!;
}

function sync(b:Board,card:Item,parts:Item[]){
  const ops=syncOps([card,...parts],[]);
  for(const [id,change] of ops.change){
    check(id===card.id||parts.some(p=>p.id===id));
    b.update(id,change);
  }
  for(const child of ops.add){
    check(!b.get(child.id)&&child.host===card.id);
    b.add(child);
  }
}

export function addCallout(b:Board,item:Item|undefined,a:Data,text:string,layer:string|undefined,z:number){
  check(labOn('feedbackArrow'));
  check(item ? a.tip===undefined : a.tip!==undefined);
  const color=ink(a.color??FEEDBACK_RED),layout=feedbackLayout(text,color);
  const {w,h}=layout.frame,grow=feedbackGrowth(layout.parts,layout.parts[1]);
  const region=item??{...point(a.tip),w:0,h:0};
  const size={w:w+grow.w,h:h+grow.h};
  let tip:Point,pos:Point;
  if(a.tail!==undefined){
    check(!item&&a.side===undefined);
    const tail=point(a.tail);
    tip=point(a.tip);
    const d={x:(tip.x-tail.x)*z,y:(tip.y-tail.y)*z};
    check(Math.hypot(d.x,d.y)>0);
    const port=feedbackPort(d,{w:size.w-2*layout.parts[0].x,h:size.h-2*layout.parts[0].y});
    pos={x:tip.x-d.x-port.x-size.w/2,y:tip.y-d.y-port.y-size.h/2};
  }else ({tip,pos}=automatic(b,region,size.w,size.h,a.side,z,{target:item?.id,face:layout.parts[0]}));
  const card:Item={...DEFAULTS.frame,type:'frame',id:uid(),...pos,...size,grow,ly:layer,z:b.maxZ()+2,
    inst:'@object',members:[],text:layout.frame.text,born:Date.now(),objectLayout:layout,manualCardEmoji:false};
  const line:Item={type:'ink',id:uid(),x:0,y:0,w:1,h:1,z:card.z-1,ly:layer,
    color,fo:.85,sw:0,shapeLine:'arrow',feedbackCard:card.id};
  b.add(line);
  b.add(card);
  placeFeedback({board:b},line,card,pos,tip);
  sync(b,card,[]);
  return line.id;
}

export function editCallout(b:Board,line:Item,data:Data,implicit:Set<string>,z:number){
  const card=calloutCard(b,line);
  if(!card) return false;
  const parts=card.members!.map(id=>b.get(id)!);
  const label=parts.find(i=>i.type==='text'),face=parts.find(i=>i.type==='rect');
  check(label&&face&&Object.keys(data).every(k=>['text','color','x','y','cardAt','tip','side','fo','sc','so'].includes(k)));
  for(const p of [card,...parts]) implicit.add(p.id);
  const {text,color,x,y,cardAt,tip:anchor,side,...style}=data;
  if(color!==undefined){
    const value=ink(color);
    style.color=value;
    b.update(face.id,{sc:feedbackStroke(value)});
  }
  if(Object.keys(style).length) editItem(b,line.id,style);
  if(text!==undefined){
    check(typeof text==='string');
    editItem(b,label.id,{text});
  }
  if([text,x,y,cardAt,anchor,side].every(v=>v===undefined)) return true;
  check(!(cardAt!==undefined&&side!==undefined));
  const old=inkNodes(line)[1].p;
  const dx=x===undefined?0:coord(x)-line.x,dy=y===undefined?0:coord(y)-line.y;
  check(anchor===undefined||x===undefined&&y===undefined);
  const tip=anchor===undefined?{x:old.x+dx,y:old.y+dy}:point(anchor);
  const fit=text===undefined?undefined:feedbackFit(card,line,b.get(label.id)!);
  const grow=fit?.grow??card.grow;
  const w=card.objectLayout!.frame.w+(grow?.w??0),h=card.objectLayout!.frame.h+(grow?.h??0);
  const at=cardAt===undefined?undefined:point(cardAt);
  const pos=side!==undefined?automatic(b,{...tip,w:0,h:0},w,h,side,z,{skip:card.id}).pos:at?
    {x:tip.x+(at.x-tip.x)*z,y:tip.y+(at.y-tip.y)*z}:
    {x:card.x+dx+(tip.x-old.x-dx)*(1-z)+(fit?.dx??0),y:card.y+dy+(tip.y-old.y-dy)*(1-z)+(fit?.dy??0)};
  placeFeedback({board:b},line,card,pos,tip,grow);
  sync(b,b.get(card.id)!,parts.map(p=>b.get(p.id)!));
  return true;
}
