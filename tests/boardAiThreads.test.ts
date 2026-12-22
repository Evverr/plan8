import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {boardThreads,chooseThread,compactContexts,selectionName,threadKey,threadName} from '../src/ai/boardThreads';
import {chatKey,contextId} from '../src/ai/conversations';
import {readJSON,writeJSON} from '../src/storage';

const base=chatKey('me','board','codex'),id='1b2f3806-66d1-4040-a194-b805ec098b10';
beforeEach(()=>{
 const data=new Map<string,string>();
 vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)});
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
it('shows the correct selection count in both languages',()=>{
 expect([1,2,11,21,49,50].map(i=>selectionName(i,false))).toEqual(['1 объект','2 объекта','11 объектов','21 объект','49 объектов','50 объектов']);
 expect(selectionName(0,true)).toBe('Whole board');
 expect(selectionName(49,true)).toBe('49 objects');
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
