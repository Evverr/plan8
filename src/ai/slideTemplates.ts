import type {Rect} from '../canvas/geometry';
import {fittedSize,fontOf,measureTextHeight,naturalTextSize,withList} from '../canvas/text';
import {CELL_FORMAT,withScale} from '../model/table';
import {alignOf,DEFAULTS,isShape,itemWeight,textInsets,type Item,uid} from '../model/types';
import {tiedAt} from '../labs/header';
import {heldInPlace,labOn} from '../labs/labs';
import type {Board} from '../model/board';
import {currentLocale} from '../i18n/english';
import {object,requireValue as check} from './properties';

type Role='text'|'image'|'table'|'chart';
const picture=(i:Item)=>i.type==='image'||i.type==='icon'||i.type==='emoji'||!!i.webObject;
function role(items:Item[]):Role{
  if(items.some(i=>i.type==='chart')) return 'chart';
  if(items.some(i=>i.type==='table')) return 'table';
  if(items.some(picture)) return 'image';
  return 'text';
}

// Older slides without slideId belong to the first page.
function pages(members:Item[],keys:string[]){
  const groups=new Map(keys.map(key=>[key,[] as Item[]]));
  for(const i of members){
    if(i.hid||i.stowed||i.host||i.tie||i.parent) continue;
    groups.get(i.slideId??keys[0])?.push(i);
  }
  return keys.map((key,index)=>{
    const items=groups.get(key)!;
    return {slide:index+1,role:role(items),items};
  });
}

export function slideExamples(deck:Item,scope:ReadonlyMap<string,Item>){
  const items=(deck.members??[]).flatMap(id=>scope.get(id)??[]);
  return pages(items,deck.slides!).filter(p=>p.items.length).map(({slide,role})=>({slide,role}));
}

export function slideTemplates(board:Board,scope:ReadonlySet<string>,value:unknown,neighbors?:ReadonlyMap<string,string>){
  if(value===undefined) return;
  const spec=object(value),en=currentLocale()==='en';
  const missing=en?'Select the presentation with the reference slides.':'Выберите презентацию со слайдами-образцами.';
  check(Object.keys(spec).every(k=>['id','slides','mode'].includes(k)));
  check(typeof spec.id==='string',missing);
  const neighbor=neighbors?.get(spec.id);
  check(neighbor||scope.has(spec.id),missing);
  const deck=board.get(neighbor??spec.id);
  check(deck?.type==='frame'&&deck.slides?.length&&!deck.fold&&!deck.host&&!deck.hid&&deck.w>0&&deck.h>0,missing);
  const all=pages((deck.members??[]).flatMap(id=>neighbor||scope.has(id)?board.get(id)??[]:[]),deck.slides);
  const choices=spec.slides??all.filter(p=>p.items.length).map(p=>p.slide);
  check(Array.isArray(choices)&&choices.length&&choices.length<=all.length&&new Set(choices).size===choices.length,missing);
  const samples=choices.map(n=>{
    check(Number.isInteger(n)&&n>0&&all[n-1]?.items.length,missing);
    return all[n-1];
  });
  check(spec.mode===undefined||spec.mode==='cycle'||spec.mode==='match');
  const turns=new Map<Role,number>();
  return {deck,choose(index:number,requested:unknown,visual:Item[]){
    if(requested!==undefined){
      const sample=samples.find(p=>p.slide===requested);
      check(sample,missing);
      return sample.items;
    }
    if(spec.mode==='cycle') return samples[index%samples.length].items;
    const kind=role(visual);
    let pool=samples.filter(p=>p.role===kind);
    if(!pool.length&&(kind==='chart'||kind==='table')) pool=samples.filter(p=>p.role==='chart'||p.role==='table');
    if(!pool.length) pool=samples;
    const n=turns.get(kind)??0;
    turns.set(kind,n+1);
    return pool[n%pool.length].items;
  }};
}

// A user-supplied photo stays local. Its data, file name and embedded document
// are never part of the prompt. A slide cannot introduce an arbitrary URL.
export function slidePhoto(board:Board,scope:ReadonlySet<string>,id:unknown):Item{
  check(typeof id==='string'&&scope.has(id));
  const photo=board.get(id);
  check(photo?.type==='image'&&!photo.hid&&!photo.stowed&&!photo.doc&&photo.w>0&&photo.h>0&&photo.src?.startsWith('data:image/'));
  const {w,h,src,imageCrop,adaptToDark}=photo;
  return {id:uid(),type:'image',x:0,y:0,z:0,w,h,src,imageCrop,adaptToDark};
}

