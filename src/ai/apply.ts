import type {Board} from '../model/board';
import {styleParts,visibleItem} from './sourceFacts';
import {matchesColor} from './calloutLabels';
import {referenceStyle} from '../editor/styleClipboard';
import {isOrdinaryFrame,type Item} from '../model/types';
import {frameMemberIds} from '../canvas/geometry';
import {pickedGroup,ungrouped} from '../labs/groups';
import {calloutCard,family} from './family';
import {editCallout} from './callouts';
import {changeChart} from './blocks';
import {tableAppearance} from './slideTemplates';
import {editableFields,editItem,editLink,object,requireValue as check} from './properties';

type Data=Record<string,unknown>;
type Targets={
  b:Board; ids:string[]; implicit:Set<string>; source:(ref:unknown)=>string;
  wrappers:Set<string>; locked:Set<string>; samples?:ReadonlyMap<string,string>; feedbackZoom?:number;
};
type Command={help:string; args:string[]; run:(ctx:Targets,a:Data)=>string[]};
const styleFields=new Set('color tc sc vc fo to so vo sw fs ff fw fi fu fx ta va mk mo rad textPaddingX textPaddingY shadow shadowBlur shadowColor shadowOpacity shadowX shadowY'.split(' '));
const textFields=new Set('tc to fs ff fw fi fu fx ta va mk mo'.split(' '));

export {styleParts} from './sourceFacts';

function styleItem(b:Board,source:Item,target:Item,implicit:Set<string>,fields?:string[]){
  if(calloutCard(b,target)){
    const values:Data={};
    for(const k of fields??['color','fo','sc','so']){
      check(['color','fo','sc','so'].includes(k));
      const value=read(b,source.id,k);
      if(value!==undefined) values[k]=value;
    }
    check(Object.keys(values).length);
    editCallout(b,target,values,implicit,1);
    return;
  }
  const from=styleParts(b,source),to=styleParts(b,target);
  const changes=[];
  for(const part of to?[to.face,to.label]:[target]){
    const data:Data={};
    for(const ref of from?[from.face,from.label]:[source]){
      const look=fields?Object.fromEntries(fields.map(k=>[k,read(b,ref.id,k)])):referenceStyle(b,ref,part);
      for(const [key,value] of Object.entries(look)){
        if(!editableFields.items.includes(key)) continue;
        const text=textFields.has(key);
        if(from&&text!==(ref===from.label)||to&&text!==(part===to.label)) continue;
        data[key]=value??null;
      }
    }
    if(Object.keys(data).length) changes.push({id:part.id,data});
  }
  check(changes.length);
  for(const change of changes) editItem(b,change.id,change.data);
}

export function itemKind(i:Item){
  if(i.feedbackCard&&i.shapeLine==='arrow') return 'callout';
  if(i.slides?.length) return 'presentation';
  if(i.webObject) return i.webObject.kind;
  if(i.shapeLine) return i.shapeLine==='arrow'?'arrow':'line';
  return i.objectLayout?.frame.cardTemplate?'card':i.pad?'pad':i.comp?'component':i.inst?'instance':i.doodle?'doodle':i.tl?'timeline':i.kb?'kanban':
    i.type==='page'?'document':i.code?'code':i.hd?'title':i.form?'form':i.poll?'poll':i.pt?'endpoint':i.type;
}

function read(b:Board,id:string,key:string){
  const i=b.get(id);
  if(key==='kind') return i?itemKind(i):'link';
  if(key==='text'&&i?.feedbackCard){
    const card=calloutCard(b,i);
    return card&&styleParts(b,card)?.label.text;
  }
  if(key==='chart'&&i) return i.chart?.kind;
  check((i?editableFields.items:editableFields.links).includes(key));
  const data=(i??b.getLink(id)) as unknown as Data;
  return data[key];
}

