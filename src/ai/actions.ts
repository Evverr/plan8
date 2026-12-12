import {duplicate,erase} from './copies';
import {editItem,editLink,object,number} from './properties';
import {family,lockedIds} from './family';
import {addBlocks,appendCards} from './blocks';
import {clearSpace} from './space';
import {creator,placeBatch} from './create';
import {grouped} from '../labs/groups';
import {DEFAULTS,specialShapeSize,FILLS,STROKE_COLORS,TEXT_COLORS,uid} from '../model/types';
import {addComment} from '../labs/comments';
import {boundsOf,MAX_CORNERS} from '../canvas/geometry';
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
export function prepare(board:Board,scope:string[],actions:unknown,layer?:string,center={x:0,y:0},selection:string[]=scope) {
  check(Array.isArray(actions) && actions.length<=40);
  const version=board.getVersion(), allowed=new Set(scope), refs=new Map<string,string>();
  const draft=new Board(), updates:Uint8Array[]=[];
  const changed=new Set<string>(), generated:string[]=[];
  const create=creator();
  function register(id:string,ref:unknown){
    if(ref!==undefined){
      check(typeof ref==='string'&&/^[\w-]{1,64}$/.test(ref)&&!refs.has(ref)&&!draft.get(ref)&&!draft.getLink(ref));
      refs.set(ref,id);
    }
    allowed.add(id);
    generated.push(id);
  }
  const copies:string[]=[],pins:string[]=[],newLinks:string[]=[];
  const batches:string[][]=[];
  function place(ids:string[]){
    clearSpace(draft,ids);
    batches.push(ids);
  }
  let removed=0, removedMasters=0, count=0, used=false;
  const implicit=new Set<string>(),locked=lockedIds(board);
  function requested(ids:unknown){
    check(Array.isArray(ids));
    const values=ids.length===1&&ids[0]==='$selection'?selection:ids;
    check(values.length>0&&values.length<=40,'Выбери объекты на доске.');
    return [...new Set(values.map(exposed))];
  }
  function exposed(ref:unknown){
    check(typeof ref==='string');
    const id=refs.get(ref)??ref,link=draft.getLink(id);
    check(allowed.has(id)&&!locked.has(id)&&
      (link ? !locked.has(link.from)&&!locked.has(link.to) : !!draft.get(id)),
      'Объект недоступен. Проверь выделение и блокировку.');
    return id;
  }
  function target(ref:unknown) {
    check(typeof ref==='string');
    const id=refs.get(ref)??ref, item=draft.get(id);
    check(allowed.has(id) && item && !locked.has(id),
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
          place(result.ids);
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
        case 'add_comment': {
          fields(a,'op on text x y');
          check(typeof a.text==='string'&&!!a.text.trim()&&a.text.length<=4000);
          const on=a.on===undefined?undefined:draft.get(target(a.on));
          const x=number(a.x??(on?on.x+on.w-16:center.x),-1e7,1e7);
          const y=number(a.y??(on?on.y+16:center.y),-1e7,1e7);
          pins.push(addComment(draft,{x,y},on,a.text,'Plan AI'));
          break;
        }
        case 'group_items':
        case 'make_component': {
          fields(a,a.op==='group_items'?'op ids':'op ids text ref');
          const ids=requested(a.ids), items=ids.map(id=>draft.get(target(id))!);
          check(items.every(i=>!i.host && i.ly===items[0].ly));
          if(a.op==='group_items'){
            const groups=grouped(draft.list(),items);
            check(groups);
            for(const [id,gp] of groups) draft.update(id,{gp});
          }else{
            check(items.every(i=>i.type!=='frame'&&!i.inst&&!i.comp));
            const box=boundsOf(items)!;
            const id=uid(),text=a.text??'Компонент';
            check(typeof text==='string'&&text.length<=160);
            draft.add({...DEFAULTS.frame,id,type:'frame',comp:true,text,members:ids,ly:items[0].ly,
              x:box.x-20,y:box.y-20,w:box.w+40,h:box.h+40,z:Math.min(...items.map(i=>i.z))-1});
            register(id,a.ref);
            // Keep the wrapper with its contents on subsequent layout checks.
            // A wrapper around pre-existing objects must stay anchored to them.
            const joined=new Set([id]);
            for(let n=batches.length-1;n>=0;n--){
              const batch=batches[n];
              if(!batch.some(child=>ids.includes(child))) continue;
              for(const child of batch) joined.add(child);
              batches.splice(n,1);
            }
            if(ids.every(child=>joined.has(child))) place([...joined]);
          }
          break;
        }
        case 'add_doodles':
        case 'add_items': {
          fields(a,'op items');
          const batch=list(a.items).map(value=>{
            const p:Fields=a.op==='add_doodles'?{...fields(value,'ref doodle x y size'),type:'doodle'}:object(value);
            if(p.color!==undefined && !(['ink','icon'].includes(String(p.type)) && p.color==='ink')) props({color:p.color},'');
            const native=create(p);
            let id:string;
            if(native){
              id=native.id;
              draft.add({...native,z:draft.maxZ()+1});
            }else{
              const {ref,corners,...data}=p;
              const cloud=data.type==='polygon'&&data.shape==='cloud';
              const input=props({...data,x:data.x??0,y:data.y??0},'type');
              if(cloud) delete input.shape;
              id=call('add_items',{items:[input]}).ids[0];
              const item=draft.get(id)!;
              if(cloud) draft.update(id,{shape:'cloud',...specialShapeSize('cloud'),...(data.w!==undefined&&{w:item.w}),...(data.h!==undefined&&{h:item.h})});
              if(corners!==undefined){
                check(item.type==='polygon'&&['triangle','pentagon','hexagon','star'].includes(item.shape??'')&&!cloud);
                draft.update(id,{corners:number(corners,3,MAX_CORNERS,true)});
              }
              if(item.type==='frame'&&item.color&&p.sc===undefined)
                draft.update(id,{sc:item.color,so:item.color==='gray'?0.25:0.3});
            }
            register(id,p.ref);
            return {p,item:draft.get(id)!};
          });
          placeBatch(draft,batch,center,layer);
          const roots=new Set(batch.map(({item})=>item.id));
          place(draft.list().filter(i=>roots.has(i.id)||!!i.host&&roots.has(i.host)).map(i=>i.id));
          break;
        }
        case 'duplicate_items': {
          fields(a,'op ids count vary variants columns gap x y independent');
          check(Array.isArray(a.ids)&&a.ids.length>0&&a.ids.length<=40);
          const result=duplicate(draft,requested(a.ids),a,40-count);
          place(result.made);
          copies.push(...result.picked);
          count+=result.count;
          for(const id of result.made){allowed.add(id);generated.push(id);}
          break;
        }
        case 'update_items':
          fields(a,'op changes');
          for(const value of list(a.changes)){
            const {id:ref,...data}=object(value),id=exposed(ref);
            if(draft.getLink(id)) editLink(draft,id,data);
            else {
              if('x' in data||'y' in data) for(const child of family(draft,[id])) implicit.add(child.id);
              editItem(draft,id,data);
            }
          }
          break;
        case 'add_links':
          fields(a,'op links');
          newLinks.push(...call(a.op,{links:list(a.links).map(v=>{
            const p=fields(v,'from to style');
            const from=target(p.from),to=target(p.to);
            check(from!==to);
            return {...p,from,to};
          })}).ids);
          break;
        case 'arrange_items':
          fields(a,'op ids layout gap columns x y');
          for(const k of ['gap','columns','x','y']) if(k in a) check(Number.isFinite(a[k]) && Math.abs(a[k])<=1e7);
          if('columns' in a) check(Number.isInteger(a.columns) && a.columns>=1 && a.columns<=40);
          call(a.op,{...a,ids:list(a.ids).map(target)});
          break;
        case 'delete_items':
          fields(a,'op ids');
          {
            const ids=requested(a.ids);
            check((count+=ids.length)<=40);
            removedMasters+=erase(draft,ids,implicit);
          }
          break;
        default: throw new Error('Такое действие пока недоступно.');
      }
    }
    // Moving a frame through MCP can also move its contents. Check implicit changes too.
    for(const id of changed) {
      const old=board.get(id);
      if(!old) continue;
      check((allowed.has(id)||implicit.has(id)) && !locked.has(id),
        'Действие затрагивает другие или заблокированные объекты.');
      if(!draft.get(id)) removed++;
    }
    // A later arrangement or size edit can invalidate the initial placement.
    // Keep new content attached to existing kanbans and mind maps in its native layout.
    if(actions.some(a=>a.op==='arrange_items'||a.op==='update_items')){
      for(const ids of batches) clearSpace(draft,ids);
    }
    const copied=new Set(copies);
    const nested=new Set<string>();
    for(const id of generated){
      const i=draft.get(id);
      if(i?.type==='frame') for(const child of i.members??[]) nested.add(child);
    }
    const selected=[...new Set([...generated,...copies])].filter(id=>{
      const i=draft.get(id);
      return i?!i.host&&!nested.has(id):copied.has(id)&&!!draft.getLink(id);
    });
    if(!selected.length) selected.push(...newLinks.filter(id=>draft.getLink(id)));
    const patch=updates.length ? Y.mergeUpdates(updates) : null;
    const focus=boundsOf(generated.flatMap(id=>draft.get(id)??[]));
    return {removed,removedMasters,focus,selection:selected,pins,copies:copies.filter(id=>draft.get(id)||draft.getLink(id)),changed:!!patch,commit(confirmRemoval=false) {
      check(!used && board.getVersion()===version,'Доска изменилась. Повтори запрос.');
      check(!removed || confirmRemoval,'Подтверди удаление.');
      used=true;
      if(!patch) return;
      board.undoManager.stopCapturing();
      if(actions.some(a=>a.op==='add_comment')) board.undoManager.addToScope(board.doc.getMap('comments'));
      Y.applyUpdate(board.doc,patch,LOCAL);
      board.undoManager.stopCapturing();
    }};
  } finally { draft.doc.destroy(); }
}
