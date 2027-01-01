import {commandBudget} from './limits';
import type {Board} from '../model/board';
import {uid,type Item,type Link} from '../model/types';
import {syncOps} from '../model/components';
import {copiesOf} from '../editor/copies';
import {editCallout} from './callouts';
import {boundsOf} from '../canvas/geometry';
import {family,lockedIds} from './family';
import {assets,editItem,number,object,requireValue as check,slot} from './properties';

type Data=Record<string,unknown>;

// Materialise exactly this instance on the draft so overrides can be applied
// before the editor's next sync. Never run unrelated repairs on the source.
function instance(b:Board,master:Item,src:Item[],links:Link[],dx:number,dy:number){
  const id=uid();
  const root:Item={id,type:'frame',inst:master.id,born:Date.now(),members:[],text:master.text,
    x:master.x+dx,y:master.y+dy,w:master.fold?.w??master.w,h:master.fold?.h??master.h,z:b.maxZ()+1,ly:master.ly};
  const ops=syncOps([...src,root],links);
  const items=[{...root,...ops.change.get(id)},...ops.add.filter(i=>i.host===id)];
  const map=new Map([[master.id,id]]);
  for(const i of items) if(i.from) map.set(i.from,i.id);
  return {items,map,links:ops.addLinks.filter(l=>l.id.startsWith(id+'~')).map(l=>({
    ...l,via:l.via?.map(p=>({x:p.x+dx,y:p.y+dy})),
  }))};
}

export function duplicate(b:Board,ids:string[],a:Data,limit:number){
  const variants=a.variants??[],vary=a.vary??[];
  check(Array.isArray(variants)&&Array.isArray(vary));
  const n=number(a.count??(variants.length||1),1,limit,true);
  check(!variants.length||variants.length===n,'Для каждой копии нужен свой набор изменений.');
  check(a.independent===undefined||typeof a.independent==='boolean');
  const columns=number(a.columns??Math.ceil(Math.sqrt(n)),1,commandBudget,true);
  const gap=number(a.gap??24,0,10000);
  const src=family(b,ids),inside=new Set(src.map(i=>i.id));
  const links=b.linkList().filter(l=>inside.has(l.from)&&inside.has(l.to));
  const standalone=ids.filter(id=>b.getLink(id)&&!links.some(l=>l.id===id));
  check(src.length||standalone.length);
  check((src.length+links.length+standalone.length)*n<=2000,'Слишком много вложенных элементов. Сделай меньше копий за раз.');
  const master=src.find(i=>i.comp&&ids.includes(i.id));
  if(master&&!a.independent) check(ids.every(id=>id===master.id||family(b,[master.id]).some(i=>i.id===id)),'Копируй каждый оригинал компонента отдельной командой.');
  const choices=new Map<string,{key:keyof typeof assets;values:string[]}>();
  for(const id of vary){
    check(typeof id==='string'&&inside.has(id));
    const i=b.get(id)!,key=slot(i);
    check(key,'Для разных вариантов выбери эмодзи, иконку или стикер.');
    const values=assets[key].filter(v=>v!==i[key]);
    check(values.length>=n,'В наборе недостаточно разных вариантов.');
    choices.set(id,{key,values});
  }
  const box=boundsOf(src)??{x:0,y:0,w:0,h:0};
  const x=a.x===undefined?box.x+box.w+gap:number(a.x,-1e7,1e7);
  const y=a.y===undefined?box.y:number(a.y,-1e7,1e7);
  const made:string[]=[],picked:string[]=[],origins=new Map<string,string>();
  for(let k=0;k<n;k++){
    const dx=x-box.x+(k%columns)*(box.w+gap),dy=y-box.y+Math.floor(k/columns)*(box.h+gap);
    const copy=master&&!a.independent?instance(b,master,src,links,dx,dy):copiesOf(
      src.map(i=>({...i,x:i.x+dx,y:i.y+dy})),
      links.map(l=>({...l,via:l.via?.map(p=>({x:p.x+dx,y:p.y+dy}))})),0,b.maxZ(),!!a.independent);
    for(const i of copy.items){
      if(i.comp){delete i.first;delete i.standsIn;delete i.stowed;delete i.lib;delete i.obj;}
      if(a.independent && i.inst && !inside.has(i.inst)&&!copy.items.some(line=>line.feedbackCard===i.id)){delete i.inst;delete i.grow;delete i.stowed;}
      if(a.independent && i.host && !copy.items.find(c=>c.id===i.host)?.inst){
        delete i.host;delete i.from;delete i.ovr;delete i.localGeometry;
      }
      b.add(i);made.push(i.id);
    }
    for(const id of ids){
      const mapped=copy.map.get(id);
      if(mapped){picked.push(mapped);origins.set(mapped,id);}
    }
    for(const l of copy.links) b.addLink(l);
    for(const id of standalone){
      const linkId=uid();
      b.addLink({...b.getLink(id)!,id:linkId});
      picked.push(linkId);
    }
    const edits=variants[k]??[];
    check(Array.isArray(edits)&&edits.length<=100);
    const patch=(source:unknown,data:Data)=>{
      check(typeof source==='string');
      const id=copy.map.get(source);
      check(id&&!b.get(id)?.lock,'Для замены укажи id элемента внутри образца.');
      // Positions in a variant are expressed in the source coordinate system.
      const moved={...data};
      if('x' in data) moved.x=number(data.x,-1e7,1e7)+dx;
      if('y' in data) moved.y=number(data.y,-1e7,1e7)+dy;
      if(!editCallout(b,b.get(id)!,moved,new Set(),1)) editItem(b,id,moved);
    };
    for(const [id,{key,values}] of choices) patch(id,{[key]:values[k]});
    for(const edit of edits){const {id,...data}=object(edit);patch(id,data);}
  }
  return {made,picked,count:n,origins};
}

