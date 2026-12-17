import {useEffect,useState} from 'react';
import type {Board} from '../model/board';
import {writeText} from '../storage';
import {historyKey} from './session';

export type Status='idle'|'busy'|'ready';
type Chat={id:string;target?:Set<string>;status:Status};
export const general='[]';
export const contextId=(ids:Iterable<string>)=>JSON.stringify([...new Set(ids)].sort());
const prefix='planx-ai-object:';

export function markRead(chats:Chat[],id?:string):Chat[]{
  return chats.map(c=>c.status==='ready' && (id===undefined || c.id===id) ? {...c,status:'idle'} : c);
}

export function chatKey(profile:string,board:string,provider:string,target?:Set<string>){
  // Retain existing board conversations. Never silently forward history to a different provider.
  return target?.size ? prefix+JSON.stringify([board,profile,provider,contextId(target)])
    : historyKey(profile,board)+(provider==='codex'?'':':'+provider);
}

export function forgetDeleted(board:string,deleted:Set<string>){
  // Only actual deletion events qualify. A board may still be empty during initial sync.
  try {
    const start=prefix+'['+JSON.stringify(board)+',';
    for(const key of Object.keys(localStorage)){
      if(!key.startsWith(start)) continue;
      try {
        const ids:string[]=JSON.parse(JSON.parse(key.slice(prefix.length))[3]);
        if(ids.some(id=>deleted.has(id))) writeText(key,null);
      } catch { /* Ignore unrelated or damaged entries. */ }
    }
  } catch { /* Storage may be unavailable. */ }
}

function label(board:Board,chat:Chat){
  const ids=chat.target;
  if(!ids) return 'Вся доска';
  const id=[...ids][0],item=board.get(id);
  const name=item?.text?.trim().replace(/\s+/g,' ').slice(0,40)||item?.emoji||item?.icon||
    (board.getLink(id)?'Линия':'Объект');
  return ids.size>1 ? name+' и ещё '+(ids.size-1) : name;
}

export function useConversations(board:Board,boardId:string){
  const [chats,setChats]=useState<Chat[]>([]);
  const [active,setActive]=useState(general);
  useEffect(()=>{
    const removed=(event:{changes:{keys:ReadonlyMap<string,{action:string}>}})=>{
      const deleted=new Set<string>();
      event.changes.keys.forEach((change,id)=>{if(change.action==='delete') deleted.add(id);});
      if(!deleted.size) return;
      forgetDeleted(boardId,deleted);
      setChats(list=>list.filter(c=>!c.target||![...deleted].some(id=>c.target!.has(id))));
    };
    board.items.observe(removed);
    board.links.observe(removed);
    return ()=>{board.items.unobserve(removed);board.links.unobserve(removed);};
  },[board,boardId]);

  function open(id:string){
    // Preserve mount order and numbering when switching. Moving a dialog in
    // the DOM would also trigger the shared exit animation and duplicate it.
    setChats(list=>{
      if(list.some(c=>c.id===id))
        return markRead(list,id);
      return [...list,{id,target:id===general?undefined:new Set<string>(JSON.parse(id)),status:'idle'}];
    });
    setActive(id);
  }
  function status(id:string,status:Status){
    setChats(list=>list.map(c=>c.id===id?{...c,status}:c));
  }
  const ready=chats.find(c=>c.status==='ready');
  const busy=chats.find(c=>c.status==='busy');
  const options=[chats.find(c=>c.id===general)??{id:general,status:'idle' as const},
    ...chats.filter(c=>c.id!==general)].map(c=>({id:c.id,label:label(board,c),status:c.status}));
  return {chats,active,open,status,options,star:busy?.status??ready?.status??'idle',
    resume:ready?.id??busy?.id??general,
    markAllRead:()=>setChats(list=>markRead(list)),
    close:(id:string)=>setChats(list=>list.filter(c=>c.id!==id))};
}
