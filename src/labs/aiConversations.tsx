import {useState} from 'react';
import type {Board} from '../model/board';
import type {Editor} from '../editor/editor';
import type {BoardResult} from '../ai/session';
import {useEscape} from '../ui/useEscape';
import {PanelIcon} from '../ui/PanelIcon';
import {slideGroups} from './presentation';

// Deliberate pins last for this board session. Never store them on the shared board.
// Separate the target from the archive key and from the live canvas selection.
type Scope={fixed?:Set<string>;reference?:string};
const scopes=new WeakMap<Board,Map<string,Scope>>();
export function useConversationScope(board:Board,key:string,enabled:boolean){
  const [,refresh]=useState(0);
  const scope=enabled?scopes.get(board)?.get(key):undefined;
  function update(next:Scope={}){
    let map=scopes.get(board);
    if(!map) scopes.set(board,map=new Map());
    if(next.fixed||next.reference) map.set(key,next);
    else map.delete(key);
    refresh(n=>n+1);
  }
  return {...scope,update};
}

// Keep the actual board IDs local. A slide can be revisited even after reordering.
export function boardResult(board:Board,selection:string[],affected:string[],slide?:BoardResult['slide']):BoardResult|undefined{
  const ids=(selection.length?selection:affected).filter(id=>board.get(id)||board.getLink(id));
  if(!ids.length) return;
  if(!slide){
    for(const deck of board.list()){
      if(!deck.slides?.length) continue;
      for(const [key,group] of slideGroups(board,deck)){
        if(ids.some(id=>group.has(id))){
          slide={id:deck.id,key};
          break;
        }
      }
      if(slide) break;
    }
  }
  return {ids,slide};
}

export function visibleResult(editor:Editor,ids:string[]){
  const hidden=editor.hiddenLayerIds();
  const visible=new Set(editor.shown().filter(item=>!hidden.has(item.id)).map(item=>item.id));
  for(const link of editor.shownLinks()) visible.add(link.id);
  return new Set(ids.filter(id=>visible.has(id)));
}

export function ThreadTools({en,title,busy,create,rename,remove,searching,search}:{
  en:boolean;title:string;busy:boolean;create:()=>void;rename:(value:string)=>void;
  remove:()=>Promise<void>;searching:boolean;search:()=>void;
}){
  const [mode,setMode]=useState<'rename'|'delete'>();
  const [value,setValue]=useState('');
  const [deleting,setDeleting]=useState(false);
  useEscape(!!mode&&!deleting,()=>setMode(undefined));
  const edit=en?'Rename conversation':'Переименовать диалог';
  const trash=en?'Delete conversation':'Удалить диалог';
  const find=en?'Search this conversation':'Поиск по переписке';
  return <div className="ai-threads ai-thread-tools" data-modal-no-drag>
    {mode?<form onSubmit={async e=>{
      e.preventDefault();
      if(busy||deleting) return;
      if(mode==='delete'){
        setDeleting(true);
        try {await remove();} finally {setDeleting(false);}
      }else if(value.trim()) rename(value);
      setMode(undefined);
    }}>
      {mode==='rename'?<input autoFocus maxLength={44} value={value} aria-label={edit} autoComplete="off"
        onFocus={e=>e.target.select()} onChange={e=>setValue(e.target.value)}/>:
        <span>{en?'Delete this conversation and its history on this device?':'Удалить этот диалог и его историю на устройстве?'}</span>}
      <button type="button" disabled={deleting} onClick={()=>setMode(undefined)}>{en?'Cancel':'Отмена'}</button>
      <button type="submit" className={mode==='delete'?'ai-delete-thread':''} disabled={busy||deleting||mode==='rename'&&!value.trim()}>
        {mode==='delete'?(en?'Delete':'Удалить'):(en?'Save':'Сохранить')}</button>
    </form>:<>
      <button type="button" disabled={busy} onClick={create}>
        <span aria-hidden="true">＋</span>{en?'New conversation':'Новый диалог'}
      </button>
      <button type="button" className="ib" aria-pressed={searching} aria-label={find} title={find} onClick={search}><PanelIcon name="search"/></button>
      <button type="button" className="ib" disabled={busy} aria-label={edit} title={edit}
        onClick={()=>{setValue(title);setMode('rename');}}><PanelIcon name="pen-nib"/></button>
      <button type="button" className="ib" disabled={busy} aria-label={trash} title={trash}
        onClick={()=>setMode('delete')}><PanelIcon name="trashcan"/></button>
    </>}
  </div>;
}
