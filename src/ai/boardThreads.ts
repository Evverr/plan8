import {readJSON,writeJSON} from '../storage';
import type {Message} from './session';
import {general,type Status} from './conversations';

// The original conversation remains at its existing key. The index holds IDs
// only. Labels come from the actual first message and vanish on clearing it.
export type BoardThreads={active:string;ids:string[]};
export const threadKey=(base:string,id:string)=>id?base+':thread:'+id:base;
const index=(base:string)=>base+':dialogs';
export function boardThreads(base:string):BoardThreads{
  const stored=readJSON<BoardThreads>(index(base));
  const ids=Array.isArray(stored?.ids)?stored.ids.filter(id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)):[];
  return {active:stored&&ids.includes(stored.active)?stored.active:'',ids:[...new Set(['',...ids])]};
}
export function chooseThread(base:string,id:string){
  const list=boardThreads(base);
  if(!list.ids.includes(id)) list.ids.push(id);
  list.active=id;
  writeJSON(index(base),list);
  return list;
}
export function threadName(base:string,id:string,english:boolean){
  const first=readJSON<Message[]>(threadKey(base,id))?.[0]?.text;
  const label=typeof first==='string'?first.replace(/\s+/g,' ').trim():'';
  if(!label) return id?(english?'New conversation':'Новый диалог'):(english?'Main conversation':'Основной диалог');
  return label.length>44?label.slice(0,43)+'…':label;
}
export function selectionName(n:number,english:boolean){
  if(!n) return english?'Whole board':'Вся доска';
  if(english) return n+' object'+(n===1?'':'s');
  const suffix=n%100>=11&&n%100<=14?'ов':n%10===1?'':n%10>=2&&n%10<=4?'а':'ов';
  return n+' объект'+suffix;
}

// In the compact picker the board's saved dialogs take the place of its single row.
export function compactContexts(options:{id:string;label:string;status:Status}[],current:string,
  dialogs:{id:string;title:string}[]|undefined,active:string|undefined,english:boolean){
  return options.flatMap<{id:string;thread?:string;selected:boolean;label:string}>(({id,label,status})=>{
    const suffix=status==='busy'?(english?' · In progress':' · В работе'):
      status==='ready'?(english?' · Answer ready':' · Ответ готов'):'';
    const name=id===general?selectionName(0,english):label;
    if(id===general&&dialogs){
      return dialogs.map((d,i)=>({id,thread:d.id,selected:d.id===active,
        label:dialogs.length>1?(i+1)+' · '+d.title:name}));
    }
    return [{id,thread:undefined,selected:id===current,label:name+suffix}];
  });
}
