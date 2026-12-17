import {family} from './family';
import {selectionSnapshot} from './snapshot';
import { PanelIcon } from '../ui/PanelIcon';
import {LABS,labOn} from '../labs/labs';
import {FILLS,STICKY_DEFAULT,STICKY_SWATCHES,STROKE_COLORS,TEXT_COLORS} from '../model/types';
import {dayKey} from '../canvas/timeline';
import {boundsOf} from '../canvas/geometry';
import {flyTo,freeArea,fittedTo} from '../editor/camera';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '../editor/editor';
import { newItemLayer, layersVersion } from '../labs/layers';
import { currentLocale, interfaceText } from '../i18n/english';
import { readJSON, writeJSON, writeText } from '../storage';
import {popupText} from '../ui/popupText';
import { Modal } from '../ui/Dialogs';
import { prepare } from './actions';
import { renderFormulas } from './math';
import {useId} from 'react';
import {chatKey,contextId,type Status} from './conversations';
import { ask, assistantTitle, Requests, type ProviderInfo, type Message } from './session';
import './assistant.css';

// Use the running version's own labels and hints. Send only matches for this request.
function toolHints(prompt:string) {
  const words=(s:string)=>s.toLowerCase().replaceAll('ё','е').match(/[а-яa-z0-9]+/g)??[];
  const stems=[...new Set(words(prompt).filter(w=>w.length>=4 || ['pdf','png'].includes(w))
    .map(w=>w.slice(0,5)).filter(w=>!['сдела','можно','чтобы','созда','добав','какие'].includes(w)))];
  return LABS.map(({id,label,hint})=>{
    const title=words(label+' '+id+' '+interfaceText(label)), body=words(hint+' '+interfaceText(hint));
    const score=stems.reduce((n,s)=>n+(title.some(w=>w.startsWith(s))?4:body.some(w=>w.startsWith(s))?1:0),0);
    return {label,hint,enabled:labOn(id),score};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,6)
    .map(({label,hint,enabled})=>({label:interfaceText(label),hint:interfaceText(hint),enabled}));
}

function context(ed:Editor,prompt:string,target?:Set<string>) {
  const start=ed.toWorld(0,0), end=ed.toWorld(innerWidth,innerHeight);
  return {today:dayKey(new Date()),palette:{fill:FILLS,stickyDefault:STICKY_DEFAULT,sticky:Object.fromEntries(STICKY_SWATCHES),stroke:STROKE_COLORS,text:TEXT_COLORS},viewport:{start,end},...selectionSnapshot(ed,start,end,prompt,target)};
}

function focusContext(editor:Editor,ids:Set<string>|undefined,dialog:HTMLElement,pins:string[]=[]){
  editor.setSelection(ids?[...ids]:[],true,false,pins);
  const canvas=editor.canvas;
  if(!ids||!canvas) return;
  const members=new Set(ids);
  for(const link of editor.selectedLinks()){
    members.add(link.from);
    members.add(link.to);
  }
  const bounds=boundsOf(editor.shown().filter(item=>members.has(item.id)));
  if(!bounds) return;
  const origin=canvas.getBoundingClientRect();
  const free=freeArea(canvas.clientWidth,canvas.clientHeight,origin);
  const box=dialog.getBoundingClientRect();
  const right=box.right-origin.left, bottom=box.bottom-origin.top;
  // Prefer the space beside the dialog where the full selection fits best.
  const spaces=[
    {...free,w:box.left-origin.left-free.x},
    {...free,x:right,w:free.x+free.w-right},
    {...free,h:box.top-origin.top-free.y},
    {...free,y:bottom,h:free.y+free.h-bottom},
  ].filter(area=>area.w>64&&area.h>64);
  const fit=(area:typeof free)=>Math.min(area.w/Math.max(1,bounds.w),area.h/Math.max(1,bounds.h));
  const area=spaces.sort((a,b)=>fit(b)-fit(a))[0]??free;
  flyTo(editor,fittedTo(bounds,area,editor.minZoom(),0.12,1));
}

// One confirmation at a time, even when several object conversations finish together.
let confirmationTail: Promise<void> = Promise.resolve();

// Measure actual wrapping before positioning. A short question keeps its usual width.
function fitRemovalDialog(dialog: HTMLDialogElement) {
  const body = dialog.querySelector('.ai-confirm-body')!;
  let high = Math.min(640, innerWidth - 16);
  let low = Math.min(320, high);
  const fits = (width: number, ratio = 1.5) => {
    dialog.style.width = width + 'px';
    return body.scrollHeight <= body.clientHeight && width >= dialog.offsetHeight * ratio;
  };
  if (fits(low, 1.4) || low === high || !fits(high)) return;
  // Prefer the narrowest width close to 3:2 that fits the text without scrolling.
  while (high - low > 8) {
    const mid = Math.round((low + high) / 2);
    if (fits(mid)) high = mid;
    else low = mid;
  }
  dialog.style.width = high + 'px';
}

function removalDetails(editor:Editor, pending:ReturnType<typeof prepare>) {
  const names:Record<string,string> = {sticky:'Стикер',rect:'Прямоугольник',ellipse:'Эллипс',polygon:'Фигура',mind:'Узел майнд-карты',
    text:'Текст',frame:'Фрейм',icon:'Иконка',emoji:'Эмодзи',table:'Таблица',task:'Задача',image:'Картинка',ink:'Рисунок',page:'Документ',formula:'Формула'};
  const label=(id:string)=>{
    const i=editor.board.get(id);
    if(!i) return interfaceText('Объект');
    const kind=i.comp?'Компонент':i.inst?'Экземпляр':i.calendar?'Календарь':i.kb?'Канбан':i.tl?'Таймлайн':i.doodle?'Дудл':names[i.type]??'Объект';
    const name=i.text?.trim().replace(/\s+/g,' ');
    return interfaceText(kind)+(name?' «'+name.slice(0,60)+(name.length>60?'…':'')+'»':'');
  };
  const details=pending.removedItems.slice(0,5).map(label);
  for(const id of pending.removedLinks.slice(0,5-details.length)){
    const link=editor.board.getLink(id);
    if(link) details.push(interfaceText('Линия')+' · '+label(link.from)+' → '+label(link.to));
  }
  return details.join(', ')+(pending.removed>details.length?'…':'');
}

export default function Assistant({editor,boardId,profile,onClose,provider,target:pinned,minimized,status,onMinimize,onStatus,options,onSwitch,entry}:{
  entry:'star'|'menu'|'switch';
  options:{id:string;label:string;status:Status}[]; onSwitch:(id:string)=>void;
  minimized:boolean; status:Status; onMinimize:()=>void; onStatus:(status:Status)=>void;
  target?:Set<string>;
  provider:ProviderInfo;
  editor:Editor; boardId:string; profile:string; onClose:()=>void;
}) {
  const key=chatKey(profile,boardId,provider.id,pinned);
  const gradient='ai-gradient-'+useId().replace(/:/g,'');
  const [messages,setMessages]=useState<Message[]>(()=>readJSON<Message[]>(key)??[]);
  const [draft,setDraft]=useState('');
  const [showHistory,setShowHistory]=useState(false);
  const [historyCleared,setHistoryCleared]=useState(false);
  const [busy,setBusy]=useState(false);
  const [animationRun,setAnimationRun]=useState(0);
  const [repeat,setRepeat]=useState(0);
  useLayoutEffect(()=>{
    if (!busy || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer=window.setInterval(()=>setRepeat(n=>n+1),9000);
    return ()=>window.clearInterval(timer);
  },[busy,animationRun]);
  const [notice,setNotice]=useState('');
  const [requests]=useState(()=>new Requests());
  const workspace=useRef<HTMLDivElement>(null);
  const fieldDrag=useRef<{id:number; y:number; height:number} | null>(null);
  function setFieldHeight(height:number) {
    const area=workspace.current;
    if (!area) return;
    const next=Math.max(56,Math.min(height,area.clientHeight-96));
    area.style.setProperty('--ai-field-height',next+'px');
  }
  const log=useRef<HTMLDivElement>(null);
  function close() {
    const layer = workspace.current?.closest<HTMLElement>('.modal-dim');
    if (layer?.inert) return;
    requests.stop();
    if (!layer || matchMedia('(prefers-reduced-motion: reduce)').matches) return onClose();
    layer.inert = true;
    const fade = layer.animate([{opacity:getComputedStyle(layer).opacity}, {opacity:0}],
      {duration:220, easing:'ease-out', fill:'forwards'});
    fade.onfinish = () => {
      if (!layer.isConnected) return;
      // Skip the shared exit copy only once the live dialog is fully transparent.
      layer.dataset.morphOut = '';
      onClose();
    };
  }
  const previousSize = useRef<Keyframe | null>(null);
  const resize = useRef<Animation | null>(null);
  function toggleHistory() {
    const box = workspace.current?.closest<HTMLElement>('.plan-assistant');
    if (box) {
      box.dispatchEvent(new Event('planx:modal-keep-center'));
      previousSize.current = {width:box.offsetWidth+'px', height:box.offsetHeight+'px'};
      resize.current?.cancel();
      if (!showHistory) box.style.setProperty('--ai-history-height', Math.round(box.offsetHeight * 1.54) + 'px');
    }
    setShowHistory(v => !v);
  }
  useLayoutEffect(() => {
    const box = workspace.current?.closest<HTMLElement>('.plan-assistant');
    const from = previousSize.current;
    previousSize.current = null;
    if (!box || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Measure the natural destination so returning to the auto-sized prompt animates too.
    const to = {width:box.offsetWidth+'px', height:box.offsetHeight+'px'};
    resize.current = box.animate([from, to], {duration:260, easing:'ease-in-out'});
  }, [showHistory]);
  const input=useRef<HTMLTextAreaElement>(null);
  const hidden=useRef(minimized);
  const backgroundResult=useRef<{selection:string[],pins:string[]}|null>(null);
  const unreadAnswer=useRef(false);
  useLayoutEffect(()=>{
    // Acknowledged from the rail. Don't reopen history or move the camera later.
    if(minimized && status==='idle'){
      unreadAnswer.current=false;
      backgroundResult.current=null;
    }
  },[minimized,status]);
  useLayoutEffect(()=>{
    hidden.current=minimized;
    if(minimized) return;
    const box=workspace.current?.closest<HTMLElement>('.plan-assistant');
    const expand=unreadAnswer.current || (!!pinned && messages.length>0);
    unreadAnswer.current=false;
    if(expand&&!showHistory&&box){
      box.style.setProperty('--ai-history-height',Math.round(box.offsetHeight*1.54)+'px');
    }
    setShowHistory(expand);
    input.current?.focus();
    if(log.current) log.current.scrollTop=log.current.scrollHeight;
    const result=backgroundResult.current;
    if(result&&box){
      backgroundResult.current=null;
      const ids=new Set(result.selection.filter(id=>editor.board.get(id)||editor.board.getLink(id)));
      const frame=requestAnimationFrame(()=>focusContext(editor,ids,box,result.pins));
      return ()=>cancelAnimationFrame(frame);
    }
    if(entry==='switch'&&box){
      const frame=requestAnimationFrame(()=>focusContext(editor,pinned,box));
      return ()=>cancelAnimationFrame(frame);
    }
  },[minimized,entry]);
  // Read the current view after the reply arrives: it may have changed during the request.
  useLayoutEffect(()=>{
    if(minimized || !unreadAnswer.current) return;
    unreadAnswer.current=false;
    if(!showHistory) toggleHistory();
  },[messages,minimized,showHistory]);
  const [removal,setRemoval]=useState<{text:string,unpackOnly:boolean,finish:(ok:boolean)=>void,prompt:string,details:string}|null>(null);
  const confirmation=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=confirmation.current;
    if(!dialog||!removal) return;
    dialog.showModal();
    const position=()=>{
      fitRemovalDialog(dialog);
      const box=minimized ? null : workspace.current?.closest('.plan-assistant')?.getBoundingClientRect();
      if(!box){
        dialog.style.left=dialog.style.top='';
        return;
      }
      dialog.style.left=Math.max(8,Math.min(innerWidth-dialog.offsetWidth-8,box.left+(box.width-dialog.offsetWidth)/2))+'px';
      dialog.style.top=Math.max(8,Math.min(innerHeight-dialog.offsetHeight-8,box.top+(box.height-dialog.offsetHeight)/2))+'px';
    };
    position();
    window.addEventListener('resize',position);
    return ()=>{window.removeEventListener('resize',position);dialog.close();};
  },[removal,minimized]);
  function confirmRemoval(pending:ReturnType<typeof prepare>,prompt:string,signal:AbortSignal){
    const {removed:count,removedMasters:masters,unpackOnly}=pending;
    return new Promise<boolean>(resolve=>{
      const cancel=()=>finish(false);
      const finish=(ok:boolean)=>{
        signal.removeEventListener('abort',cancel);
        setRemoval(null);
        resolve(ok);
      };
      signal.addEventListener('abort',cancel,{once:true});
      const text=unpackOnly?interfaceText('Разобрать выделение? Объекты внутри останутся на доске.'):
        interfaceText('Удалить объекты и связанные линии? Всего —')+' '+count+'.'+
        (masters?' '+interfaceText('Среди них оригиналы последних экземпляров —')+' '+masters+'.':'');
      setRemoval({text,finish,unpackOnly,prompt,details:removalDetails(editor,pending)});
    });
  }
  useLayoutEffect(()=>()=>requests.stop(),[requests]);
  useLayoutEffect(()=>{ if(log.current) log.current.scrollTop=log.current.scrollHeight; },[messages,showHistory]);
  function stop() {
    requests.stop();
    setBusy(false);
    onStatus('idle');
    setNotice('Запрос остановлен.');
  }
  function clear() {
    stop();
    writeText(key,null);
    setMessages([]);
    setNotice('');
    setHistoryCleared(true);
  }
  function record(prompt:string,text:string,failed=false) {
    const flag=failed?{failed:true}:{};
    const next:Message[]=[...messages,{role:'user',text:prompt,...flag},{role:'assistant',text,...flag}];
    writeJSON(key,next.slice(-60));
    setMessages(next.slice(-60));
  }
  async function send() {
    const prompt=draft.trim();
    if(!prompt || busy) return;
    const signal=requests.start(), board=editor.board, version=board.getVersion(), layers=layersVersion();
    const url=location.href;
    let unchanged=()=>false;
    const current=()=>{
      signal.throwIfAborted();
      if(location.href!==url || board!==editor.board || (version!==board.getVersion() && !unchanged()) || layers!==layersVersion())
        throw new Error('Доска изменилась. Повтори запрос.');
    };
    setRepeat(0);
    setAnimationRun(run=>run+1);
    setHistoryCleared(false);
    setBusy(true);
    onStatus('busy');
    setNotice('');
    try {
      const snapshot=context(editor,prompt,pinned);
      // Compare the actual targets, including nested contents and incident links.
      // Prepare against the latest board so unrelated edits survive the request.
      const ids=[...snapshot.items,...snapshot.links].map(i=>i.id);
      const fingerprint=()=>{
        const items=family(board,ids);
        const scope=new Set([...ids,...items.map(i=>i.id)]);
        return JSON.stringify([items,board.linkList().filter(l=>scope.has(l.id)||scope.has(l.from)||scope.has(l.to))]);
      };
      const original=fingerprint();
      unchanged=()=>original===fingerprint();
      const origin=editor.toWorld(innerWidth/2,innerHeight/2);
      const history=messages.filter(m=>!m.failed).slice(-8).map(m=>({...m,text:m.text.slice(0,1000)}));
      const payload={lang:currentLocale(),history,board:{...snapshot,conversation:pinned?'object':'board'},interfaceHints:toolHints(prompt),prompt};
      const bytes=()=>new TextEncoder().encode(JSON.stringify(payload)).length;
      while(history.length&&bytes()>63000) history.shift();
      if(bytes()>63000) throw new Error('Слишком много данных. Выдели меньше объектов или сократи запрос.');
      const reply=await ask(payload,signal,provider.id,boardId);
      // Independent creation and text-only replies cannot overwrite edited objects.
      if(reply.actions.every(a=>['add_items','add_blocks','add_doodles'].includes((a as {op?:string})?.op??''))) unchanged=()=>true;
      current();
      const formulas=await renderFormulas(reply.actions,signal);
      current();
      const adding=reply.actions.some(a=>['add_items','add_blocks','add_doodles'].includes((a as {op:string})?.op));
      const layer=adding ? newItemLayer(board,false) : undefined;
      const prepareReply=()=>prepare(board,ids,reply.actions,layer,origin,
        [...snapshot.items,...snapshot.links].filter(i=>i.selected).map(i=>i.id),formulas);
      let pending=prepareReply();
      if(pending.removed){
        const previous=confirmationTail;
        let release!:()=>void;
        confirmationTail=new Promise<void>(resolve=>{release=resolve;});
        try {
          await previous;
          current();
          // A previous, independent request may have changed the board while queued.
          if(board.getVersion()!==version) pending=prepareReply();
          if(pending.removed && !(await confirmRemoval(pending,prompt,signal))) {
            if(signal.aborted) return;
            setNotice(pending.unpackOnly?'Действие отменено. Доска не изменилась.':'Удаление отменено. Доска не изменилась.');
            return;
          }
        } finally { release(); }
      }
      current();
      pending.commit(pending.removed>0);
      // A confirmed deletion may have removed this conversation itself.
      if(pinned && [...pinned].some(id=>!board.get(id)&&!board.getLink(id))){
        if(!hidden.current&&pending.selection.length) editor.setSelection(pending.selection,false);
        return;
      }
      if(adding) newItemLayer(board);
      const {selection,pins}=pending;
      if(selection.length||pins.length){
        const box=workspace.current?.closest<HTMLElement>('.plan-assistant');
        if(hidden.current||!box){
          // Never interrupt a gesture on the canvas while the assistant is minimized.
          backgroundResult.current={selection,pins};
        }else focusContext(editor,new Set(selection),box,pins);
      }
      unreadAnswer.current=reply.actions.length===0 && !!reply.message.trim();
      record(prompt,reply.message);
      setDraft('');
      setNotice('');
    } catch(e) {
      if(!signal.aborted) {
        record(prompt,e instanceof Error ? e.message : 'Не удалось выполнить запрос.',true);
      }
    } finally {
      if(!signal.aborted) {
        setBusy(false);
        onStatus(hidden.current?'ready':'idle');
        if(!hidden.current) input.current?.focus();
      }
    }
  }
  return <><Modal title={assistantTitle(provider)} className={showHistory ? "plan-assistant with-history" : "plan-assistant"} movable
    positionKey={pinned ? undefined : 'planx-ai-position:'+JSON.stringify([profile,boardId])}
    minimized={minimized} onMinimize={onMinimize} onClose={close}>
    <svg key={animationRun+":"+repeat} style={animationRun ? {animationDelay:'0s'} : undefined} className="ai-opening-stroke" aria-hidden="true" width="100%" height="100%">
      <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#4191ff"/><stop offset=".94" stopColor="#c000f5"/>
      </linearGradient></defs>
      {/* Nested strokes taper both ends by distance along the rounded perimeter. */}
      <g fill="none" stroke={'url(#'+gradient+')'} opacity={repeat ? 0.5 : 1}>
        {(['glow','line'] as const).map(part=><g key={part} className={'ai-opening-'+part}>
        {Array.from({length:32},(_,i)=>{
          const inset=14*i/32;
          return <rect key={i} x="1" y="1" rx="15" pathLength="100"
            strokeOpacity={1-Math.pow(part==='line' ? .5 : .02,1/32)}
            strokeDasharray={`${70-2*inset} ${30+2*inset}`}
            style={{strokeDashoffset:`calc(var(--ai-lap) - ${inset}px)`}}/>;
        })}
        </g>)}
      </g>
    </svg>
    <div className="ai-greeting" role="status">
      {showHistory ? <div className="ai-context-label" data-modal-no-drag>
        {options.find(c=>c.id===contextId(pinned??[]))?.label}
        {options.length>1 && <select className="ai-conversation" aria-label="Контекст AI"
          value={contextId(pinned??[])} onChange={e=>onSwitch(e.target.value)}>
          {options.map((c,i)=><option key={c.id} value={c.id}>
            {i===0?'Общий чат':('№'+i+' · '+c.label)}{c.status==='busy'?' · В работе':c.status==='ready'?' · Ответ готов':''}
          </option>)}
        </select>}
      </div> : <span data-modal-no-drag aria-hidden={busy}>С чего начнем?</span>}
      <span data-modal-no-drag className="ai-thinking" aria-hidden={!busy}>Обдумываю<span className="ai-dots"><span>.</span><span>.</span><span>.</span></span></span>
    </div>
    <div ref={workspace} className="ai-workspace">
    {showHistory && <div ref={log} className="ai-log" role="log" aria-label={pinned?'Диалог по объекту':'Диалог по доске'}>
      {!messages.length && (historyCleared
        ? <p className="ai-cleared" role="status">История удалена из этого браузера. Правила хранения данных сервиса действуют отдельно.</p>
        : <p>Здесь появятся ваши запросы и ответы.</p>)}
      {messages.map((m,i)=>m.role==='user' ?
        <button key={i} type="button" className="ai-user" disabled={busy} title="Подставить запрос"
          onClick={()=>{if(busy) return; setDraft(m.text);setNotice('');input.current?.focus();}}>
          <strong>Вы</strong><span translate="no">{m.text}</span>
        </button> :
        <p key={i} className="ai-assistant"><strong>Plan AI</strong>{m.failed ? <span className="ai-error">{m.text}</span> : <span translate="no">{m.text}</span>}</p>)}

    </div>}
    {showHistory && <button type="button" className="ai-field-grip" aria-label="Изменить высоту поля запроса"
      onPointerDown={e=>{
        if (e.button!==0 || !input.current || fieldDrag.current) return;
        e.preventDefault();
        fieldDrag.current={id:e.pointerId,y:e.clientY,height:input.current.offsetHeight};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const drag=fieldDrag.current;
        if (drag?.id===e.pointerId) setFieldHeight(drag.height+drag.y-e.clientY);
      }}
      onLostPointerCapture={()=>{fieldDrag.current=null;}}
      onKeyDown={e=>{
        if (!input.current || (e.key!=='ArrowUp' && e.key!=='ArrowDown')) return;
        e.preventDefault();
        e.stopPropagation();
        setFieldHeight(input.current.offsetHeight+(e.key==='ArrowUp'?12:-12));
      }} />}
    <textarea ref={input} autoFocus rows={3} maxLength={4000} aria-label="Запрос к AI" placeholder={showHistory ? 'Составь бизнес-план запуска кофейни' : undefined}
      value={draft} readOnly={busy} onChange={e=>setDraft(e.target.value)}
      onKeyDown={e=>{
        e.stopPropagation();
        if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {e.preventDefault();void send();}
      }}/>
    </div>
    <div className="ai-info">{!showHistory && (currentLocale() === 'en' ? <small>
      {interfaceText(provider.label)} receives your request, recent messages and data from {(pinned ?? editor.selection).size ? 'the selected objects and their contents' : 'the visible board'} (up to 40 objects){pinned ? ', plus up to 8 nearby objects if mentioned' : ''}, along with the palette and relevant tools. Your provider may charge for usage. Chat history is stored in this browser.
    </small> : <small>В {provider.label} уйдут запрос, последние сообщения и данные {(pinned??editor.selection).size?'выделенных объектов и их содержимого':'видимой части доски'} (до 40 объектов){pinned?', при упоминании соседей — сведения ещё о 8 видимых объектах':''}, палитра и сведения о подходящих инструментах. Возможна плата по тарифу сервиса. История хранится в этом браузере.</small>)}
      {!showHistory && !busy && !notice && messages.at(-1)?.failed &&
        <div role="alert" className="ai-notice ai-error" data-modal-no-drag>{messages.at(-1)?.text}</div>}
      {notice && <div role="status" className="ai-notice" data-modal-no-drag>{notice}</div>}
    </div>
    <div className={busy?'ai-buttons is-working':'ai-buttons'}>
      {busy && <button className="btn ai-background" onClick={onMinimize}>В фоне</button>}
      {showHistory && !busy && <button className="btn" disabled={busy || !messages.length} onClick={clear}>Очистить чат</button>}
      {busy ? <button className="btn primary btn-ai" onClick={stop}>Остановить</button> :
        <button className="btn primary btn-ai" disabled={!draft.trim()} onClick={()=>void send()}>Выполнить</button>}
      <button className="ai-history" aria-label="История запросов" aria-pressed={showHistory}
        title={showHistory ? 'Вернуться к запросу' : 'История запросов'}
        onClick={toggleHistory}><PanelIcon name="clock"/></button>
    </div>
    {showHistory && ['n','s','w','e','nw','ne','sw','se'].map(edge =>
      <span key={edge} className="ai-resize" data-modal-resize={edge} aria-hidden="true"
        onPointerDownCapture={()=>resize.current?.cancel()} />)}
  </Modal>
  {removal && <dialog ref={confirmation} className="pop message-pop ai-confirm" data-standalone={minimized || undefined} role="alertdialog"
    aria-label={removal.unpackOnly?'Подтверждение разбора':'Подтверждение удаления'} aria-describedby={gradient+'-deletion'}
    onCancel={e=>{e.preventDefault();removal.finish(false);}}
    onKeyDown={e=>e.stopPropagation()}
    onClick={e=>{
      if(e.target!==e.currentTarget) return;
      const r=e.currentTarget.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) removal.finish(false);
    }}>
    <div className="ai-confirm-body" id={gradient+'-deletion'}>
      {minimized && <div className="ai-confirm-request">
        <strong>Ваш фоновый запрос к AI</strong>
        <div translate="no">«{removal.prompt}»</div>
      </div>}
      <p translate="no">{popupText(removal.text)}</p>
      {minimized && <div className="ai-confirm-items" translate="no">{removal.details}</div>}
    </div>
    <div className="row">
      <button className="btn" onClick={()=>removal.finish(false)}>Отмена</button>
      <button className="btn primary danger" onClick={()=>removal.finish(true)}>{removal.unpackOnly?'Разобрать':'Удалить'}</button>
    </div>
  </dialog>}
  </>;
}
