import {addBlocks,appendCards} from './blocks';
import {FILLS,STROKE_COLORS,TEXT_COLORS} from '../model/types';
import {boundsOf} from '../canvas/geometry';
import * as Y from 'yjs';
import { Board, LOCAL } from '../model/board';
import { answer } from '../../server/mcp';

type Fields = Record<string,unknown>;
function check(ok:unknown, message='Не удалось применить команду. Уточни запрос.'): asserts ok {
  if(!ok) throw new Error(message);
}
function fields(value:unknown, keys:string):Fields {
  check(value && typeof value==='object' && !Array.isArray(value));
  const allowed=keys.split(' ');
  check(Object.keys(value).every(k=>allowed.includes(k)));
  return value as Fields;
}
function props(value:unknown,extra:string) {
  const p=fields(value,extra+' x y w h text color sc tc fs desc st shape ta');
  for(const k of ['x','y','w','h']) if(k in p) {
    const n=p[k];
    check(typeof n==='number' && Number.isFinite(n) && Math.abs(n)<=1e7);
    if(k==='w'||k==='h') check(n>=1 && n<=10000);
  }
  if('text' in p) check(typeof p.text==='string' && p.text.length<=4000);
  for(const [key,palette] of [['color',FILLS],['sc',STROKE_COLORS],['tc',TEXT_COLORS]] as const) {
    const v=p[key];
    if(v!==undefined) check(typeof v==='string' && (Object.hasOwn(palette,v)||/^#[0-9a-f]{6}$/i.test(v)||(key==='sc' && v==='none')));
  }
  if('desc' in p) check(typeof p.desc==='string' && p.desc.length<=4000);
  return p;
}

// Stage against an independent replica. Yjs transactions alone do not roll back on exceptions.
// Only the new updates are merged into the editor, with its normal local undo origin.
export function prepare(board:Board,scope:string[],actions:unknown,layer?:string,center={x:0,y:0}) {
  check(Array.isArray(actions) && actions.length<=40);
  const version=board.getVersion(), allowed=new Set(scope), refs=new Map<string,string>();
  const draft=new Board(), updates:Uint8Array[]=[];
  const changed=new Set<string>(), generated:string[]=[];
  let removed=0, count=0, used=false;
  function target(ref:unknown) {
    check(typeof ref==='string');
    const id=refs.get(ref)??ref, item=draft.get(id);
    check(allowed.has(id) && item && !item.lock && !item.host && !item.inst && !item.comp,
      'Объект недоступен. Проверь выделение и блокировку.');
    return id;
  }
  function list(a:unknown):unknown[] {
    check(Array.isArray(a) && a.length && (count+=a.length)<=40,'За один запрос можно изменить до 40 объектов и связей.');
    return a;
  }
  function call(name:string,args:Fields) {
    const response=answer({id:1,method:'tools/call',params:{name,arguments:{...args,board:'local'}}},
      (_,fn)=>fn(draft)) as {result?:{isError?:boolean;content:{text:string}[]}};
    check(response?.result && !response.result.isError);
    return JSON.parse(response.result.content[0].text) as {ids:string[]};
  }
  try {
    if(actions.length) Y.applyUpdate(draft.doc,Y.encodeStateAsUpdate(board.doc));
    draft.doc.on('update',(u:Uint8Array)=>updates.push(u));
    draft.items.observeDeep(events=>{
      for(const e of events) {
        if(e.path.length) changed.add(String(e.path[0]));
        else for(const k of e.changes.keys.keys()) changed.add(k);
      }
    });
    draft.links.observe(e=>{
      for(const [id,c] of e.changes.keys) if(c.action==='delete' && board.getLink(id)) removed++;
    });
    for(const a of actions) {
      check(a && typeof a==='object');
      switch(a.op) {
        case 'add_blocks': {
          fields(a,'op blocks');
          const result=addBlocks(draft,a.blocks,center,layer,40-count);
          count+=result.count;
          generated.push(...result.ids);
          break;
        }
        case 'add_cards': {
          fields(a,'op id column tasks');
          const frame=draft.get(target(a.id))!;
          generated.push(...appendCards(draft,frame,a.column,list(a.tasks)));
          break;
        }
        case 'set_cells': {
          fields(a,'op id cells');
          const id=target(a.id), item=draft.get(id)!;
          check(item.type==='table' && item.cols && item.rows);
          const cols=item.cols.length,rows=item.rows.length;
          const cells=Array.from({length:cols*rows},(_,i)=>item.cells?.[i]??'');
          for(const value of list(a.cells)) {
            const {row,col,text}=fields(value,'row col text');
            check(typeof row==='number' && Number.isInteger(row) && row>=0 && row<rows);
            check(typeof col==='number' && Number.isInteger(col) && col>=0 && col<cols);
            check(typeof text==='string' && text.length<=500);
            cells[row*cols+col]=text;
          }
          draft.update(id,{cells});
          break;
        }
        case 'extend_mind': {
          fields(a,'op parent texts');
          const parent=target(a.parent);
          check(draft.get(parent)?.type==='mind');
          const nodes=list(a.texts).map(text=>{
            check(typeof text==='string' && !!text.trim() && text.length<=100);
            return {parent,text};
          });
          for(const id of call('add_mind_nodes',{nodes}).ids) {
            const ly=draft.get(parent)?.ly;
            if(ly) draft.update(id,{ly});
            generated.push(id);
          }
          break;
        }
        case 'add_items': {
          fields(a,'op items');
          const items=list(a.items).map(v=>props(v,'ref type'));
          const {ids}=call(a.op,{items:items.map(({ref,...p})=>p)});
          ids.forEach((id,i)=>{
            const ref=items[i].ref;
            check(typeof ref==='string' && /^[\w-]{1,64}$/.test(ref) && !refs.has(ref) && !draft.get(ref));
            refs.set(ref,id); allowed.add(id);
            if(layer!==undefined) draft.update(id,{ly:layer});
            const item=draft.get(id)!;
            if(item.type==='frame' && item.color && items[i].sc===undefined)
              draft.update(id,{sc:item.color,so:item.color==='gray'?0.25:0.3});
          });
          break;
        }
        case 'update_items':
          fields(a,'op changes');
          const changes=list(a.changes).map(v=>{
            const p=props(v,'id');
            return {...p,id:target(p.id)} as Fields & {id:string};
          });
          // A child stores its fill separately from the legacy branch colour.
          call(a.op,{changes:changes.map(p=>{
            const item=draft.get(p.id)!;
            if(item.type!=='mind' || !item.parent || p.color===undefined) return p;
            const {color,...rest}=p;
            draft.update(p.id,{fc:color as string});
            return rest;
          })});
          for(const p of changes) {
            const item=draft.get(p.id)!;
            if(typeof p.color!=='string') continue;
            if(item.type==='frame' && !item.kb && !item.tl && p.sc===undefined)
              draft.update(item.id,{sc:p.color,so:p.color==='gray'?0.25:0.3});
          }
          break;
        case 'add_links':
          fields(a,'op links');
          call(a.op,{links:list(a.links).map(v=>{
            const p=fields(v,'from to style');
            const from=target(p.from),to=target(p.to);
            check(from!==to);
            return {...p,from,to};
          })});
          break;
        case 'arrange_items':
          fields(a,'op ids layout gap columns x y');
          for(const k of ['gap','columns','x','y']) if(k in a) check(Number.isFinite(a[k]) && Math.abs(a[k])<=1e7);
          if('columns' in a) check(Number.isInteger(a.columns) && a.columns>=1 && a.columns<=40);
          call(a.op,{...a,ids:list(a.ids).map(target)});
          break;
        case 'delete_items':
          fields(a,'op ids');
          call(a.op,{ids:list(a.ids).map(target)});
          break;
        default: throw new Error('Такое действие пока недоступно.');
      }
    }
    // Moving a frame through MCP can also move its contents. Check implicit changes too.
    for(const id of changed) {
      const old=board.get(id);
      if(!old) continue;
      check(allowed.has(id) && !old.lock && !old.host && !old.inst && !old.comp,
        'Действие затрагивает другие или заблокированные объекты.');
      if(!draft.get(id)) removed++;
    }
    const patch=updates.length ? Y.mergeUpdates(updates) : null;
    const focus=boundsOf(generated.map(id=>draft.get(id)!));
    return {removed,focus,changed:!!patch,commit(confirmRemoval=false) {
      check(!used && board.getVersion()===version,'Доска изменилась. Повтори запрос.');
      check(!removed || confirmRemoval,'Подтверди удаление.');
      used=true;
      if(!patch) return;
      board.undoManager.stopCapturing();
      Y.applyUpdate(board.doc,patch,LOCAL);
      board.undoManager.stopCapturing();
    }};
  } finally { draft.doc.destroy(); }
}