// Remove the same owned contents as the board. Preserve other instances when
// deleting a visible master by detaching them, as the component synchroniser does.
export function erase(b:Board,ids:string[],allowed:Set<string>){
  const all=b.list(),locked=lockedIds(b);
  const gone=new Set([...ids,...family(b,ids).map(i=>i.id)]);
  const masters=new Set<string>();
  for(const i of all) if(gone.has(i.id)&&i.inst&&b.get(i.inst)?.stowed &&
      !all.some(other=>other.inst===i.inst&&!other.stowed&&!gone.has(other.id))) masters.add(i.inst);
  if(masters.size) for(const i of family(b,[...masters,...all.filter(i=>i.inst&&masters.has(i.inst)).map(i=>i.id)])) gone.add(i.id);
  const left=b.linkList().filter(l=>!gone.has(l.id)&&!gone.has(l.from)&&!gone.has(l.to));
  const endpoints=new Set(b.linkList().flatMap(l=>[l.from,l.to]));
  const retained=new Set(left.flatMap(l=>[l.from,l.to]));
  for(const i of all) if(i.pt&&endpoints.has(i.id)&&!retained.has(i.id)) gone.add(i.id);
  for(const i of all){
    if(gone.has(i.id)){
      check(!locked.has(i.id)&&(!i.host||gone.has(i.host)),'Нельзя удалить заблокированный объект или часть экземпляра.');
      allowed.add(i.id);
      continue;
    }
    const patch:Partial<Item>={};
    if(i.members?.some(id=>gone.has(id))) patch.members=i.members.filter(id=>!gone.has(id));
    if(i.inst&&gone.has(i.inst)) Object.assign(patch,{inst:undefined,stowed:undefined,grow:undefined});
    if(i.host&&gone.has(b.get(i.host)?.inst??'')) Object.assign(patch,{host:undefined,from:undefined,ovr:undefined,localGeometry:undefined});
    if(i.first&&gone.has(i.first)) patch.first=undefined;
    if(i.standsIn&&gone.has(i.standsIn)) patch.standsIn=undefined;
    if(Object.keys(patch).length){check(!locked.has(i.id));allowed.add(i.id);b.update(i.id,patch);}
  }
  b.remove(gone);
  return masters.size;
}
