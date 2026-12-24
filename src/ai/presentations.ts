import {currentLocale} from '../i18n/english';
import {boundsOf,type Point,type Rect} from '../canvas/geometry';
import {fittedSize,measureTextHeight,withList} from '../canvas/text';
import {heldInPlace,labOn} from '../labs/labs';
import {scaled} from '../labs/multi';
import {presentationFrame} from '../labs/presentation';
import {Board} from '../model/board';
import {DEFAULTS,uid,type Item} from '../model/types';
import {object,requireValue as check} from './properties';
import {applyExample,slidePhoto,slideTemplates} from './slideTemplates';

function label(v:unknown,max:number){
  check(typeof v==='string'&&v.trim()&&v.length<=max);
  return v.trim();
}

// Only creation commands in a private, empty board. Refs and links are local to
// this slide. A provider cannot move existing objects into a generated deck.
type Compose=(board:Board,actions:unknown[])=>void;
type References={board:Board;scope:ReadonlySet<string>;samples?:ReadonlyMap<string,string>};
function content(slide:Record<string,unknown>,compose:Compose){
  const actions=[];
  for(const key of ['items','links','blocks'] as const){
    if(slide[key]===undefined) continue;
    check(Array.isArray(slide[key]));
    if(slide[key].length) actions.push({op:'add_'+key,[key]:slide[key]});
  }
  if(!actions.length) return {items:[],links:[]};
  const scene=new Board();
  try{
    compose(scene,actions);
    return {items:scene.list(),links:scene.linkList()};
  }finally{scene.doc.destroy();}
}

function fit(scene:ReturnType<typeof content>,area:Rect,limit=1.6){
  const box=boundsOf(scene.items);
  if(!box) return;
  const k=Math.min(area.w/Math.max(1,box.w),area.h/Math.max(1,box.h),limit);
  const dx=area.x+(area.w-box.w*k)/2,dy=area.y+(area.h-box.h*k)/2;
  const move=(p:Point)=>({x:dx+(p.x-box.x)*k,y:dy+(p.y-box.y)*k});
  for(const it of scene.items){
    const size=scaled(it,box,k);
    // The regular multi-select resizer only translates instances. A new
    // slide composition must also fit its freshly created card frames.
    if(it.inst) Object.assign(size,{w:it.w*k,h:it.h*k});
    Object.assign(it,size,move(it));
    if(it.textPaddingX!=null) it.textPaddingX*=k;
    if(it.textPaddingY!=null) it.textPaddingY*=k;
  }
  for(const l of scene.links) if(l.via) l.via=l.via.map(move);
}