function appearance(i:Item){
  const {color,fo,sc,so,sw,rad,shadow,shadowBlur,shadowX,shadowY,shadowColor,shadowOpacity}=i;
  return {color,fo,sc,so,sw,rad,shadow,shadowBlur,shadowX,shadowY,shadowColor,shadowOpacity};
}
function shapeLook(i:Item,k:number){
  const {type,shape,corners,shapeAngle,rayDepth,waveHeight,rot,textPaddingX,textPaddingY}=i;
  return {type,shape,corners,shapeAngle,rayDepth,waveHeight,rot,...appearance(i),
    textPaddingX:textPaddingX==null?undefined:textPaddingX*k,textPaddingY:textPaddingY==null?undefined:textPaddingY*k};
}
function typeface(i:Item){
  const {ff,fi,fu,fx,lh,tc,to,mk,mo,va}=i;
  return {ff,fi,fu,fx,lh,tc,to,mk,mo,va,ta:alignOf(i),fw:itemWeight(i)};
}
const size=(i:Item)=>i.fs??DEFAULTS[i.type].fs??16;
export function tableAppearance(item:Item,source:Item,k=1):Partial<Item>{
  const cols=item.cols!.length,n=source.cols?.length??0,rows=source.rows?.length??0;
  const cellFmt=item.cells!.map((_,idx)=>{
    const row=Math.floor(idx/cols),col=idx%cols;
    const r=row===0||rows<=1?0:1+(row-1)%(rows-1);
    const cell=source.cellFmt?.[r*n+Math.min(col,n-1)];
    const fmt={...item.cellFmt?.[idx]};
    for(const key of CELL_FORMAT){
      if(!cell||!(key in cell)) delete fmt[key];
      else fmt[key]=key==='fs'&&typeof cell.fs==='number'?cell.fs*k:cell[key];
    }
    return Object.keys(fmt).length?fmt:null;
  });
  return {...appearance(source),...typeface(source),vc:source.vc,vo:source.vo,fs:size(source)*k,cellFmt};
}
function tableStyle(item:Item,source:Item,area:Rect,k:number){
  const dims=withScale(item,area.w,area.h);
  if(source.cols?.length===item.cols!.length&&source.rows?.length===item.rows!.length)
    Object.assign(dims,withScale(source,area.w,area.h));
  Object.assign(item,tableAppearance(item,source,k),{x:area.x,y:area.y},dims);
}

// Existing slides retain their identity, rich content, data sources and links.
// Pair like objects by role. Only move slots when the whole layout matches.
function slots(items:Item[]){
  const groups=new Map<string,Item[]>();
  const sorted=[...items].sort((a,b)=>a.y-b.y||a.x-b.x);
  const title=sorted.filter(i=>i.type==='text'&&i.text?.trim()).sort((a,b)=>size(b)-size(a))[0];
  for(const it of sorted){
    const key=it===title?'title':isShape(it)&&!it.text?.trim()?'decoration':it.type;
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key)!.push(it);
  }
  return groups;
}