export function editTarget(b:Board,id:string,data:Data,implicit:Set<string>,feedbackZoom=1){
  if(b.getLink(id)) return editLink(b,id,data);
  const item=b.get(id)!;
  if(item.feedbackCard&&editCallout(b,item,data,implicit,feedbackZoom)) return;
  const parts=styleParts(b,item);
  if(parts&&('text' in data||'color' in data)){
    data={...data};
    for(const key of ['text','color'] as const) if(key in data){
      const part=key==='text'?parts.label:parts.face;
      implicit.add(part.id);
      editItem(b,part.id,{[key]:data[key]});
      delete data[key];
    }
    if(!Object.keys(data).length) return;
  }
  if('chart' in data){
    changeChart(b,item,data.chart);
    data={...data};
    delete data.chart;
    if(!Object.keys(data).length) return;
  }
  if('x' in data||'y' in data) for(const child of family(b,[id])) implicit.add(child.id);
  editItem(b,id,data);
}

function patch(ctx:Targets,compute:(id:string)=>Data){
  // Read all starting values first, even when both a parent and its parts are targeted.
  const changes=ctx.ids.map(id=>({id,data:compute(id)}));
  for(const {id,data} of changes){
    check(Object.keys(data).length>0);
    editTarget(ctx.b,id,data,ctx.implicit,ctx.feedbackZoom);
  }
  return ctx.ids;
}

function relative(ctx:Targets,a:Data,multiply:boolean){
  const fields=Object.entries(object(a.values));
  return patch(ctx,id=>Object.fromEntries(fields.map(([key,delta])=>{
    const value=read(ctx.b,id,key)??(key==='rot'?0:undefined);
    check(typeof value==='number'&&typeof delta==='number');
    return [key,multiply?value*delta:value+delta];
  })));
}

function stack(ctx:Targets,front:boolean){
  const {b,ids}=ctx;
  const items=ids.map(id=>{const i=b.get(id);check(i&&!i.host);return i;}).sort((a,b)=>a.z-b.z);
  const base=front?b.maxZ()+1:b.list().reduce((z,i)=>Math.min(z,i.z),0)-items.length;
  items.forEach((i,index)=>editItem(b,i.id,{z:base+index}));
  return ids;
}

function unpack({b,ids,implicit,locked,wrappers}:Targets){
  const all=b.list(),picked=new Set(ids);
  const items=ids.map(id=>{const i=b.get(id);check(i&&!i.host&&!i.stowed);return i;});
  const group=pickedGroup(all,picked);
  if(group){
    const paths=ungrouped(all,picked)!;
    for(const [id,gp] of paths) b.update(id,{gp});
    for(const parent of all) if(parent.groupPins?.[group.g]){
      const pins={...parent.groupPins};
      delete pins[group.g];
      implicit.add(parent.id);
      b.update(parent.id,{groupPins:Object.keys(pins).length?pins:undefined});
    }
    return ids;
  }
  const released=new Map<string,string[]>();
  for(const i of items){
    check(i.inst||i.comp||isOrdinaryFrame(i),'Выбери целую группу, экземпляр или обычный фрейм.');
    check(!i.comp||!all.some(c=>c.inst===i.id),'У оригинала есть экземпляры. Для отвязки выбери экземпляр.');
    const parts=i.inst?all.filter(c=>c.host===i.id).map(c=>c.id):frameMemberIds(i,all);
    check(parts.length>0&&parts.every(id=>b.get(id)&&!picked.has(id)&&!locked.has(id)));
    released.set(i.id,parts);
    wrappers.add(i.id);
    if(i.inst) for(const id of parts){
      // Keep local overrides, geometry, groups and internal connectors on the existing IDs.
      b.update(id,{host:undefined,from:undefined,ovr:undefined,localGeometry:undefined});
    }
  }
  // Preserve containment without accidentally absorbing unrelated overlapping objects.
  for(const parent of all){
    const change:Partial<Item>={};
    if(parent.members?.some(id=>picked.has(id)))
      change.members=[...new Set(parent.members.flatMap(id=>released.get(id)??[id]))];
    if(parent.first&&picked.has(parent.first)) change.first=undefined;
    if(parent.standsIn&&picked.has(parent.standsIn)) change.standsIn=undefined;
    if(Object.keys(change).length){
      implicit.add(parent.id);
      b.update(parent.id,change);
    }
  }
  b.remove(ids);
  return [...new Set([...released.values()].flat())];
}

