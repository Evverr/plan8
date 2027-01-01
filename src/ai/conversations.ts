import {useEffect,useState} from 'react';
import type {Board} from '../model/board';
import {objectKey,purgeArchive} from '../labs/chatArchive';
import {labOn} from '../labs/labs';
import {historyKey} from './session';

export type Status='idle'|'busy'|'ready';
type Chat={id:string;target?:Set<string>;status:Status};
export const general='[]';
export const contextId=(ids:Iterable<string>)=>JSON.stringify([...new Set(ids)].sort());

export function markRead(chats:Chat[],id?:string):Chat[]{
  return chats.map(c=>c.status==='ready' && (id===undefined || c.id===id) ? {...c,status:'idle'} : c);
}

export function chatKey(profile:string,board:string,provider:string,target?:Set<string>){
  // Retain existing board conversations. Never silently forward history to a different provider.
  return target?.size ? objectKey(board,profile,provider,[...target])
    : historyKey(profile,board)+(provider==='codex'?'':':'+provider);
}

export function forgetDeleted(board:string,deleted:Set<string>){
  // Only actual deletion events qualify. A board may still be empty during initial sync.
  void purgeArchive(board,deleted).catch(()=>{});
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
    // Undo/redo restores the same IDs, but cannot restore an erased local archive.
    // Close the affected windows now and defer forgetting until undo is gone.
    const absent=new Set<string>();
    const removed=(event:{changes:{keys:ReadonlyMap<string,{action:string}>}})=>{
      const deleted=new Set<string>();
      event.changes.keys.forEach((change,id)=>{
        if(change.action==='delete'){
          deleted.add(id);
          absent.add(id);
        }else absent.delete(id);
      });
      if(!deleted.size) return;
      setActive(id=>id!==general&&(JSON.parse(id) as string[]).some(i=>deleted.has(i))?general:id);
      setChats(list=>list.filter(c=>!c.target||![...deleted].some(id=>c.target!.has(id))));
    };
    const flush=()=>{
      if(!absent.size) return;
      const deleted=new Set([...absent].filter(id=>!board.items.has(id)&&!board.links.has(id)));
      absent.clear();
      if(deleted.size) forgetDeleted(boardId,deleted);
    };
    const cleared=({undoStackCleared,redoStackCleared}:{undoStackCleared:boolean;redoStackCleared:boolean})=>{
      if(undoStackCleared&&redoStackCleared) flush();
    };
    const leave=(event:PageTransitionEvent)=>{if(!event.persisted) flush();};
    board.items.observe(removed);
    board.links.observe(removed);
    board.undoManager.on('stack-cleared',cleared);
    window.addEventListener('pagehide',leave);
    return ()=>{
      board.items.unobserve(removed);
      board.links.unobserve(removed);
      board.undoManager.off('stack-cleared',cleared);
      window.removeEventListener('pagehide',leave);
      flush();
    };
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
    resume:ready?.id??busy?.id??(labOn("aiConversations")?active:general),
    markAllRead:()=>setChats(list=>markRead(list)),
    close:(id:string)=>setChats(list=>list.filter(c=>c.id!==id))};
}