export function restyleSlides(b:Board,deck:Item,template:ReturnType<typeof slideTemplates>,scope:ReadonlySet<string>){
  const en=currentLocale()==='en';
  check(labOn('presentation')&&deck.type==='frame'&&deck.slides?.length&&!deck.host&&!deck.fold&&
    !heldInPlace(deck,b.list())&&deck.w>0&&deck.h>0,en?'Select an editable presentation.':'Выберите доступную презентацию.');
  check(template&&deck.id!==template.deck.id,en?'Select a separate reference presentation.':'Выберите отдельную презентацию для образца.');
  const source=template.deck,protectedIds=new Set([source.id,...source.members??[]]);
  const members=(deck.members??[]).map(id=>{
    const item=b.get(id);
    check(item&&scope.has(id)&&!protectedIds.has(id),en?'Select the whole presentation.':'Выберите всю презентацию.');
    return item;
  });
  const sx=deck.w/source.w,sy=deck.h/source.h,k=Math.min(sx,sy);
  const linked=new Set(b.linkList().flatMap(l=>[l.from,l.to]));
  for(const i of b.list()) if(i.tie||i.parent||i.host) linked.add((i.tie||i.parent||i.host)!);
  const {color,fo,frameContrast,frameExactFill}=source;
  b.update(deck.id,{color,fo,frameContrast,frameExactFill});
  for(const [index,{items}] of pages(members,deck.slides).entries()){
    if(!items.length) continue;
    const sample=template.choose(index,undefined,items);
    const own=slots(items),refs=slots(sample);
    const layout=items.length===sample.length&&[...own].every(([key,list])=>refs.get(key)?.length===list.length)&&
      items.every(i=>!linked.has(i.id)&&!i.gp?.length&&!i.rot&&!i.pt&&!i.shapeLine&&
        (isShape(i)||['text','table','chart','image','emoji','icon'].includes(i.type)))&&
      sample.every(i=>!i.rot&&!i.pt&&!i.shapeLine&&i.w>0&&i.h>0&&i.x>=source.x&&i.y>=source.y&&
        i.x+i.w<=source.x+source.w+1&&i.y+i.h<=source.y+source.h+1);
    for(const [key,list] of own){
      const pool=refs.get(key);
      if(!pool) continue;
      for(const [n,it] of list.entries()){
        const ref=pool[n%pool.length];
        if(it.pt||it.shapeLine||ref.pt||ref.shapeLine) continue;
        const box=layout?{x:deck.x+(ref.x-source.x)*sx,y:deck.y+(ref.y-source.y)*sy,w:ref.w*sx,h:ref.h*sy}:undefined;
        if(it.type==='table'){
          b.update(it.id,{...tableAppearance(it,ref,k),...box,...(box&&withScale(it,box.w,box.h))});
        }else if(it.type==='text'||it.type==='sticky'||isShape(it)){
          const patch:Partial<Item>={...box,...typeface(ref)};
          if(it.type!=='text') Object.assign(patch,appearance(ref));
          if(isShape(it)) Object.assign(patch,{textPaddingX:ref.textPaddingX==null?undefined:ref.textPaddingX*k,
            textPaddingY:ref.textPaddingY==null?undefined:ref.textPaddingY*k});
          if(it.text){
            const label={...it,...patch},pad=textInsets(label);
            const text=withList(it.text,it.ls),font=fontOf(label);
            const w=Math.max(1,label.w-pad.left-pad.right-2),h=Math.max(1,label.h-pad.top-pad.bottom);
            patch.fs=fittedSize(text,w,h,size(ref)*k,font);
            check(measureTextHeight(text,w,patch.fs,font)<=h+2,en?'Text does not fit the reference layout.':'Текст не помещается в макет образца.');
            if(box&&it.type==='text') patch.autoWidth=undefined;
          }
          b.update(it.id,patch);
        }else if(picture(it)||it.type==='chart'){
          const patch:Partial<Item>=appearance(ref);
          if(box){
            const scale=Math.min(box.w/it.w,box.h/it.h);
            const w=it.w*scale,h=it.h*scale;
            Object.assign(patch,{w,h,x:box.x+(box.w-w)/2,y:box.y+(box.h-h)/2});
          }
          b.update(it.id,patch);
        }
      }
    }
  }
}

// Short labels drawn next to each other often arrive as one list of points.
// Keep real lists intact. Split only a one-to-one match with a row of plain text.
function captionRow(body:Item[],parts:Item[],offset:number,deck:Item,box:(i:Rect)=>Rect,k:number){
  const first=body[0],list=parts[offset];
  if(body.length<2||parts.length!==offset+1||list?.ls!=='bullet'||
    !body.every(i=>i.type==='text'&&i.autoWidth&&!i.ls&&Math.abs(i.y-first.y)<1)) return;
  const lines=list.text!.split('\n');
  if(lines.length!==body.length) return;
  const cells=body.map(box);
  const gaps=cells.slice(1).map((r,i)=>r.x-cells[i].x-cells[i].w);
  if(gaps.some(gap=>gap<0)) return;
  const width=deck.w-2*(cells[0].x-deck.x)-gaps.reduce((n,g)=>n+g,0);
  if(cells.some(c=>c.w>width/cells.length)) return;
  let x=cells[0].x;
  const captions=body.map((ref,i)=>{
    const cell=cells[i];
    const caption:Item={...list,...typeface(ref),...cell,id:uid(),fs:size(ref)*k,text:lines[i],ls:undefined};
    cell.x=x;
    cell.w=Math.min(width/cells.length,Math.max(cell.w,naturalTextSize(caption).w));
    x+=cell.w+(gaps[i]??0);
    return caption;
  });
  parts.splice(offset,1,...captions);
  return cells;
}

