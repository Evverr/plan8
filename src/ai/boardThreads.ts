import {readJSON,readText,writeJSON,writeText} from '../storage';
import type {Board} from '../model/board';
import type {Message} from './session';
import {general,type Status} from './conversations';

// The original conversation remains at its existing key. The index holds IDs
// only. Manual names are independent of the first message and its cached title.
export type BoardThreads={active:string;ids:string[]};
export const threadKey=(base:string,id:string)=>id?base+':thread:'+id:base;
const index=(base:string)=>base+':dialogs';
export function boardThreads(base:string):BoardThreads{
  const stored=readJSON<BoardThreads>(index(base));
  const ids=Array.isArray(stored?.ids)?stored.ids.filter(id=>typeof id==='string'&&(!id||/^[a-f0-9-]{36}$/.test(id))):[];
  if(!ids.length) ids.push('');
  return {active:stored&&ids.includes(stored.active)?stored.active:ids[0],ids:[...new Set(ids)]};
}
export function chooseThread(base:string,id:string){
  const list=boardThreads(base);
  if(!list.ids.includes(id)) list.ids.push(id);
  list.active=id;
  writeJSON(index(base),list);
  return list;
}
export function forgetThread(base:string,id:string){
  const list=boardThreads(base);
  const position=list.ids.indexOf(id);
  if(position<0) return list;
  list.ids.splice(position,1);
  if(!list.ids.length) list.ids.push('');
  if(list.active===id) list.active=list.ids[Math.min(position,list.ids.length-1)];
  writeText(threadKey(base,id)+':name',null);
  writeJSON(index(base),list);
  return list;
}
export function renameThread(base:string,id:string,name:string){
  writeText(threadKey(base,id)+':name',title(name)||null);
}
function title(first?:string){
  const label=typeof first==='string'?first.replace(/\s+/g,' ').trim():'';
  return label.length>44?label.slice(0,43)+'…':label;
}
// The picker only needs the first line, even for a closed thread with years of messages.
export function cacheThreadName(key:string,first?:string){
  const label=title(first)||null;
  if(readText(key+':title')!==label) writeText(key+':title',label);
}
export function threadName(base:string,id:string,english:boolean){
  const key=threadKey(base,id);
  const label=readText(key+':name')||readText(key+':title')||title(readJSON<Message[]>(key)?.[0]?.text);
  return label||(id?(english?'New conversation':'Новый диалог'):(english?'Board chat':'Чат доски'));
}
function objectCount(n:number,english:boolean,stickies:boolean){
  if(english) return n+(stickies?' sticky note':' object')+(n===1?'':'s');
  const suffix=n%100>=11&&n%100<=14?'ов':n%10===1?'':n%10>=2&&n%10<=4?'а':'ов';
  return n+(stickies?' стикер':' объект')+suffix;
}
export function selectionName(n:number,english:boolean){
  if(!n) return english?'Whole board':'Вся доска';
  return objectCount(n,english,false);
}
export function selectionCaption(board:Board,ids:ReadonlySet<string>,english:boolean,pinned=false){
  const n=ids.size;
  if(!n) return '';
  let stickies=true;
  for(const id of ids){
    const item=board.get(id);
    if(item?.type!=='sticky'||item.pad){stickies=false;break;}
  }
  const count=objectCount(n,english,stickies);
  if(pinned) return (english?'Pinned · ':'Закреплено · ')+count;
  if(english) return count+' selected';
  return (n%10===1&&n%100!==11?'Выделен ':'Выделено ')+count;
}

// In the compact picker the board's saved dialogs take the place of its single row.
export function compactContexts(options:{id:string;label:string;status:Status}[],current:string,
  dialogs:{id:string;title:string}[]|undefined,active:string|undefined,english:boolean,enhanced=false){
  return options.flatMap<{id:string;thread?:string;selected:boolean;label:string}>(({id,label,status})=>{
    const suffix=status==='busy'?(english?' · In progress':' · В работе'):
      status==='ready'?(english?' · Answer ready':' · Ответ готов'):'';
    const name=id===general?(enhanced?(english?'Board chat':'Чат доски'):selectionName(0,english)):label;
    if(id===general&&dialogs){
      return dialogs.map((d,i)=>({id,thread:d.id,selected:d.id===active,
        label:dialogs.length>1?(i+1)+' · '+d.title:enhanced?d.title:name}));
    }
    return [{id,thread:undefined,selected:id===current,label:name+suffix}];
  });
}
