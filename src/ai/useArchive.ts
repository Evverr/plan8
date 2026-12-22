import {desktopEvent} from '../labs/desktopTools';
import {useLayoutEffect,useState} from 'react';
import type {Board} from '../model/board';
import {readJSON,writeJSON,writeText} from '../storage';
import {appendArchive,clearArchive,legacyKeys,legacyMessages,readArchive,watchArchive,type Archive} from '../labs/chatArchive';
import {memoryIds} from '../labs/objectMemory';
import {boardThreads,chooseThread,threadKey} from './boardThreads';
import {chatKey} from './conversations';
import type {Message} from './session';

export function useArchive(board:Board,boardId:string,profile:string,provider:string,target?:Set<string>,separate=false){
  const ids=memoryIds(board,[...target??[]]);
  const object=ids.length>0;
  const base=chatKey(profile,boardId,provider,new Set(ids));
  const [threads,setThreads]=useState(()=>separate&&!object?boardThreads(base):undefined);
  const key=threadKey(base,threads?.active??'');
  function switchThread(id:string){
    if(!threads||object) return;
    const next=chooseThread(base,id);
    setData({messages:readJSON<Message[]>(threadKey(base,id))??[],summary:''});
    setError(false);
    setThreads(next);
  }
  const [data,setData]=useState<Archive>(()=>({messages:readJSON<Message[]>(key)??[],summary:''}));
  const [loading,setLoading]=useState(object);
  const [error,setError]=useState(false);
  function sources(){
    return legacyKeys(boardId,(old,p,service)=>p===profile && service===provider &&
      chatKey(p,boardId,service,new Set(memoryIds(board,old)))===key);
  }
  useLayoutEffect(()=>{
    if(!object) return;
    let generation=0;
    setLoading(true);
    setError(false);
    setData({messages:[],summary:''});
    async function reload(legacy:string[]=[]){
      const token=++generation;
      try {
        const archive=await readArchive(key,legacy);
        if(token===generation) setData(archive);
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
  },[key]);

  async function clear(){
    if(object){
      try {await clearArchive(key);}
      catch {setError(true);return false;}
      for(const k of sources()) writeText(k,null);
    }else writeText(key,null);
    await desktopEvent({type:'clear',key});
    setError(false);
    setData({messages:[],summary:''});
    return true;
  }
  function record(prompt:string,text:string,failed=false,summary='',localTurn?:string){
    const flags={...(failed?{failed:true}:{}),...(object?{at:Date.now()}:{})};
    const turn:Message[]=[{role:'user',text:prompt,...flags},{role:'assistant',text,...flags,...(localTurn?{localTurn}:{})}];
    if(!object){
      const messages=[...data.messages,...turn].slice(-60);
      writeJSON(key,messages);
      setData({messages,summary:''});
      return;
    }
    setData(prev=>({messages:[...prev.messages,...turn],summary:summary||prev.summary}));
    void appendArchive(key,{messages:turn,summary}).catch(()=>setError(true));
  }
  return {data,loading,error,clear,record,ids,key,base,threads,switchThread};
}