export function applyExample(deck:Item,source:Item,sample:Item[],parts:Item[],hasTitle:boolean,visual:Item[]){
  const sx=deck.w/source.w,sy=deck.h/source.h,k=Math.min(sx,sy);
  const box=(i:Rect)=>({x:deck.x+(i.x-source.x)*sx,y:deck.y+(i.y-source.y)*sy,w:i.w*sx,h:i.h*sy});
  const labels=sample.filter(i=>(i.type==='text'||isShape(i))&&i.text?.trim()).sort((a,b)=>a.y-b.y||a.x-b.x);
  const heading=labels.reduce<Item|undefined>((best,i)=>!best||size(i)>size(best)?i:best,undefined);
  const body=labels.filter(i=>i!==heading);
  const stats=visual.find(i=>i.type==='chart')??visual.find(i=>i.type==='table');
  const slot=sample.find(i=>i.type===stats?.type)??(stats?sample.find(i=>i.type==='table'||i.type==='chart'):undefined)
    ??sample.filter(picture).sort((a,b)=>b.w*b.h-a.w*a.h)[0];
  const area=slot&&visual.length?box(slot):undefined;
  // A single visual uses the sample's box. Complex compositions retain the
  // relative positions of their own nodes and connectors via the normal fitter.
  // A table block has a tied label. Use the slide heading in its place if
  // the reference contains only the table, without losing a distinct caption.
  let placed=false;
  if(area&&slot?.type==='table'&&stats?.type==='table'){
    const caption=visual.find(v=>v.hd&&v.tie===stats.id);
    if(visual.length===(caption?2:1)){
      let inset=0;
      if(caption){
        if(hasTitle&&caption.text===parts[0]?.text) visual.splice(visual.indexOf(caption),1);
        else inset=stats.y-tiedAt(caption,stats).y;
      }
      if(area.h>inset){
        tableStyle(stats,slot,{...area,y:area.y+inset,h:area.h-inset},k);
        if(caption&&inset) Object.assign(caption,tiedAt(caption,stats),{w:area.w});
        placed=true;
      }
    }
  }
  if(slot?.type==='image'&&visual.length===1&&visual[0].type==='image') Object.assign(visual[0],appearance(slot));
  const captions=!visual.length?captionRow(body,parts,Number(hasTitle),deck,box,k):undefined;
  const textBounds=parts.map((item,index)=>{
    const title=hasTitle&&index===0;
    const ref=title?heading:body[index-Number(hasTitle)]??body.at(-1)??(!hasTitle?heading:undefined);
    if(ref){
      Object.assign(item,typeface(ref));
      if(item.ls&&ref.ls) item.ls=ref.ls;
    }
    if(!ref||visual.length&&!area){
      // Without a matching visual slot retain the safe two-column layout.
      return {...item,fs:ref?size(ref)*k:item.fs,h:visual.length&&!area?item.h:deck.y+deck.h-item.y};
    }
    const caption=!title&&captions?.[index-Number(hasTitle)];
    const rect=caption||box(ref);
    // Text typed directly into a shape should keep its container and insets.
    if(isShape(ref)&&(title||body.length>=parts.length-Number(hasTitle))){
      Object.assign(item,shapeLook(ref,k),rect);
      return {...rect,fs:size(ref)*k};
    }
    const x=rect.x,y=rect.y;
    let w=rect.w;
    // An auto-width heading is often only as wide as its old text.
    if(!caption&&ref.autoWidth&&ref.ta!=='center'&&ref.ta!=='right') w=Math.max(w,deck.w-2*(x-deck.x));
    if(area&&x<area.x&&y<area.y+area.h&&y+rect.h>area.y) w=Math.min(w,area.x-x-8*k);
    const gap=12*k;
    const next=labels.map(box).filter(b=>b.y>y+1&&b.x<x+w&&b.x+b.w>x).map(b=>b.y);
    if(area&&area.y>y&&area.x<x+w&&area.x+area.w>x) next.push(area.y);
    const bottom=Math.min(deck.y+deck.h,...next);
    return {x,y,w:Math.max(1,w),h:Math.min(bottom-y,Math.max(rect.h,bottom-y-gap)),fs:size(ref)*k};
  });
  for(const [index,item] of parts.entries()){
    const rect=textBounds[index];
    let {x,y,w,h}=rect;
    if(index&&y<parts[index-1].y+parts[index-1].h&&x<parts[index-1].x+parts[index-1].w&&x+w>parts[index-1].x)
      y=parts[index-1].y+parts[index-1].h+8*k;
    h=Math.min(rect.y+h-y,deck.y+deck.h-y);
    const text=withList(item.text!,item.ls),font=fontOf(item),pad=textInsets(item);
    const width=Math.max(1,w-pad.left-pad.right-2),height=h-pad.top-pad.bottom;
    const fs=fittedSize(text,width,Math.max(1,height),rect.fs??size(item),font);
    const actual=measureTextHeight(text,width,fs,font);
    check(fs>=Math.min(10*k,rect.fs??size(item))&&actual<=height+2,
      currentLocale()==='en'?'Shorten the text for the sample slide.':'Сократите текст, чтобы он поместился на слайде по образцу.');
    Object.assign(item,{x,y,w,h:isShape(item)?h:actual+1,fs});
  }
  // Rebuild only simple decorative shapes. Never duplicate a sample's text,
  // links, comments, file contents, ownership or component relationships.
  const decor:Item[]=sample.filter(i=>isShape(i)&&!i.text?.trim()&&!i.pt).sort((a,b)=>a.z-b.z)
    .map(i=>({id:uid(),z:0,...box(i),...shapeLook(i,k)}));
  return {area,decor,placed};
}
