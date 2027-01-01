import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {boardThreads,cacheThreadName,chooseThread,forgetThread,renameThread,compactContexts,selectionCaption,selectionName,threadKey,threadName} from '../src/ai/boardThreads';
import {boardAccess,lastResult,rememberCreated,rememberResult} from '../src/ai/boardScope';
import {Board} from '../src/model/board';
import {chatKey,contextId} from '../src/ai/conversations';
import {readJSON,writeJSON} from '../src/storage';

const base=chatKey('me','board','codex'),id='1b2f3806-66d1-4040-a194-b805ec098b10';
beforeEach(()=>{
 const data=new Map<string,string>();
 vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value),
   removeItem:(key:string)=>data.delete(key)});
});
afterEach(()=>{vi.unstubAllGlobals();});
it('keeps 50 stickers, 49 stickers and a different 49 apart and ignores selection order',()=>{
 const all=Array.from({length:50},(_,i)=>'s'+i);
 for(const key of [(ids:string[])=>contextId(ids),(ids:string[])=>chatKey('me','board','codex',new Set(ids))]){
   expect(key(all)).not.toBe(key(all.slice(1)));
   expect(key(all.slice(1))).not.toBe(key(all.slice(0,-1)));
   expect(key(all.slice(1))).toBe(key(all.slice(1).reverse()));
 }
});
it('opens a fresh history, remembers the last choice and retains the original',()=>{
 writeJSON(base,[{text:'Составь список'}]);
 expect(boardThreads(base)).toEqual({active:'',ids:['']});
 chooseThread(base,id);
 expect(boardThreads(base)).toEqual({active:id,ids:['',id]});
 expect(readJSON(threadKey(base,id))).toBeNull();
 writeJSON(threadKey(base,id),[{text:'Привет'}]);
 expect(threadName(base,id,false)).toBe('Привет');
 expect(threadName(base,'',false)).toBe('Составь список');
 chooseThread(base,'');
 expect(boardThreads(base).active).toBe('');
 expect(boardThreads(chatKey('me','board','other')).ids).toEqual(['']);
 expect(boardThreads(chatKey('me','board2','codex')).ids).toEqual(['']);
 expect(boardThreads(chatKey('other','board','codex')).ids).toEqual(['']);
});
it('ignores malformed indices and recovers the original conversation',()=>{
 writeJSON(base+':dialogs',{active:'other',ids:['other','bad']});
 expect(boardThreads(base)).toEqual({active:'',ids:['']});
});
it('keeps the title after old messages move to the archive and forgets it on clear',()=>{
 const key=threadKey(base,id);
 cacheThreadName(key,'  Запуск  кофейни  ');
 expect(threadName(base,id,false)).toBe('Запуск кофейни');
 expect(threadName(base,'',false)).toBe('Чат доски');
 cacheThreadName(key);
 expect(threadName(base,id,false)).toBe('Новый диалог');
});
it('isolates recent creations and work results by thread, even after switching back',()=>{
 const board=new Board(),other=threadKey(base,id);
 const recent=(key:string)=>boardAccess(board,key,'Предыдущие стикеры').created;
 rememberCreated(board,base,['s1']);
 rememberResult(board,base,['a']);
 expect(recent(other)).toEqual([]);
 expect(lastResult(board,other)).toBeUndefined();
 rememberCreated(board,other,['s2']);
 rememberResult(board,other,['b']);
 expect(recent(base)).toEqual(['s1']);
 expect(lastResult(board,base)?.ids).toEqual(['a']);
 rememberCreated(board,other,[]);
 expect(lastResult(board,other)).toBeUndefined();
 expect(recent(other)).toEqual([]);
 expect(recent(base)).toEqual(['s1']);
 expect(lastResult(board,base)?.ids).toEqual(['a']);
});
it('shows the correct selection count in both languages',()=>{
 expect([1,2,11,21,49,50].map(i=>selectionName(i,false))).toEqual(['1 объект','2 объекта','11 объектов','21 объект','49 объектов','50 объектов']);
 expect(selectionName(0,true)).toBe('Whole board');
 expect(selectionName(49,true)).toBe('49 objects');
});
it('describes the live selection without changing the board conversation',()=>{
 const b=new Board(),box={x:0,y:0,w:100,h:100,z:1};
 const ids=Array.from({length:30},(_,i)=>'s'+i);
 for(const id of ids) b.add({...box,type:'sticky',id});
 b.add({...box,type:'rect',id:'r'});
 b.add({...box,type:'sticky',pad:true,id:'pad'});
 const label=(n:number,en=false)=>selectionCaption(b,new Set(ids.slice(0,n)),en);
 expect([0,1,3,11,14,21,30].map(n=>label(n))).toEqual(['','Выделен 1 стикер','Выделено 3 стикера',
   'Выделено 11 стикеров','Выделено 14 стикеров','Выделен 21 стикер','Выделено 30 стикеров']);
 expect(selectionCaption(b,new Set(ids),false,true)).toBe('Закреплено · 30 стикеров');
 expect(selectionCaption(b,new Set(ids),true,true)).toBe('Pinned · 30 sticky notes');
 expect(label(1,true)).toBe('1 sticky note selected');
 expect(label(30,true)).toBe('30 sticky notes selected');
 expect(selectionCaption(b,new Set(['s0','r']),false)).toBe('Выделено 2 объекта');
 expect(selectionCaption(b,new Set(['pad']),true)).toBe('1 object selected');
 expect(selectionCaption(b,new Set(['s1','link']),true)).toBe('2 objects selected');
});
it('keeps the original board dialog selectable alongside saved dialogs and object chats',()=>{
 const board=contextId([]),object=contextId(['a']);
 const options=[{id:board,label:'Вся доска',status:'idle'},{id:object,label:'Карта',status:'ready'}] as const;
 const labels=[{id:'',title:'Основной диалог'},{id,title:'Покупки'}];
 const rows=compactContexts([...options],board,labels,id,false);
 expect(rows.map(c=>c.thread)).toEqual(['',id,undefined]);
 expect(rows.filter(c=>c.selected).map(c=>c.label)).toEqual(['2 · Покупки']);
 expect(rows[2].label).toBe('Карта · Ответ готов');
 const fromObject=compactContexts([...options],object,undefined,undefined,true);
 expect(fromObject.map(c=>c.label)).toEqual(['Whole board','Карта · Answer ready']);
 expect(fromObject[1].selected).toBe(true);
});

it('renames a board chat independently of its first prompt and deletes only one thread',()=>{
  chooseThread(base,id);
  renameThread(base,id,'  Проект   кофейни ');
  cacheThreadName(threadKey(base,id),'Ещё вопрос');
  expect(threadName(base,id,false)).toBe('Проект кофейни');
  expect(threadName(base,'',true)).toBe('Board chat');
  expect(forgetThread(base,'')).toEqual({active:id,ids:[id]});
  expect(boardThreads(base)).toEqual({active:id,ids:[id]});
  expect(threadName(base,id,false)).toBe('Проект кофейни');
  expect(forgetThread(base,id)).toEqual({active:'',ids:['']});
  expect(threadName(base,id,false)).not.toBe('Проект кофейни');
});
