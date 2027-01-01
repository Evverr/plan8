import {desktopEvent} from './desktopTools';
import type {Message} from '../ai/session';
import {readJSON,writeText} from '../storage';

// Outside the shared Y.Doc and outside the planx-<id> namespace discovered by the shelf.
export const archiveName='planx:object-chats';
export const objectPrefix='planx-ai-object:';
export const objectKey=(board:string,profile:string,provider:string,ids:string[])=>
  objectPrefix+JSON.stringify([board,profile,provider,JSON.stringify([...ids].sort())]);

export type Archive={messages:Message[]; summary:string};
export type PortableChat=Archive & {provider:string; ids:string[]};
export function validChat(value:unknown):value is PortableChat {
  const c=value as PortableChat;
  return !!c && typeof c.provider==='string' && /^[\w.-]{1,128}$/.test(c.provider)
    && Array.isArray(c.ids) && c.ids.length>0
    && c.ids.every(id=>typeof id==='string' && !!id && id.length<=256)
    && typeof c.summary==='string' && c.summary.length<=1200
    && Array.isArray(c.messages) && c.messages.length>0 && c.messages.every(validMessage);
}
function validMessage(m:Message){
  return !!m && (m.role==='user'||m.role==='assistant') && typeof m.text==='string'
    && (m.failed===undefined||typeof m.failed==='boolean') && (m.at===undefined||(Number.isSafeInteger(m.at)&&m.at>=0&&m.at<=8640000000000000));
}
export function legacyKeys(board:string,match:(ids:string[],profile:string,provider:string)=>boolean){
  try {
    return Object.keys(localStorage).filter(key=>{
      if(!key.startsWith(objectPrefix+'['+JSON.stringify(board)+',')) return false;
      try {
        const [,profile,provider,target]=JSON.parse(key.slice(objectPrefix.length));
        const ids=JSON.parse(target);
        return Array.isArray(ids) && match(ids,profile,provider);
      } catch {return false;}
    });
  } catch {return [];}
}
export function legacyMessages(keys:string[]){
  return keys.flatMap(key=>{
    const rows=readJSON<Message[]>(key);
    return Array.isArray(rows)?rows.filter(validMessage):[];
  });
}

function transact(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>void){
  return new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open(archiveName,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('turns');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      try {
        const tx=db.transaction('turns',mode);
        tx.oncomplete=()=>resolve();
        tx.onabort=()=>reject(tx.error);
        run(tx.objectStore('turns'));
      } catch(e){reject(e);}
      finally {db.close();}
    };
  });
}

// Separate rows for each turn. The transaction assigns the next sequence number even
// if two tabs or two branches of the same map finish a request at the same time.
const range=(key:string)=>IDBKeyRange.bound([key],[key,[]]);
type Chunk=Archive & {sources?:string[]};
// Move an existing per-slide archive once, atomically with the destination read.
// Never merge conversations from a different board, profile or provider.
export async function readArchive(key:string,legacy:string[]=[],previous?:string):Promise<Archive>{
  const result:Archive={messages:[],summary:''};
  await transact(legacy.length||previous?'readwrite':'readonly',store=>{
    const prior=previous&&previous!==key?store.getAll(range(previous)):undefined;
    const request=store.getAll(range(key));
    request.onsuccess=()=>{
      const chunks=request.result as Chunk[];
      if(prior?.result.length&&previous){
        for(const chunk of prior.result as Chunk[]){
          store.add(chunk,[key,chunks.length]);
          chunks.push(chunk);
        }
        store.delete(range(previous));
      }
      const imported=new Set(chunks.flatMap(chunk=>chunk.sources??[]));
      const sources=legacy.filter(k=>!imported.has(k));
      const old=legacyMessages(sources);
      if(old.length){
        const chunk={messages:old,summary:'',sources};
        store.add(chunk,[key,chunks.length]);
        chunks.push(chunk);
      }
      for(const chunk of chunks){
        for(const m of chunk.messages) result.messages.push(m);
        if(chunk.summary) result.summary=chunk.summary;
      }
    };
  });
  for(const k of legacy) writeText(k,null);
  return result;
}

const events=new EventTarget();
// Blocking persistent storage in an embedded view must not prevent Plan from starting.
let channel:BroadcastChannel|undefined;
function connect(){
  if(channel || typeof window==='undefined' || typeof BroadcastChannel==='undefined') return;
  try {
    channel=new BroadcastChannel(archiveName);
    channel.onmessage=e=>events.dispatchEvent(new Event(e.data));
  } catch { /* Same-window updates still work. */ }
}
function notify(key:string){
  events.dispatchEvent(new Event(key));
  channel?.postMessage(key);
}
export function watchArchive(key:string,reload:()=>void){
  connect();
  events.addEventListener(key,reload);
  return ()=>events.removeEventListener(key,reload);
}
export async function appendArchive(key:string,chunk:Archive){
  await transact('readwrite',store=>{
    const last=store.openKeyCursor(range(key),'prev');
    last.onsuccess=()=>{
      const n=last.result?(last.result.key as [string,number])[1]+1:0;
      store.add(chunk,[key,n]);
    };
  });
  notify(key);
}
export async function clearArchive(key:string){
  await transact('readwrite',store=>{store.delete(range(key));});
  notify(key);
}

// Board keys start with [profile, board], followed by optional provider, thread
// and metadata suffixes. Never match a board ID by substring.
const boardPrefix='planx-ai:';
function boardChat(key:string,board:string){
  if(!key.startsWith(boardPrefix+'[')) return false;
  try{
    const pair=JSON.parse(key.slice(boardPrefix.length,key.lastIndexOf(']')+1));
    return Array.isArray(pair)&&pair.length===2&&pair[1]===board;
  }catch{return false;}
}

export async function purgeArchive(board:string,deleted?:Set<string>){
  const matches=(ids:string[])=>!deleted || ids.some(id=>deleted.has(id));
  for(const k of legacyKeys(board,matches)) writeText(k,null);
  if(!deleted){
    try{
      for(const k of Object.keys(localStorage)) if(boardChat(k,board)) writeText(k,null);
    }catch{ /* Storage can be unavailable in an embedded view. */ }
  }
  const clearing=desktopEvent({type:'clear',board,deleted:deleted?[...deleted]:undefined});
  if(typeof indexedDB==='undefined') return;
  const prefix=objectPrefix+'['+JSON.stringify(board)+',';
  await transact('readwrite',store=>{
    if(!deleted){
      const chats=store.openKeyCursor(IDBKeyRange.bound([boardPrefix],[boardPrefix+'\uffff']));
      chats.onsuccess=()=>{
        const cursor=chats.result;
        if(!cursor) return;
        const [key]=cursor.key as [string,number];
        if(boardChat(key,board)) store.delete(range(key));
        cursor.continue([key,[]]);
      };
    }
    const scan=store.openKeyCursor(IDBKeyRange.bound([prefix],[prefix+'\uffff']));
    scan.onsuccess=()=>{
      const cursor=scan.result;
      if(!cursor) return;
      const key=(cursor.key as [string,number])[0];
      const ids=JSON.parse(JSON.parse(key.slice(objectPrefix.length))[3]);
      if(matches(ids)) store.delete(range(key));
      cursor.continue([key,[]]);
    };
  });
  await clearing;
}