// A single registry drives both discovery in the model's live board snapshot
// and execution. Commands only receive the staged replica, never a live Editor.
const commands:Record<string,Command>={
  select:{help:'выбрать объекты для следующего действия',args:[],run:ctx=>ctx.ids},
  set:{help:'задать свойства из values',args:['values'],run:(ctx,a)=>patch(ctx,()=>object(a.values))},
  add:{help:'прибавить values к числам каждого объекта',args:['values'],run:(ctx,a)=>relative(ctx,a,false)},
  multiply:{help:'умножить числа каждого объекта на коэффициенты из values',args:['values'],run:(ctx,a)=>relative(ctx,a,true)},
  style:{help:'перенести совместимое оформление с образца source без содержимого',args:['source'],run:(ctx,a)=>{
    const sample=typeof a.source==='string'?ctx.samples?.get(a.source):undefined;
    const source=ctx.b.get(sample??ctx.source(a.source));
    check(source);
    const ids=ctx.ids.filter(id=>id!==source.id);
    check(ids.length);
    for(const id of ids){
      const target=ctx.b.get(id);
      check(target);
      if(source.type==='table'&&target.type==='table') ctx.b.update(id,tableAppearance(target,source));
      else styleItem(ctx.b,source,target,ctx.implicit);
    }
    return ids;
  }},
  copy:{help:'перенести перечисленные свойства fields с объекта source',args:['source','fields'],run:(ctx,a)=>{
    const sample=typeof a.source==='string'?ctx.samples?.get(a.source):undefined;
    const source=sample??ctx.source(a.source);
    check(Array.isArray(a.fields)&&a.fields.length<=editableFields.items.length);
    if(sample){
      const ref=ctx.b.get(sample);
      check(ref&&a.fields.every(key=>typeof key==='string'&&styleFields.has(key)));
      for(const id of ctx.ids){
        const target=ctx.b.get(id);
        check(target);
        styleItem(ctx.b,ref,target,ctx.implicit,a.fields);
      }
      return ctx.ids;
    }
    const values=Object.fromEntries(a.fields.map(key=>{
      check(typeof key==='string');
      return [key,read(ctx.b,source,key)??null];
    }));
    return patch(ctx,()=>values);
  }},
  front:{help:'на передний план',args:[],run:ctx=>stack(ctx,true)},
  back:{help:'на задний план',args:[],run:ctx=>stack(ctx,false)},
  unpack:{help:'разгруппировать, отвязать экземпляр или снять обычный фрейм на месте, возвращает части',args:[],run:unpack},
};

export const capabilities={...editableFields,callout:['text','color','tip','cardAt','side','x','y','fo','sc','so'],
  chart:['bar','line','pie','radar','funnel'],actions:Object.fromEntries(Object.entries(commands).map(([key,c])=>[key,c.args.length?c.help+' ('+c.args.join(', ')+')':c.help]))};

export function matches(b:Board,id:string,filter:Data){
  if('kind' in filter&&read(b,id,'kind')!==filter.kind) return false;
  const item=b.get(id);
  return Object.entries(filter).every(([key,value])=>{
    if(item?.type==='task'&&key==='st') return (item.st??(item.done?'done':'todo'))===value;
    if(item&&key==='color') return matchesColor(visibleItem(b,item),value);
    if(item&&key==='text'&&!item.feedbackCard) return visibleItem(b,item).text===value;
    return read(b,id,key)===value;
  });
}

export function apply(ctx:Targets,a:Data){
  check(typeof a.action==='string'&&Object.hasOwn(commands,a.action));
  const command=commands[a.action];
  const keys=['op','action','ids','where','inside',...command.args];
  check(Object.keys(a).every(k=>keys.includes(k))&&command.args.every(k=>Object.hasOwn(a,k)));
  const filter=a.where===undefined?{}:object(a.where);
  const ids=ctx.ids.filter(id=>matches(ctx.b,id,filter));
  check(ids.length,'Нет подходящих объектов в выделении.');
  for(const id of ids) ctx.source(id);
  return command.run({...ctx,ids},a);
}