function layout(raw:unknown,deck:Item,cover:boolean,compose:Compose,refs:References,
  templates:ReturnType<typeof slideTemplates>,index:number){
  const slide=object(raw);
  check(Object.keys(slide).every(k=>['title','text','bullets','items','links','blocks','templateSlide','imageId'].includes(k)));
  check(templates||slide.templateSlide===undefined);
  const title=slide.title==null?'':label(slide.title,180);
  const text=slide.text==null?'':label(slide.text,2000);
  const bullets=slide.bullets??[];
  check(Array.isArray(bullets));
  const list=bullets.map(v=>label(v,500)).join('\n');
  check(list.length<=3000);
  const scene=content(slide,compose);
  if(slide.imageId!==undefined){
    check(!scene.items.length);
    scene.items.push(slidePhoto(refs.board,refs.scope,slide.imageId));
  }
  const sample=templates?.choose(index,slide.templateSlide,scene.items);
  const visual=!!scene.items.length,body=!!(text||list);
  const english=currentLocale()==='en';
  check(visual||title||body,english?'Provide content for the slide.':'Укажите содержимое слайда.');
  const parts:Item[]=[];
  const {w,h}=deck,unit=Math.min(w/800,h/450);
  const margin=40*unit,gap=22*unit,width=w-2*margin;
  const headingOnly=title&&!body&&!visual;
  const hero=headingOnly||cover&&!visual&&!list;
  const line=(value:string,x:number,y:number,space:number,height:number,size:number,weight:number,bullet=false)=>{
    const listed=bullet?withList(value,'bullet'):value;
    const fs=fittedSize(listed,space-2,height,size*unit,{weight});
    const actual=measureTextHeight(listed,space-2,fs,{weight});
    const item:Item={id:uid(),type:'text',z:0,x:deck.x+x,y:deck.y+y,w:space,h:Math.ceil(actual)+1,
      text:value,fs,fw:weight,ta:'left',tc:weight===700?'#1C3557':'#354A60',...(bullet&&{ls:'bullet'})};
    check(fs>=10*unit&&actual<=height+1,english?'Too much text for one slide. Split it across more slides.':
      'Слишком много текста для слайда. Разделите его на несколько слайдов.');
    parts.push(item);
    return item.h;
  };
  let y=margin;
  if(title) y+=line(title,margin,y,width,(hero ? .42 : .22)*h,hero?48:32,700)+gap;
  const top=y,available=h-margin-top;
  const bodyWidth=visual?(width-gap)*.44:width;
  if(text) y+=line(text,margin,y,bodyWidth,list?available*.4:available,hero?25:22,500);
  if(list){
    if(text) y+=gap;
    y+=line(list,margin,y,bodyWidth,h-margin-y,22,500,true);
  }
  if(!visual){
    // Keep short text slides vertically balanced without adding decoration.
    const delta=(h-y-margin+(headingOnly?gap:0))/2;
    for(const it of parts) it.y+=delta;
  }else if(body){
    const delta=(h-y-margin)/2;
    for(const it of parts.slice(title?1:0)) it.y+=delta;
  }
  const example=templates&&sample&&applyExample(deck,templates.deck,sample,parts,!!title,scene.items);
  if(visual&&example?.area){
    if(!example.placed) fit(scene,example.area,Infinity);
  }else if(visual){
    const offset=body?bodyWidth+gap:0;
    fit(scene,{x:deck.x+margin+offset,y:deck.y+top,w:width-offset,h:available});
  }
  return {items:[...(example?.decor??[]),...parts,...scene.items],links:scene.links};
}

export function addSlides(b:Board,existing:Item|undefined,a:Record<string,unknown>,center:Point,layer:string|undefined,
  budget:number,compose:Compose,refs:References){
  const english=currentLocale()==='en';
  check(labOn('presentation'),english?'Enable Presentation in settings.':'Включите «Презентацию» в настройках.');
  if(existing) check(existing.type==='frame'&&existing.slides?.length&&!existing.host&&!existing.fold&&
    !heldInPlace(existing,b.list()),english?'Select an editable presentation.':'Выберите доступную презентацию.');
  const title=a.title===undefined?undefined:label(a.title,160);
  check(Array.isArray(a.slides)&&a.slides.length&&a.slides.length<=budget);
  const frame=presentationFrame(uid());
  const templates=slideTemplates(refs.board,refs.scope,a.template,refs.samples);
  if(templates&&!existing){
    const {w,h,color,fo,frameContrast,frameExactFill}=templates.deck;
    Object.assign(frame,{w,h,color,fo,frameContrast,frameExactFill});
  }
  let z=b.maxZ();
  const deck:Item=existing??{...DEFAULTS.frame,...frame,type:'frame',id:uid(),text:title??frame.text,
    ly:layer,x:center.x-frame.w/2,y:center.y-frame.h/2,z:++z};
  const slides=[...deck.slides!],members=[...(deck.members??[])];
  const reuse=slides.length===1&&!members.length;
  const ids=[deck.id];
  let count=existing?0:1,first='';
  if(!existing) b.add(deck);
  for(const [i,raw] of a.slides.entries()){
    const key=i===0&&reuse?slides[0]:uid();
    if(!i) first=key;
    if(key!==slides[0]) slides.push(key);
    const scene=layout(raw,deck,reuse&&i===0,compose,refs,templates,i);
    count+=scene.items.length+scene.links.length;
    check(count<=budget,english?'Too many objects. Split your request in two.':'Слишком много объектов. Разделите запрос на две части.');
    for(const it of scene.items){
      b.add({...it,z:++z,ly:deck.ly,slideId:key});
      ids.push(it.id);
      if(!it.host&&!it.parent&&!it.tie) members.push(it.id);
    }
    for(const link of scene.links) b.addLink(link);
  }
  b.update(deck.id,{slides,members});
  return {id:deck.id,first,ids,count};
}
