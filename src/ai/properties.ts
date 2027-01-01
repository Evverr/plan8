import {changeCornerCount,cornerCount,MAX_CORNERS} from '../canvas/geometry';
import {geometryControl} from '../labs/shapeGeometry';
import {isShape} from '../model/types';
import {remapLinks} from '../model/textLinks';
import {currentLocale} from '../i18n/english';
import {FONTS} from '../canvas/text';
import {SHADOW_LIMIT,supportsShadow} from '../labs/shapeShadow';
import {POLYGONS,INK_COLORS,FILLS,STRONG_COLORS,STROKE_COLORS,TEXT_COLORS,MARK_COLORS,type Item,type Link} from '../model/types';
import {paintMindFill,paintMindStroke} from '../model/mind';
import {OVERRIDES} from '../model/components';
import {EMOJI} from '../emoji/emoji';
import {DOODLES} from '../canvas/doodles';
import {ICONS,ICON_BY_ID} from '../icons/icons';
import type {Board} from '../model/board';
import {LANGS} from '../labs/codeBlock';
import {family} from './family';

type Data=Record<string,unknown>;
export function requireValue(ok:unknown,why='Проверь параметры действия.'):asserts ok {
  if(!ok) throw new Error(why);
}
export function object(v:unknown):Data {
  requireValue(v && typeof v==='object' && !Array.isArray(v));
  return v as Data;
}
export function number(v:unknown,min:number,max:number,integer=false):number {
  requireValue(typeof v==='number' && Number.isFinite(v) && v>=min && v<=max && (!integer || Number.isInteger(v)));
  return v;
}
const string=(v:unknown,max=4000)=>{requireValue(typeof v==='string' && v.length<=max);return v;};
const bool=(v:unknown)=>{requireValue(typeof v==='boolean');return v;};
const one=(v:unknown,values:string)=>{const s=string(v);requireValue(values.split(' ').includes(s));return s;};
const color=(v:unknown,palette:Record<string,string>)=>{
  const s=string(v);
  requireValue(Object.hasOwn(palette,s)||/^#[0-9a-f]{6}$/i.test(s));
  return s;
};
const opacity=(v:unknown)=>number(v,0,1);
const coord=(v:unknown)=>number(v,-1e7,1e7);
const size=(v:unknown)=>number(v,1,10000);
const font=(v:unknown)=>number(v,4,400);
const person=(v:unknown)=>{const p=object(v);return {n:string(p.n,100),c:color(p.c,STROKE_COLORS)};};
const array=(v:unknown,max:number)=>{requireValue(Array.isArray(v)&&v.length<=max);return v as unknown[];};
const date=(v:unknown)=>{const s=string(v,10);requireValue(/^\d{4}-\d\d-\d\d$/.test(s)&&new Date(s).toISOString().slice(0,10)===s);return s;};
export const assets={
  emoji:EMOJI.map(i=>i.id),icon:ICONS.map(i=>i.id),doodle:DOODLES.map(i=>i.id),
};
export function slot(i:Item){
  if(i.type==='emoji') return 'emoji';
  if(i.type==='icon'||i.hd) return 'icon';
  if(i.type==='image'&&i.doodle) return 'doodle';
  return undefined;
}
const asset=(k:keyof typeof assets,v:unknown)=>{
  const id=string(v,160);
  requireValue(k==='icon'?ICON_BY_ID.has(id):assets[k].includes(id),'Нет такого варианта в палитре Plan.');
  return id;
};
const shape=POLYGONS.join(' ');
const tips={
  startTip:(v:unknown)=>one(v,'dot ring bar triangle'),endTip:(v:unknown)=>one(v,'dot ring bar triangle'),
  tipScale:(v:unknown)=>number(v,50,200),noGaps:bool,
  dashLength:(v:unknown)=>number(v,1,999),dashGap:(v:unknown)=>number(v,1,999),
};
const itemFields:Record<string,(v:unknown)=>unknown>={
  x:coord,y:coord,z:coord,w:size,h:size,rot:coord,text:v=>string(v,8000),desc:v=>string(v),
  color:v=>color(v,{...INK_COLORS,...FILLS}),sc:v=>color(v,{...STROKE_COLORS,none:''}),tc:v=>color(v,TEXT_COLORS),
  vc:v=>color(v,STROKE_COLORS),mk:v=>color(v,MARK_COLORS),fo:opacity,so:opacity,vo:opacity,to:opacity,mo:opacity,
  fs:font,dfs:font,fw:v=>{requireValue([400,500,700].includes(Number(v)));return Number(v);},
  ff:v=>{const key=string(v);requireValue(Object.hasOwn(FONTS,key));return key;},fi:bool,fu:bool,fx:bool,
  ta:v=>one(v,'left center right'),va:v=>v==='middle'||v==='center'?undefined:one(v,'top bottom'),ls:v=>one(v,'bullet number'),
  sw:v=>number(v,0,200),rad:v=>number(v,0,200),sharp:bool,frameContrast:bool,
  corners:v=>number(v,3,MAX_CORNERS,true),
  shapeAngle:v=>number(v,-89,89),rayDepth:v=>number(v,1,95),waveHeight:v=>number(v,0,50),
  textPaddingX:v=>number(v,0,5000),textPaddingY:v=>number(v,0,5000),
  slidePlayback:v=>one(v,'auto click together'),slideEffect:v=>one(v,'rise fade right'),slideSpeed:v=>one(v,'normal slow fast'),
  shadow:bool,shadowBlur:v=>number(v,0,SHADOW_LIMIT),shadowColor:v=>color(v,STRONG_COLORS),shadowOpacity:opacity,
  shadowX:v=>number(v,-SHADOW_LIMIT,SHADOW_LIMIT),shadowY:v=>number(v,-SHADOW_LIMIT,SHADOW_LIMIT),
  ...tips,inkDash:bool,inkHeads:v=>one(v,'start end both'),hl:bool,
  emoji:v=>asset('emoji',v),icon:v=>asset('icon',v),doodle:v=>asset('doodle',v),
  shape:v=>one(v,shape),type:v=>one(v,'rect ellipse polygon'),
  st:v=>one(v,'todo doing done'),done:bool,due:v=>{
    const s=string(v,16);date(s.slice(0,10));
    requireValue(s.length===10||/^T([01]\d|2[0-3]):[0-5]\d$/.test(s.slice(10)));
    return s.length===10?s+'T00:00':s;
  },boss:person,doer:person,
  subs:v=>array(v,100).map(s=>{const p=object(s);return {t:string(p.t,500),done:bool(p.done??false)};}),
  people:bool,t1:bool,ntag:bool,nck:bool,tsb:bool,tpp:bool,tdu:bool,tbtn:bool,nt:bool,pad:bool,keep:bool,nd:bool,
  mrd:bool,mns:bool,mnb:bool,hideMindColors:bool,collapsed:bool,down:bool,up:bool,
  hid:bool,tb:bool,kbH:bool,tfa:bool,tfs:v=>number(v,1,4,true),tl:v=>{
    const month=string(v,7);date(month+'-01');return month;
  },
  kb:v=>array(v,8).map(c=>{const p=object(c);return {n:string(p.n,42),c:color(p.c,FILLS)};}),
  cols:v=>array(v,200).map(size),rows:v=>array(v,500).map(size),
  cells:v=>array(v,4000).map(c=>string(c,1000)),
  code:v=>{const s=string(v,32);requireValue(Object.hasOwn(LANGS,s));return s;},
  fv:v=>array(v,2).map(t=>string(t)),
  pq:v=>string(v,500),po:v=>array(v,50).map(t=>string(t,200)),pd:bool,fd:bool,
  url:v=>{const s=string(v,2048);requireValue(/^https?:\/\//i.test(s));return new URL(s).href;},
  pm:v=>{const a=array(v,4);requireValue(a.length===4);return a.map(n=>number(n,0,200));},
};
const linkFields:Record<string,(v:unknown)=>unknown>={
  ...tips,scaleWithZoom:bool,color:v=>color(v,STROKE_COLORS),lo:opacity,lw:v=>number(v,.5,8),dash:bool,
  style:v=>one(v,'straight elbow arc'),heads:v=>one(v,'start both none'),
  fromSide:v=>one(v,'top right bottom left'),toSide:v=>one(v,'top right bottom left'),fromAt:opacity,toAt:opacity,
  via:v=>array(v,100).map(pt=>({x:coord(object(pt).x),y:coord(object(pt).y)})),
};
// The assistant and the actual validators share the same property catalogue.
export const editableFields={items:Object.keys(itemFields),links:Object.keys(linkFields)};
function validated(data:Data,rules:typeof itemFields,required:string[]){
  const patch:Data={};
  for(const [k,v] of Object.entries(data)){
    requireValue(Object.hasOwn(rules,k),'Недоступное свойство: '+k);
    requireValue(v!==null||!required.includes(k),'Нельзя сбросить поле '+k);
    patch[k]=v===null?undefined:rules[k](v);
  }
  return patch;
}
export function editLink(b:Board,id:string,data:Data){
  const p=validated(data,linkFields,[]) as Partial<Link>;
  if('style' in p && !('via' in p)) p.via=undefined;
  b.updateLink(id,p);
}
// Resolve a small edit against the current original, never against a clipped preview.
export function editText(b:Board,id:string,action:Data,excerpt?:string){
  const i=b.get(id)!, before=i.text??'', en=currentLocale()==='en';
  requireValue(i.type==='page'||i.type==='text'||i.type==='sticky'||i.type==='task'||isShape(i));
  const text=string(action.text,4000);
  let after:string;
  if(action.find!==undefined){
    const find=string(action.find,8000),at=before.indexOf(find);
    requireValue(find.length&&at>=0&&before.lastIndexOf(find)===at&&
      (excerpt===undefined||excerpt.includes(find)),en?'Select a unique visible passage.':'Укажите уникальный фрагмент видимого текста.');
    requireValue(action.at===undefined);
    after=before.slice(0,at)+text+before.slice(at+find.length);
  }else{
    requireValue((action.at==='start'||action.at==='end')&&text.length);
    after=action.at==='start'?text+before:before+text;
  }
  writeItem(b,id,{},after);
}

export function editItem(b:Board,id:string,data:Data){
  writeItem(b,id,data);
}
function writeItem(b:Board,id:string,data:Data,editedText?:string){
  const i=b.get(id)!;
  const p=validated(data,itemFields,['x','y','z','w','h','type','emoji','icon','doodle','cols','rows','cells','kb','tl']) as Partial<Item>;
  if(editedText!==undefined) p.text=editedText;
  for(const k of ['emoji','icon','doodle'] as const) if(k in p) requireValue(slot(i)===k,'Выбери заменяемый элемент нужного типа.');
  if('slidePlayback' in p||'slideEffect' in p||'slideSpeed' in p) requireValue(i.slides?.length);
  if('textPaddingX' in p||'textPaddingY' in p) requireValue(isShape(i)&&!i.pt);
  for(const key of ['shapeAngle','rayDepth','waveHeight'] as const) if(key in p){
    const control=geometryControl({...i,...p,...(p.shape&&{type:'polygon' as const})});
    requireValue(control?.key===key);
    if(p[key]!=null) p[key]=Math.max(control.min,Math.min(control.max,p[key]!));
  }
  if('code' in p) requireValue(!!i.code);
  if('fv' in p||'fd' in p) requireValue(i.form);
  if('po' in p||'pq' in p||'pd' in p) requireValue(i.poll);
  if('pm' in p) requireValue(i.type==='page');
  if('subs' in p&&p.subs?.length&&!('tsb' in p)) p.tsb=true;
  if(p.type||p.shape) {
    requireValue(['rect','ellipse','polygon'].includes(i.type)&&!i.pt&&!i.hd&&!i.code&&!i.form&&!i.poll);
    if(p.shape) p.type='polygon';
    else if(p.type!=='polygon') p.shape=undefined;
  }
  if(Object.keys(p).some(key=>key.startsWith('shadow'))) requireValue(supportsShadow(i));
  if(p.corners!==undefined){
    const current={...i,...(p.shape?{shape:p.shape}:{})};
    requireValue((p.type??i.type)==='polygon'&&cornerCount(current)!==undefined);
    Object.assign(p,{...changeCornerCount(current,p.corners),...p});
  }
  if('text' in p && p.text!==i.text){
    const before=i.text??'', after=p.text??'';
    requireValue(editedText!==undefined||before.length<=8000,currentLocale()==='en'?'Edit this long text in parts.':'Измените длинный текст по частям.');
    if(i.rs){
      requireValue(!i.rs.some(r=>r.o),'В документе есть вложенные объекты. Измени текст вручную.');
      p.rs=remapLinks(before,after,i.rs);
    }
    if(i.links) p.links=remapLinks(before,after,i.links);
  }
  if('st' in p){requireValue(i.type==='task');p.done=undefined;}
  if('kb' in p) requireValue(i.kb && p.kb?.length===i.kb.length);
  if('tl' in p) requireValue(!!i.tl);
  if('cols' in p||'rows' in p||'cells' in p){
    requireValue(i.type==='table'&&i.cols&&i.rows);
    requireValue((p.cols??i.cols).length===i.cols.length&&(p.rows??i.rows).length===i.rows.length);
    if(p.cells) requireValue(p.cells.length===i.cols.length*i.rows.length);
    if(p.cols) p.w=p.cols.reduce((a,n)=>a+n,0);
    if(p.rows) p.h=p.rows.reduce((a,n)=>a+n,0);
  }
  if(i.type==='mind'&&'sc' in p){
    const stroke=paintMindStroke(i,p.sc??'none',key=>b.get(key));
    if('so' in p) delete stroke.so;
    Object.assign(p,stroke);
  }
  if(i.type==='mind'&&p.color){
    const fill=paintMindFill(i,p.color,key=>b.get(key));
    delete p.color;
    Object.assign(p,fill);
  }
  if(i.type==='frame'&&!i.kb&&!i.tl&&p.color&&!('sc' in p)){
    p.sc=p.color;
    if(!('so' in p)) p.so=p.color==='gray' ? .25 : .3;
  }
  if(i.host){
    const g={...i.localGeometry};
    if(p.x!==undefined) g.dx=(g.dx??0)+p.x-i.x;
    if(p.y!==undefined) g.dy=(g.dy??0)+p.y-i.y;
    if(p.w!==undefined) g.w=p.w;
    if(p.h!==undefined) g.h=p.h;
    if(Object.keys(g).length) p.localGeometry=g;
    requireValue(Object.keys(p).every(k=>OVERRIDES.has(k)||['x','y','w','h'].includes(k)),
      'Это свойство наследуется от оригинала. Для свободной правки нужна независимая копия.');
  }
  if(i.inst){
    if('text' in p) {
      const keep=(i.ovr??[]).filter(k=>k!=='text');
      p.ovr=p.text===undefined?keep:[...keep,'text'];
    }
    if(p.w||p.h) p.grow={w:(i.grow?.w??0)+(p.w??i.w)-i.w,h:(i.grow?.h??0)+(p.h??i.h)-i.h};
  }
  const dx=(p.x??i.x)-i.x,dy=(p.y??i.y)-i.y;
  if((dx||dy)&&(i.type==='frame'||i.type==='page'||i.type==='mind')){
    const ids=new Set(family(b,[id]).map(c=>c.id));
    for(const child of ids) if(child!==id){
      const c=b.get(child)!;
      b.update(child,{x:c.x+dx,y:c.y+dy});
    }
    for(const l of b.linkList()) if(l.via&&ids.has(l.from)&&ids.has(l.to))
      b.updateLink(l.id,{via:l.via.map(pt=>({x:pt.x+dx,y:pt.y+dy}))});
  }
  b.update(id,p);
}
