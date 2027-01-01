import {desktopEvent} from '../labs/desktopTools';
import {useLayoutEffect,useMemo,useState} from 'react';
import type {Board} from '../model/board';
import {writeText} from '../storage';
import {appendArchive,clearArchive,legacyKeys,legacyMessages,readArchive,watchArchive,type Archive} from '../labs/chatArchive';
import {memoryIds} from '../labs/objectMemory';
import {boardThreads,cacheThreadName,chooseThread,forgetThread,renameThread,threadKey} from './boardThreads';
import {chatKey} from './conversations';
import type {Message,BoardResult} from './session';

export function useArchive(board:Board,boardId:string,profile:string,provider:string,target?:Set<string>,separate=false,enhanced=false){
  const {ids,base,oldKey}=useMemo(()=>{
    const original=[...target??[]];
    const ids=memoryIds(board,original,enhanced);
    const base=chatKey(profile,boardId,provider,new Set(ids));
    const oldKey=enhanced&&original.length?chatKey(profile,boardId,provider,new Set(memoryIds(board,original,false))):base;
    return {ids,base,oldKey};
  },[board,board.getVersion(),target,boardId,profile,provider,enhanced]);
  const object=ids.length>0;
  const [saved,setThreads]=useState(()=>separate&&!object?boardThreads(base):undefined);
  const threads=separate&&!object?saved??boardThreads(base):undefined;
  const key=threadKey(base,threads?.active??'');
  function rename(name:string){
    if(!threads||object) return;
    renameThread(base,threads.active,name);
    setThreads({...threads});
  }
  async function remove(){
    if(!threads||object||!await clear()) return;
    const next=forgetThread(base,threads.active);
    setThreads(next);
    return next.active;
  }
  function switchThread(id:string){
    if(!threads||object) return;
    setThreads(chooseThread(base,id));
  }
  const [data,setData]=useState<Archive>({messages:[],summary:''});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  function sources(){
    if(!object) return [key];
    return legacyKeys(boardId,(old,p,service)=>p===profile && service===provider &&
      chatKey(p,boardId,service,new Set(memoryIds(board,old,enhanced)))===key);
  }
  useLayoutEffect(()=>{
    let generation=0;
    setLoading(true);
    setError(false);
    setData({messages:[],summary:''});
    async function reload(legacy:string[]=[]){
      const token=++generation;
      try {
        const archive=await readArchive(key,legacy,object&&oldKey!==base?oldKey:undefined);
        if(token===generation){
          if(!object) cacheThreadName(key,archive.messages[0]?.text);
          setData(archive);
        }
      } catch {
        if(token===generation){
          if(legacy.length) setData({messages:legacyMessages(legacy),summary:''});
          setError(true);
        }
      } finally {
        if(token===generation) setLoading(false);
      }
    }
    void reload(sources());
    const stop=watchArchive(key,()=>void reload());
    return ()=>{generation++;stop();};
  },[key,oldKey]);

  async function clear(){
    try {await clearArchive(key);}
    catch {setError(true);return false;}
    for(const k of sources()) writeText(k,null);
    if(!object) cacheThreadName(key);
    await desktopEvent({type:'clear',key});
    setError(false);
    setData({messages:[],summary:''});
    return true;
  }
  function record(prompt:string,text:string,failed=false,summary='',localTurn?:string,result?:BoardResult){
    const flags={...(failed?{failed:true}:{}),at:Date.now()};
    const turn:Message[]=[{role:'user',text:prompt,...flags},{role:'assistant',text,...flags,...(localTurn?{localTurn}:{}),...(result?{result}:{})}];
    if(!object&&!data.messages.length) cacheThreadName(key,prompt);
    const nextSummary=object||enhanced?summary:'';
    setData(prev=>({messages:[...prev.messages,...turn],summary:nextSummary||prev.summary}));
    void appendArchive(key,{messages:turn,summary:nextSummary}).catch(()=>setError(true));
  }
  return {data,loading,error,clear,record,ids,key,base,threads,switchThread,rename,remove};
}
