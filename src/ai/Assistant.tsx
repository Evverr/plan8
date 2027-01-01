import {desktopEvent,useDesktopTool,useDesktopActions} from '../labs/desktopTools';
import {compactContexts,selectionCaption,selectionName,threadName} from './boardThreads';
import {useEscape} from '../ui/useEscape';
import {viewPolicy} from './sourceFacts';
import {boardResult,useConversationScope,visibleResult,ThreadTools} from '../labs/aiConversations';
import {asksForBoard,boardAccess,lastResult,rememberCreated,rememberResult,type Access} from './boardScope';
import {recoverTurn,resolveTurn,type Pending} from './chatRecovery';
import {catalogueRequest,generalContext} from './boardIntent';
import {renderDiagrams} from './diagrams';
import {showSlide} from '../labs/presentation';
import {namedStyleRequest,referenceAnswer,scopeCreation} from './requestedBlock';
import {personalApp} from '../labs/desktop';
import {family} from './family';
import {selectionSnapshot} from './snapshot';
import { PanelIcon } from '../ui/PanelIcon';
import {LABS,labOn,useLabs} from '../labs/labs';
import {FILLS,STICKY_DEFAULT,STICKY_SWATCHES,STROKE_COLORS,TEXT_COLORS} from '../model/types';
import {dayKey} from '../canvas/timeline';
import {boundsOf} from '../canvas/geometry';
import {flyTo,freeArea,fittedTo} from '../editor/camera';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '../editor/editor';
import { newItemLayer, layersVersion } from '../labs/layers';
import { currentLocale, interfaceText } from '../i18n/english';
import {useArchive} from './useArchive';
import {searchMessages,withHistory} from '../labs/objectMemory';
import { saveBoardFile } from '../collab/boardFile';
import {popupText} from '../ui/popupText';
import { Modal } from '../ui/Dialogs';
import { prepare } from './actions';
import { renderFormulas } from './math';
import {useId} from 'react';
import {contextId,type Status} from './conversations';
import { ask, assistantTitle, Requests, type ProviderInfo, type BoardResult } from './session';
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

function context(ed:Editor,prompt:string,target?:Set<string>,access?:Access,refs?:Map<string,string>,reference?:string) {
  const start=ed.toWorld(0,0), end=ed.toWorld(innerWidth,innerHeight);
  const snapshot=selectionSnapshot(ed,start,end,prompt,target,access,refs,reference);
  return Object.assign(snapshot,{today:dayKey(new Date()),palette:{fill:FILLS,stickyDefault:STICKY_DEFAULT,sticky:Object.fromEntries(STICKY_SWATCHES),stroke:STROKE_COLORS,text:TEXT_COLORS},viewport:{start,end}});
}

