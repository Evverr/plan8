import { popupText } from '../ui/popupText';
import {LABS,labOn} from '../labs/labs';
import {FILLS,STICKY_DEFAULT,STICKY_SWATCHES,STROKE_COLORS,TEXT_COLORS} from '../model/types';
import {dayKey} from '../canvas/timeline';
import {cameraFor,flyTo} from '../editor/camera';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '../editor/editor';
import { newItemLayer, layersVersion } from '../labs/layers';
import { readJSON, writeJSON, writeText } from '../storage';
import { Modal } from '../ui/Dialogs';
import { prepare } from './actions';
import { ask, historyKey, Requests, type ProviderInfo, type Message } from './session';
import './assistant.css';

// Use the running version's own labels and hints. Send only matches for this request.
function toolHints(prompt:string) {
  const words=(s:string)=>s.toLowerCase().replaceAll('ё','е').match(/[а-яa-z0-9]+/g)??[];
  const stems=[...new Set(words(prompt).filter(w=>w.length>=4 || ['pdf','png'].includes(w))
    .map(w=>w.slice(0,5)).filter(w=>!['сдела','можно','чтобы','созда','добав','какие'].includes(w)))];
  return LABS.map(({id,label,hint})=>{
    const title=words(label+' '+id), body=words(hint);
    const score=stems.reduce((n,s)=>n+(title.some(w=>w.startsWith(s))?4:body.some(w=>w.startsWith(s))?1:0),0);
    return {label,hint,enabled:labOn(id),score};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,6)
    .map(({label,hint,enabled})=>({label,hint,enabled}));
}

function context(ed:Editor) {
  const start=ed.toWorld(0,0), end=ed.toWorld(innerWidth,innerHeight);
  const selected=ed.selection.size>0;
  const visible=ed.shown().filter(i=>selected ? ed.selection.has(i.id) :
    i.x+i.w>=start.x && i.y+i.h>=start.y && i.x<=end.x && i.y<=end.y);
  if(selected && (!visible.length || visible.length>40))
    throw new Error('Выдели от одного до 40 объектов.');
  const items=visible.slice(0,40).map(({id,type,x,y,w,h,text,color,lock,parent,kb,tl,tie,cells,cols,st})=>
    ({id,type,x,y,w,h,text:typeof text==='string'?text.slice(0,500):undefined,color,locked:!!lock,parent,st,tie,
      stages:kb?.map(s=>s.n),start:tl,columns:cols?.length,
      cells:cells?.slice(0,60).map(c=>c.slice(0,100))}));
  const ids=new Set(items.map(i=>i.id));
  const links=ed.board.linkList().filter(l=>ids.has(l.from)&&ids.has(l.to)).slice(0,60)
    .map(({from,to})=>({from,to}));
  return {today:dayKey(new Date()),palette:{fill:FILLS,stickyDefault:STICKY_DEFAULT,sticky:Object.fromEntries(STICKY_SWATCHES),stroke:STROKE_COLORS,text:TEXT_COLORS},viewport:{start,end},selected,items,links};
}

export default function Assistant({editor,boardId,profile,onClose,provider}:{
  provider:ProviderInfo;
  editor:Editor; boardId:string; profile:string; onClose:()=>void;
}) {
  const key=historyKey(profile,boardId)+(provider.id==='codex'?'':':'+provider.id);
  const [messages,setMessages]=useState<Message[]>(()=>readJSON<Message[]>(key)??[]);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [requests]=useState(()=>new Requests());
  const log=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(()=>()=>requests.stop(),[requests]);
  useLayoutEffect(()=>{ if(log.current) log.current.scrollTop=log.current.scrollHeight; },[messages,busy,notice]);
  function stop() {
    requests.stop();
    setBusy(false);
    setNotice('Запрос остановлен.');
  }
  function clear() {
    stop();
    writeText(key,null);
    setMessages([]);
    setNotice('История удалена из этого браузера. Правила хранения данных сервиса действуют отдельно.');
  }
  async function send() {
    const prompt=draft.trim();
    if(!prompt || busy) return;
    const signal=requests.start(), board=editor.board, version=board.getVersion(), layers=layersVersion();
    const url=location.href;
    const current=()=>{
      signal.throwIfAborted();
      if(location.href!==url || board!==editor.board || version!==board.getVersion() || layers!==layersVersion())
        throw new Error('Доска изменилась. Повтори запрос.');
    };
    setBusy(true);
    setNotice('');
    try {
      const snapshot=context(editor);
      const history=messages.slice(-8).map(m=>({...m,text:m.text.slice(0,1000)}));
      const reply=await ask({history,board:snapshot,interfaceHints:toolHints(prompt),prompt},signal,provider.id);
      current();
      const adding=reply.actions.some(a=>['add_items','add_blocks'].includes((a as {op:string})?.op));
      const layer=adding ? newItemLayer(board,false) : undefined;
      const pending=prepare(board,snapshot.items.map(i=>i.id),reply.actions,layer,editor.toWorld(innerWidth/2,innerHeight/2));
      if(pending.removed && !window.confirm('Будут удалены объекты и связанные линии. Всего — '+pending.removed+'. Удалить?')) {
        setNotice('Удаление отменено. Доска не изменилась.');
        return;
      }
      current();
      pending.commit(pending.removed>0);
      if(adding) newItemLayer(board);
      if(pending.focus) flyTo(editor,cameraFor(editor,pending.focus,0.82,1));
      const next:Message[]=[...messages,{role:'user',text:prompt},{role:'assistant',text:reply.message}];
      writeJSON(key,next.slice(-60));
      setMessages(next.slice(-60));
      setDraft('');
      setNotice(pending.changed?'Готово. На доске можно отменить действие одним ⌘Z.':'Доска не изменилась.');
    } catch(e) {
      if(!signal.aborted) setNotice(e instanceof Error ? e.message : 'Не удалось выполнить запрос.');
    } finally {
      if(!signal.aborted) { setBusy(false); input.current?.focus(); }
    }
  }
  return <Modal title="AI" className="plan-assistant" onClose={()=>{requests.stop();onClose();}}>
    <div ref={log} className="ai-log" role="log" aria-label="Диалог по доске">
      {!messages.length && <p>{popupText('Что сделать на доске? Например, «Составь бизнес-план кофейни» или «Разложи запуск продукта по этапам».')}</p>}
      {messages.map((m,i)=><p key={i} className={'ai-'+m.role}><strong>{m.role==='user'?'Вы':'Plan AI'}</strong>{m.text}</p>)}
      {busy && <p>{popupText('Обдумываю запрос…')}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
    <small>В {provider.label} уйдут запрос, последние сообщения и данные {editor.selection.size?'выделенных объектов':'видимой части доски'} (до 40 объектов), палитра и сведения о подходящих инструментах. Возможна плата по тарифу сервиса. История хранится в этом браузере.</small>
    <textarea ref={input} autoFocus rows={3} maxLength={4000} aria-label="Запрос к AI" placeholder="Напиши, что нужно сделать…"
      value={draft} readOnly={busy} onChange={e=>setDraft(e.target.value)}
      onKeyDown={e=>{
        e.stopPropagation();
        if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {e.preventDefault();void send();}
      }}/>
    <div className="ai-buttons">
      {messages.length>0 && <button className="btn" disabled={busy} onClick={clear}>Очистить чат</button>}
      {busy ? <button className="btn" onClick={stop}>Остановить</button> :
        <button className="btn primary" disabled={!draft.trim()} onClick={()=>void send()}>Отправить</button>}
    </div>
  </Modal>;
}