function focusContext(editor:Editor,ids:Set<string>|undefined,dialog:HTMLElement,pins:string[]=[],slide?:{id:string;key:string}){
  if(slide&&ids?.has(slide.id)) showSlide(editor,slide.id,slide.key);
  editor.setSelection(ids?[...ids]:[],true,false,pins);
  const canvas=editor.canvas;
  if(!ids||!canvas) return;
  const members=new Set(ids);
  for(const id of ids){
    const card=editor.board.get(id)?.feedbackCard;
    if(card) members.add(card);
  }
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

function ContextPicker({label,choices,busy,onPick,scope=false}:{label:string;scope?:boolean;choices:ReturnType<typeof compactContexts>;
  busy:boolean;onPick:(choice:ReturnType<typeof compactContexts>[number])=>void}){
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const list=useRef<HTMLDivElement>(null);
  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  useEscape(open,close);
  useLayoutEffect(()=>{
    if(!open) return;
    const menu=list.current!;
    const selected=menu.querySelector<HTMLButtonElement>('.on:enabled')??menu.querySelector<HTMLButtonElement>('button:enabled');
    selected?.focus({preventScroll:true});
    if(selected) menu.scrollTop=selected.offsetTop-menu.clientHeight/2;
    function outside(e:Event){
      if(!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
    };
  },[open]);
  return <div className={'ai-context-picker'+(scope?' ai-scope-picker':'')} ref={root} data-modal-no-drag>
    <button type="button" ref={trigger} className={scope?'ai-selection-caption':'ai-context-label'} aria-haspopup="menu" aria-expanded={open}
      onClick={()=>setOpen(!open)} onKeyDown={e=>{
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);}
      }}>{label}</button>
    {open&&<div className="tf-menu ai-context-menu" role="menu" aria-label={scope?label:interfaceText('Контекст AI')} ref={list}
      onKeyDown={e=>{
        if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
        e.preventDefault();e.stopPropagation();
        const rows=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
        const i=rows.indexOf(document.activeElement as HTMLButtonElement);
        rows[e.key==='Home'?0:e.key==='End'?rows.length-1:(i+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length]?.focus();
      }}>
      {choices.map(c=><button type="button" key={c.thread??c.id} role={scope?'menuitem':'menuitemradio'} aria-checked={scope?undefined:c.selected}
        tabIndex={-1} className={'tf-item'+(c.selected?' on':'')} disabled={busy&&c.thread!==undefined&&!c.selected}
        onClick={()=>{close();if(!c.selected) onPick(c);}}><span>{c.label}</span></button>)}
    </div>}
  </div>;
}

export default function Assistant({editor,boardId,profile,onClose,provider,target:pinned,minimized,status,onMinimize,onStatus,options,onSwitch,entry}:{
  entry:'star'|'menu'|'switch';
  options:{id:string;label:string;status:Status}[]; onSwitch:(id:string,entry?:'menu'|'switch')=>void;
  minimized:boolean; status:Status; onMinimize:()=>void; onStatus:(status:Status)=>void;
  target?:Set<string>;
  provider:ProviderInfo;
  editor:Editor; boardId:string; profile:string; onClose:()=>void;
}) {
  const local=personalApp(),en=currentLocale()==='en';
  const labs=useLabs(),enhanced=labs.aiConversations;
  const archive=useArchive(editor.board,boardId,profile,provider.id,pinned,local||enhanced,enhanced);
  const scope=useConversationScope(editor.board,archive.key,enhanced);
  const {threads}=archive;
  const [dismissed,dismiss]=useState('');
  const selectionId=(local||enhanced)&&!minimized?contextId(editor.selection):'';
  const automatic=useRef('');
  useLayoutEffect(()=>{
    dismiss(automatic.current===selectionId?selectionId:'');
    automatic.current='';
  },[selectionId]);
  const {messages}=archive.data;
  const labels=useMemo(()=>threads?.ids.map(id=>({id,title:threadName(archive.base,id,en)})),
    [threads,archive.base,en,messages]);
  const revisedTarget=useRef<{key:string;ids:Set<string>}|undefined>(undefined);
  const activeTarget=revisedTarget.current?.key===archive.key?revisedTarget.current.ids:scope.fixed??pinned;
  const lastSelection=useRef<{key:string;ids:Set<string>}|undefined>(undefined);
  const [previousSelection,setPreviousSelection]=useState<Set<string>>();
  useLayoutEffect(()=>{
    if(!enhanced||minimized||activeTarget||!editor.selection.size){
      lastSelection.current=undefined;
      setPreviousSelection(undefined);
      return;
    }
    const last=lastSelection.current;
    setPreviousSelection(last?.key===archive.key?last.ids:undefined);
    lastSelection.current={key:archive.key,ids:new Set(editor.selection)};
  },[archive.key,selectionId,activeTarget,enhanced,minimized]);
  const clarification=useRef<Pending|undefined>(undefined);
  const referenceQuestion=useRef<{key:string;prompt:string;question:string}|undefined>(undefined);
  const remember=(!!pinned||enhanced)&&labs.objectMemory;
  const archiveTools=personalApp() && !!pinned && messages.length>0;
  const [searchOpen,setSearchOpen]=useState(false);
  const searchable=archiveTools||enhanced&&!pinned&&searchOpen;
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(60);
  const matches=useMemo(()=>searchable ? searchMessages(messages,search) : messages,[searchable,messages,search]);
  const offset=Math.max(0,matches.length-limit);
  const tool=useDesktopTool();
  const extension=labs.desktopTools?tool:null;
  const gradient='ai-gradient-'+useId().replace(/:/g,'');
  const [draft,setDraft]=useState('');
  const [showHistory,setShowHistory]=useState(false);
  const controls=useDesktopActions(extension,extension&&showHistory?
    matches.slice(offset).flatMap(m=>m.localTurn?[m.localTurn]:[]):[]);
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
  const backgroundResult=useRef<{selection:string[],pins:string[],slide?:{id:string;key:string}}|null>(null);
  const unreadAnswer=useRef(false);
  useLayoutEffect(()=>{
    // Acknowledged from the rail. Don't reopen history or move the camera later.
    if(minimized && status==='idle'){
      unreadAnswer.current=false;
      backgroundResult.current=null;
    }
  },[minimized,status]);
  // Switching board threads loads a different archive in the same open window.
  const openingObject=!!pinned&&archive.loading;
  useLayoutEffect(()=>{
    hidden.current=minimized;
    if(minimized || openingObject) return;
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
      const frame=requestAnimationFrame(()=>focusContext(editor,ids,box,result.pins,result.slide));
      return ()=>cancelAnimationFrame(frame);
    }
    if(entry==='switch'&&box&&(pinned||!enhanced)){
      const frame=requestAnimationFrame(()=>focusContext(editor,pinned,box));
      return ()=>cancelAnimationFrame(frame);
    }
  },[minimized,entry,openingObject]);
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
  const pageHeight=useRef(0);
  useLayoutEffect(()=>{
    // Reparenting a branch into another tree must not mix an in-flight reply into its new chat.
    if(busy) stop();
    setSearch('');
    setSearchOpen(false);
    setLimit(60);
    setHistoryCleared(false);
  },[archive.key]);
  useLayoutEffect(()=>{ if(log.current) log.current.scrollTop=log.current.scrollHeight; },[messages,showHistory,search]);
  useLayoutEffect(()=>{
    const el=log.current;
    if(el && limit>60) el.scrollTop=el.scrollHeight-pageHeight.current;
  },[limit]);
  function stop() {
    requests.stop();
    setBusy(false);
    onStatus('idle');
    setNotice('Запрос остановлен.');
  }
  async function clear() {
    stop();
    setNotice('');
    if(await archive.clear()){
      clarification.current=undefined;
      referenceQuestion.current=undefined;
      revisedTarget.current=undefined;
      scope.update();
      rememberCreated(editor.board,archive.key,[]);
      setHistoryCleared(true);
      setSearch('');
      setLimit(60);
    }
  }
  const drafts=useRef(new Map<string,string>());
  function switchThread(id:string){
    if(busy||!threads||id===threads.active) return;
    drafts.current.set(threads.active,draft);
    archive.switchThread(id);
    setDraft(drafts.current.get(id)??'');
    setNotice('');setSearch('');setLimit(60);setHistoryCleared(false);
    clarification.current=undefined;
    referenceQuestion.current=undefined;
    input.current?.focus();
  }
  async function removeThread(){
    if(busy||!threads) return;
    const next=await archive.remove();
    if(next===undefined) return;
    drafts.current.delete(threads.active);
    rememberCreated(editor.board,archive.key,[]);
    scope.update();
    setDraft(drafts.current.get(next)??'');
    setSearchOpen(false);
    setSearch('');
    setNotice('');
    setLimit(60);
    clarification.current=undefined;
    referenceQuestion.current=undefined;
    revisedTarget.current=undefined;
  }
  function showResult(result:BoardResult){
    const box=workspace.current?.closest<HTMLElement>('.plan-assistant');
    if(!box||busy) return;
    const {slide}=result;
    if(slide&&!editor.hiddenLayerIds().has(slide.id)&&result.ids.some(id=>editor.board.get(id)||editor.board.getLink(id)))
      showSlide(editor,slide.id,slide.key);
    const ids=visibleResult(editor,result.ids);
    if(ids.size) focusContext(editor,ids,box);
    setNotice(!ids.size?(en?'The result is no longer available.':'Результат больше недоступен.'):
      ids.size!==result.ids.length?(en?'Showing the remaining objects.':'Показаны оставшиеся объекты.'):'');
  }
  function exportChat(){
    if(!archiveTools) return;
    if(!window.confirm(interfaceText('Сохранить доску с этим чатом? Любой получатель файла сможет прочитать всю переписку и сводку.'))) return;
    saveBoardFile(editor,undefined,{...archive.data,provider:provider.id,ids:archive.ids});
  }
  async function send() {
    const text=draft.trim();
    let prompt=text;
    const personal=local,english=en;
    if(!prompt || busy || archive.loading) return;
    setSearch('');
    setLimit(60);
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
    const turn=extension?crypto.randomUUID():undefined;
    let turnSelection=personal||turn?[...activeTarget??editor.selection]:undefined;
    let committed=false;
    let outcome='blocked',response:Awaited<ReturnType<typeof ask>>|undefined,result:unknown,error:string|undefined;
    function followUp(plan:ReturnType<typeof recoverTurn>){
      clarification.current=plan.pending;
      unreadAnswer.current=true;
      archive.record(text,plan.question!,false,undefined,turn);
      setDraft('');
      setNotice('');
    }
    try {
      const plan=personal?resolveTurn(editor,archive.key,text,activeTarget,clarification.current,english):undefined;
      if(plan?.question){
        followUp(plan);
        outcome='answered';
        return;
      }
      if(plan?.target&&plan.target!==activeTarget){
        if(pinned) revisedTarget.current={key:archive.key,ids:plan.target};
        else if(scope.fixed) scope.update({fixed:plan.target,reference:scope.reference});
      }
      if(plan?.target) turnSelection=[...plan.target];
      prompt=plan?.prompt??text;
      clarification.current=undefined;
      const last=messages.at(-1);
      const target=plan?plan.target:activeTarget;
      const referenceKey=JSON.stringify([archive.key,contextId(target??editor.selection),scope.reference]);
      const pendingReference=referenceQuestion.current;
      referenceQuestion.current=undefined;
      if(pendingReference?.key===referenceKey&&last?.role==='assistant'&&last.text===pendingReference.question&&prompt===text)
        prompt=referenceAnswer(pendingReference.prompt,text)??prompt;
      const continuation=last?.role==='assistant'&&last.text.trim().endsWith('?')&&prompt.length<100&&
        !/^(новая тема|начн[её]м заново|new topic)/i.test(prompt);
      const previous=continuation&&prompt===text?messages.at(-2)?.text:'';
      const access=personal?boardAccess(board,archive.key,prompt,previous):undefined;
      const samples=new Map<string,string>();
      const snapshot=context(editor,prompt,target,access,samples,scope.reference);
      const coverage=enhanced&&(snapshot.scope==='board'||asksForBoard(prompt,snapshot.selected))?
        snapshot.scope!=='board'?(snapshot.selected?(en?'Only the selection was included.':'Учтено только выделение.'):
          (en?'Only the current view was included.':'Учтена только видимая область.')):
        snapshot.partial?(en?'Only part of the board was included.':'Учтена только часть доски.'):
        (en?'All visible layers were included.':'Учтены все видимые слои.') : '';
      // Compare the actual targets, including nested contents and incident links.
      // Prepare against the latest board so unrelated edits survive the request.
      const ids=[...snapshot.items,...snapshot.links].map(i=>i.id);
      const fingerprint=()=>{
        const parents=snapshot.features?.cardBoards?.map(f=>f.id)??[];
        const items=family(board,[...ids,...parents,...samples.values(),...viewPolicy.get(snapshot)!.sources.values()]);
        const scope=new Set([...ids,...items.map(i=>i.id)]);
        return JSON.stringify([items,board.linkList().filter(l=>scope.has(l.id)||scope.has(l.from)||scope.has(l.to))]);
      };
      const original=fingerprint();
      unchanged=()=>original===fingerprint();
      const origin=editor.toWorld(innerWidth/2,innerHeight/2);
      const intent=!pinned&&(personal||enhanced)?generalContext(prompt,archive.data,archive.key,lastResult(board,archive.key),snapshot.selected,ids,remember):undefined;
      const literal=namedStyleRequest(prompt,english,snapshot.items,snapshot.nearby,!!scope.reference)??
        (personal?intent?.literal:undefined)??(personal&&pinned?catalogueRequest(prompt,last?.text):undefined);
      const payload=literal?undefined:withHistory({lang:currentLocale(),board:{...snapshot,reference:scope.reference?'near:1':undefined,conversation:pinned?'object':'board',
        freshTopic:intent?.fresh||undefined,lastResultIds:intent?.lastResultIds},interfaceHints:toolHints(prompt),prompt},intent?.archive??archive.data,remember);
      outcome='failed';
      const reply=literal??scopeCreation(prompt,await ask(payload,signal,provider.id,boardId,turn),english,snapshot.items,snapshot.nearby);
      response=reply;
      // Independent creation and text-only replies cannot overwrite edited objects.
      if(!scope.reference&&reply.actions.every(a=>['add_items','add_blocks','add_doodles'].includes((a as {op?:string})?.op??''))) unchanged=()=>true;
      current();
      const formulas=await renderFormulas(reply.actions,signal);
      current();
      const web=await renderDiagrams(reply.actions,prompt,signal);
      current();
      const adding=reply.actions.some(raw=>{
        const a=raw as {op:string;id?:unknown};
        return ['add_items','add_blocks','add_doodles','add_callout'].includes(a?.op)||(a?.op==='add_slides'&&a.id===undefined);
      });
      const layer=adding ? newItemLayer(board,false) : undefined;
      const prepareReply=()=>prepare(board,ids,reply.actions,layer,origin,
        [...snapshot.items,...snapshot.links].filter(i=>i.selected).map(i=>i.id),formulas,snapshot.features,web,samples,
        labOn('fixedFeedback')?editor.cam.z:1,snapshot);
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
            outcome='cancelled';
            setNotice(pending.unpackOnly?'Действие отменено. Доска не изменилась.':'Удаление отменено. Доска не изменилась.');
            return;
          }
        } finally { release(); }
      }
      current();
      const created=personal?pending.selection.filter(id=>!board.get(id)&&!board.getLink(id)):[];
      pending.commit(pending.removed>0);
      committed=true;
      const saved=enhanced?boardResult(board,pending.selection,pending.affected,pending.slideView):undefined;
      if(created.length) rememberCreated(board,archive.key,created);
      if(intent && (pending.changed||pending.selection.length||intent.fresh)){
        const targets=pending.selection.length?pending.selection:pending.affected.filter(id=>ids.includes(id));
        rememberResult(board,archive.key,pending.removed?[]:targets);
      }
      outcome=pending.changed?'applied':pending.selection.length?'selected':reply.actions.length?'unchanged':'answered';
      if(turn) result={changed:pending.changed,selection:pending.selection,removed:pending.removed,affected:pending.affected};
      // Removing a branch closes that editor, but the surviving tree still owns the turn.
      if(pinned && [...pinned].some(id=>!board.get(id)&&!board.getLink(id))){
        if(archive.ids.every(id=>board.get(id)||board.getLink(id)))
          archive.record(text,reply.message,false,payload?.memory?reply.summary:undefined,turn,saved);
        if(!hidden.current&&pending.selection.length) editor.setSelection(pending.selection,false);
        return;
      }
      if(adding) newItemLayer(board);
      const {selection,pins}=pending;
      if(selection.length||pins.length){
        const box=workspace.current?.closest<HTMLElement>('.plan-assistant');
        if(hidden.current||!box){
          // Never interrupt a gesture on the canvas while the assistant is minimized.
          backgroundResult.current={selection,pins,slide:pending.slideView};
        }else{
          automatic.current=contextId(selection);
          focusContext(editor,new Set(selection),box,pins,pending.slideView);
        }
      }
      unreadAnswer.current=reply.actions.length===0 && !!reply.message.trim();
      if(!reply.actions.length&&snapshot.nearby&&reply.message.includes('?')&&/образец|образц|шаблон|како|which|template|reference/i.test(reply.message))
        referenceQuestion.current={key:referenceKey,prompt,question:reply.message};
      archive.record(text,reply.message,false,payload?.memory?reply.summary:undefined,turn,saved);
      setDraft('');
      setNotice(coverage);
    } catch(e) {
      if(!signal.aborted) {
        error=e instanceof Error ? e.message : 'Не удалось выполнить запрос.';
        if(personal&&!committed&&!error.startsWith('Образец недоступен')) followUp(recoverTurn(archive.key,prompt,error,english,turnSelection));
        else archive.record(text,error,true,undefined,turn);
      }
    } finally {
      if(turn) void desktopEvent({type:'finish',id:turn,key:archive.key,board:boardId,targets:archive.ids,
        provider:provider.id,model:provider.model,prompt,selection:turnSelection,answer:response?.message,actions:response?.actions,
        outcome:signal.aborted&&!result?'aborted':outcome,result,error});
      if(!signal.aborted) {
        setBusy(false);
        onStatus(hidden.current?'ready':'idle');
        if(!hidden.current) input.current?.focus();
      }
    }
  }
  const scopeId=contextId(activeTarget??[]);
  const selected=editor.selection;
  const selectedId=selected.size===1?[...selected][0]:undefined;
  const canUseSample=!!selectedId&&!!editor.board.get(selectedId)&&!activeTarget?.has(selectedId)&&
    !!activeTarget&&[...activeTarget].some(id=>editor.board.get(id));
  const title=labels?.find(t=>t.id===threads?.active)?.title??(en?'Board chat':'Чат доски');
  const actual=activeTarget??selected;
  const targetLabel=selectionCaption(editor.board,actual,en,!!activeTarget)||(en?'Current view':'Видимая область');
  const scopeActions=[];
  if(!pinned&&actual.size){
    scopeActions.push({id:'pin',selected:false,label:scope.fixed?(en?'Unpin':'Снять закрепление'):
      (en?'Pin selection':'Закрепить выделение')});
    scopeActions.push({id:'chat',selected:false,label:en?'Separate chat':'Отдельный чат'});
  }
  if(!activeTarget&&selectedId&&editor.board.get(selectedId)&&previousSelection&&!previousSelection.has(selectedId)&&
    [...previousSelection].every(id=>editor.board.get(id)))
    scopeActions.push({id:'sample',selected:false,label:en?'Use as reference for previous selection':'Взять за образец для прошлого выделения'});
  if(scope.reference) scopeActions.push({id:'remove',selected:false,label:en?'Remove reference':'Убрать образец'});
  function resetChoice(){
    revisedTarget.current=undefined;
    clarification.current=undefined;
    referenceQuestion.current=undefined;
    dismiss(selectionId);
    setNotice('');
  }
  function pickScope(id:string){
    if(id==='chat') return onSwitch(contextId(actual),'menu');
    resetChoice();
    if(id==='sample') scope.update({fixed:previousSelection,reference:selectedId});
    if(id==='remove') scope.update({fixed:scope.fixed});
    if(id==='pin') scope.update(scope.fixed?{}:{fixed:new Set(selected)});
  }
  const offer=(enhanced?!!activeTarget&&!!selected.size&&(!selectedId||scope.reference!==selectedId):local)&&
    !busy&&!minimized&&selectionId!==scopeId&&selectionId!==dismissed&&!clarification.current;
  const caption=!enhanced&&!pinned&&!busy&&!minimized?selectionCaption(editor.board,editor.selection,en):'';
  const contextLabel=(enhanced||local)&&activeTarget&&activeTarget.size>1?selectionName(activeTarget.size,en):
    local&&activeTarget&&activeTarget!==pinned?editor.board.get([...activeTarget][0])?.text||selectionName(activeTarget.size,en):
    options.find(c=>c.id===contextId(pinned??[]))?.label;
  const compact=(enhanced||local&&!showHistory)&&!minimized?
    compactContexts(options,contextId(pinned??[]),labels,threads?.active,en,enhanced):null;
  return <><Modal nonModal={local||enhanced} title={assistantTitle(provider)} className={showHistory ? "plan-assistant with-history" : "plan-assistant"} movable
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
      {compact?<ContextPicker busy={busy} choices={compact}
        label={pinned?contextLabel||selectionName(pinned.size,en):enhanced?title:selectionName(0,en)+(labels&&labels.length>1?' · '+compact.find(c=>c.selected)?.label:'')}
        onPick={c=>c.thread!==undefined?switchThread(c.thread):onSwitch(c.id)}/>:
      showHistory ? <div className="ai-context-label" data-modal-no-drag>
        {contextLabel}
        {options.length>1 && <select className="ai-conversation" aria-label="Контекст AI"
          value={contextId(pinned??[])} onChange={e=>onSwitch(e.target.value)}>
          {options.map((c,i)=><option key={c.id} value={c.id}>
            {i===0?'Общий чат':('№'+i+' · '+c.label)}{c.status==='busy'?' · В работе':c.status==='ready'?' · Ответ готов':''}
          </option>)}
        </select>}
      </div> : <span data-modal-no-drag aria-hidden={busy}>С чего начнем?</span>}
      <span data-modal-no-drag className="ai-thinking" aria-hidden={!busy}>Обдумываю<span className="ai-dots"><span>.</span><span>.</span><span>.</span></span></span>
      {enhanced?!busy&&!minimized&&(scopeActions.length?
        <ContextPicker scope key={archive.key+selectionId} label={targetLabel} busy={busy} choices={scopeActions} onPick={c=>pickScope(c.id)}/>:
        <div className="ai-selection-caption">{targetLabel}</div>):
        caption&&<div className="ai-selection-caption">{caption}</div>}
    </div>
    {enhanced&&showHistory&&threads&&<ThreadTools key={archive.key} en={en} title={title} busy={busy||archive.loading}
      create={()=>switchThread(crypto.randomUUID())} rename={archive.rename} remove={removeThread}
      searching={searchOpen} search={()=>{setSearchOpen(!searchOpen);setSearch('');setLimit(60);}}/>}
    {!enhanced&&showHistory&&threads&&labels&&<div className="ai-threads" data-modal-no-drag>
      <select aria-label={en?'Board conversations':'Диалоги доски'} value={threads.active}
        onChange={e=>switchThread(e.target.value)} disabled={busy}>
        {labels.map(({id,title},i)=><option key={id} value={id}>{i+1} · {title}</option>)}
      </select>
      <button type="button" disabled={busy} onClick={()=>switchThread(crypto.randomUUID())}>
        <span aria-hidden="true">＋</span>{en?'New conversation':'Новый диалог'}
      </button>
    </div>}
    {scope.reference&&<div className="ai-selection-offer ai-reference" data-modal-no-drag>
      <span>{en?'Read-only reference':'Образец только для чтения'} · <b translate="no">{editor.board.get(scope.reference)?.text?.trim().slice(0,50)||
        (en?'Object':'Объект')}</b></span>
      <button type="button" disabled={busy} onClick={()=>pickScope('remove')}>{en?'Remove reference':'Убрать образец'}</button>
    </div>}
    {offer&&enhanced&&<div className="ai-selection-offer" data-modal-no-drag role="status">
      <span>{selectionCaption(editor.board,selected,en)}</span>
      {canUseSample&&<button type="button" onClick={()=>{
        scope.update({fixed:scope.fixed,reference:selectedId});
        dismiss(selectionId);
        input.current?.focus();
      }}>{en?'Use as reference':'Взять за образец'}</button>}
      <button type="button" onClick={()=>{
        resetChoice();
        if(pinned) onSwitch(selectionId,'menu');
        else scope.update({fixed:new Set(selected)});
      }}>{en?'Work with selection':'Работать с выделенным'}</button>
      <button type="button" onClick={()=>dismiss(selectionId)}>{en?'Stay':'Остаться'}</button>
    </div>}
    {offer&&!enhanced&&<div className="ai-selection-offer" data-modal-no-drag role="status">
      <span>{en?'Selection changed':'Выделение изменилось'}{!caption&&' · '+selectionName(editor.selection.size,en)}</span>
      <button type="button" onClick={()=>onSwitch(selectionId,'menu')}>{en?'Switch':'Перейти'}</button>
      <button type="button" onClick={()=>dismiss(selectionId)}>{en?'Stay':'Остаться'}</button>
    </div>}
    <div ref={workspace} className="ai-workspace">
    {showHistory && searchable && <div className="ai-archive" data-modal-no-drag>
      <input type="search" autoFocus={!archiveTools} autoComplete="off" aria-label="Поиск по переписке" placeholder="Поиск по переписке"
        value={search} onChange={e=>{setSearch(e.target.value);setLimit(60);}} onKeyDown={e=>e.stopPropagation()}/>
      {archiveTools&&<button className="ib" type="button" title="Сохранить доску с этим чатом" aria-label="Сохранить доску с этим чатом"
        onClick={exportChat} disabled={busy}><PanelIcon name="download"/></button>}
    </div>}
    {showHistory && <div ref={log} className="ai-log" role="log" aria-label={pinned?'Диалог по объекту':'Диалог по доске'}>
      {!messages.length && (historyCleared
        ? <p className="ai-cleared" role="status">История удалена из этого браузера. Правила хранения данных сервиса действуют отдельно.</p>
        : <p>Здесь появятся ваши запросы и ответы.</p>)}
      {offset>0 && <button className="ai-older" type="button" onClick={()=>{pageHeight.current=log.current?.scrollHeight??0;setLimit(n=>n+60);}}>Показать более ранние сообщения</button>}
      {!!messages.length && !matches.length && <p>В переписке ничего не найдено</p>}
      {matches.slice(offset).map((m,i)=>m.role==='user' ?
        <button key={i+offset} type="button" className="ai-user" disabled={busy} title="Подставить запрос"
          onClick={()=>{if(busy) return; setDraft(m.text);setNotice('');input.current?.focus();}}>
          <strong>Вы</strong><span translate="no">{m.text}</span>
        </button> :
        <p key={i+offset} className="ai-assistant"><strong>Plan AI</strong>{m.failed ? <span className="ai-error">{m.text}</span> : <span translate="no">{m.text}</span>}
          {enhanced&&m.result&&<button className="ai-show-result" type="button" disabled={busy} data-modal-no-drag
            onClick={()=>showResult(m.result!)}>{en?'Show on board':'Показать на доске'}</button>}
          {controls(m.localTurn)}</p>)}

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
      {interfaceText(provider.label)} receives your request, recent messages{remember?', a summary and relevant excerpts from this chat':''} and data from {actual.size ? 'the selected objects and their contents' : 'the visible board (up to 40 objects)'}{personalApp() ? ', plus relevant objects elsewhere on this board when requested' : actual.size ? ', plus details of the requested reference by name or up to 8 visible neighbors' : ''}, along with the palette and relevant tools. Your provider may charge for usage. Chat history is stored in this browser.
    </small> : <small>В {provider.label} уйдут запрос, последние сообщения{remember?', сводка и подходящие фрагменты этого чата':''} и данные {actual.size?'выделенных объектов и их содержимого':'видимой части доски (до 40 объектов)'}{personalApp()?', по запросу — другие объекты этой доски':actual.size?', по запросу — сведения об образце по названию или о видимых соседях (до 8 на экране)':''}, палитра и сведения о подходящих инструментах. Возможна плата по тарифу сервиса. История хранится в этом браузере.</small>)}
      {!showHistory && !busy && !notice && messages.at(-1)?.failed &&
        <div role="alert" className="ai-notice ai-error" data-modal-no-drag>{messages.at(-1)?.text}</div>}
      {archive.error && <div role="alert" className="ai-notice ai-error">Не удалось сохранить или загрузить историю на этом устройстве.</div>}
      {!archive.error && notice && <div role="status" className="ai-notice" data-modal-no-drag>{notice}</div>}
    </div>
    <div className={busy?'ai-buttons is-working':'ai-buttons'}>
      {busy && <button className="btn ai-background" onClick={onMinimize}>В фоне</button>}
      {showHistory && !busy && <button className="btn" disabled={busy || !messages.length} onClick={clear}>Очистить чат</button>}
      {busy ? <button className="btn primary btn-ai" onClick={stop}>Остановить</button> :
        <button className="btn primary btn-ai" disabled={archive.loading || !draft.trim()} onClick={()=>void send()}>Выполнить</button>}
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
