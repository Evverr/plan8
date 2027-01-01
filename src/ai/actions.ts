import {commandBudget} from './limits';
import {currentLocale} from '../i18n/english';
import {appendStage,extendTable,moveCards,reparentMind,schedule} from './structures';
import {formulaBox,type Formula} from '../labs/formula/model';
import {renderedFormula} from './math';
import {duplicate,erase} from './copies';
import {editText,editItem,editLink,object,number} from './properties';
import {apply,editTarget,itemKind,matches} from './apply';
import {addCallout,editCallout} from './callouts';
import {rememberSources,styleParts,visibleItem,viewPolicy,touches,type Association} from './sourceFacts';
import {calloutLabel} from './calloutLabels';
import {compose} from './composition';
import {withGridStyle} from '../labs/tableGrid';
import {withCellFormats} from '../model/table';
import {fitTask,setView} from '../model/task';
import {calloutCard,family,lockedIds} from './family';
import {addSlides} from './presentations';
import {restyleSlides,slideTemplates} from './slideTemplates';
import {addBlocks,appendCards,tableGraph,tidyEditedMaps} from './blocks';
import {clearSpace} from './space';
import {creator,placeBatch} from './create';
import {grouped} from '../labs/groups';
import {type Item,DEFAULTS,POLYGONS,specialShapeSize,FILLS,STROKE_COLORS,TEXT_COLORS,uid} from '../model/types';
import {addComment} from '../labs/comments';
import {boundsOf,inkNodes,MAX_CORNERS} from '../canvas/geometry';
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
// Allow the same styling at creation time as in a later property edit.
// Structural fields still go through the appropriate native constructor.
const initialStyle=new Set(('textPaddingX textPaddingY shapeAngle waveHeight rayDepth rot fo so to sw rad fw ff fi fu fx va mk mo ls shadow shadowBlur shadowX shadowY shadowColor shadowOpacity frameContrast due subs boss doer').split(' '));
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
export function prepare(board:Board,scope:string[],actions:unknown,layer?:string,center={x:0,y:0},selection:string[]=scope,formulas:ReadonlyMap<string,Formula>=new Map(),
  features:{reparentMind?:boolean;lock?:boolean;unlock?:boolean;checklists?:boolean;
    cardBoards?:{id:string;stages:string[]}[]}={},web:ReadonlyMap<unknown,Partial<Item>>=new Map(),
  samples:ReadonlyMap<string,string>=new Map(),feedbackZoom=1,
  view?:{items:{id:string;truncated?:boolean;text?:string}[];partial?:boolean}) {
  const policy=view&&viewPolicy.get(view), hidden=policy?.hidden??new Set<string>();
  const incomplete=new Map(view?.items.filter(i=>i.truncated).map(i=>[i.id,i.text]));
  // A logical card or callout exposes its caption through a different stored item.
  for(const [id,text] of [...incomplete]){
    const item=board.get(id);
    const card=item&&(calloutCard(board,item)??item);
    const label=card&&styleParts(board,card)?.label;
    if(label) incomplete.set(label.id,text);
  }
  const patched=new Map<string,string>();
  const origins=new Map<string,Association>();
  const anchors=new Map<string,{from:string;u:number;v:number;x:number;y:number}>();
  const en=currentLocale()==='en';
  const limited=en?'The board view is incomplete. Select the objects to process.':'Видна только часть доски. Выделите нужные объекты.';
  const tooMany=en?'Create up to '+commandBudget+' callouts at once.':'За один раз можно создать до '+commandBudget+' выносок.';
  const clipped=en?'This text is incomplete. Edit a visible passage or append text.':'Видна только часть текста. Измените фрагмент или дополните текст.';
  const concealed=en?'The action affects a hidden layer.':'Действие затрагивает скрытый слой.';
  check(scope.every(id=>!hidden.has(id)),concealed);
  check(Array.isArray(actions) && actions.length<=commandBudget);
  const version=board.getVersion(), allowed=new Set(scope), refs=new Map<string,string>();
  const draft=new Board(), updates:Uint8Array[]=[];
  const changedLinks=new Set<string>(),changed=new Set<string>(), generated:string[]=[];
  const create=creator(formulas);
  let slideView:{id:string;key:string}|undefined;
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
  const removedItems:string[]=[], removedLinks:string[]=[];
  let removedMasters=0, count=0, used=false;
  const implicit=new Set<string>(),locked=lockedIds(board),wrappers=new Set<string>();
  let result:string[]=[];
  const picked=new Set<string>();
  const reparented=new Set<string>();
  const lockChanges=new Set<string>();
  function requested(ids:unknown,filterFirst=false){
    check(Array.isArray(ids));
    const values=ids.length===1&&ids[0]==='$selection'?selection:ids.length===1&&ids[0]==='$result'?result:ids;
    check(values.length>0,'Выбери объекты на доске.');
    return [...new Set(values.map(filterFirst?inScope:exposed))];
  }
  function inScope(ref:unknown){
    check(typeof ref==='string');
    const id=refs.get(ref)??ref;
    check(allowed.has(id)&&(draft.get(id)||draft.getLink(id)));
    return id;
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
    check(Array.isArray(a) && a.length && (count+=a.length)<=commandBudget,'Слишком много объектов. Раздели запрос на две части.');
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
    draft.links.observeDeep(events=>{
      for(const e of events){
        if(e.path.length) changedLinks.add(String(e.path[0]));
        else for(const [id,c] of e.changes.keys){
          changedLinks.add(id);
          if(c.action==='delete' && board.getLink(id)) removedLinks.push(id);
        }
      }
    });
    for(const a of actions) {
      check(a && typeof a==='object');
      const start=generated.length;
      let next:string[]|undefined;
      switch(a.op) {
        case 'apply': {
          const roots=requested(a.ids,!!a.where&&!a.inside);
          check(a.inside===undefined||typeof a.inside==='boolean');
          // Only descend into parts already shown to the model or just created in this request.
          const ids=a.inside?family(draft,roots).filter(i=>!roots.includes(i.id)&&!hidden.has(i.id))
            .map(i=>inScope(i.id)):roots;
          next=apply({b:draft,ids,source:exposed,implicit,locked,wrappers,samples,feedbackZoom},a);
          if(a.action==='unpack'){
            for(const id of next){allowed.add(id);picked.add(id);}
          }
          if(a.action==='select') for(const id of next) picked.add(id);
          break;
        }
        case 'restyle_slides': {
          fields(a,'op id template');
          check(actions.length===1);
          const deck=draft.get(target(a.id))!;
          const selectedScope=new Set(scope);
          restyleSlides(draft,deck,slideTemplates(board,selectedScope,a.template,samples),selectedScope);
          picked.add(deck.id);
          next=[deck.id];
          break;
        }
        case 'add_slides': {
          fields(a,'op id title slides ref slidePlayback slideEffect slideSpeed template');
          const existing=a.id===undefined?undefined:draft.get(target(a.id));
          const deck=addSlides(draft,existing,a,center,layer,commandBudget-count,(scene,ops)=>{
            prepare(scene,[],ops,undefined,{x:0,y:0},[],formulas,{checklists:features.checklists},web).commit();
          },{board,scope:new Set(scope),samples});
          count+=deck.count;
          const style:Fields={};
          for(const k of ['slidePlayback','slideEffect','slideSpeed']) if(k in a) style[k]=a[k];
          if(Object.keys(style).length) editItem(draft,deck.id,style);
          if(existing){
            check(a.ref===undefined);
            picked.add(deck.id);
          }else{
            register(deck.id,a.ref);
            place(deck.ids);
          }
          next=[deck.id];
          slideView={id:deck.id,key:deck.first};
          break;
        }
        case 'label_callouts': {
          fields(a,'op ids template lang');
          next=requested(a.ids);
          check((count+=next.length)<=commandBudget,tooMany);
          for(const [index,id] of next.entries()){
            const line=draft.get(id),entry=origins.get(id);
            const from=entry?.relation==='pointsTo'?entry.from:policy?.sources.get(id);
            const source=from&&draft.get(from);
            check(line&&calloutCard(draft,line)&&source&&!hidden.has(source.id)&&touches(line,source),
              en?'The callout target is unclear. Select it again.':'Не удалось определить цель выноски. Выделите её ещё раз.');
            check(!source.members?.some(m=>hidden.has(m)),concealed);
            const text=calloutLabel(a.template,visibleItem(draft,source),index,a.lang);
            editCallout(draft,line,{text},implicit,feedbackZoom);
          }
          break;
        }
        case 'add_callout': {
          fields(a,'op target ids where tip tail side color text template lang ref');
          check(a.text===undefined||a.template===undefined);
          check([a.target,a.ids,a.tip].filter(v=>v!==undefined).length<=1);
          check(a.where===undefined||a.target===undefined&&a.tip===undefined);
          check(a.tip!==undefined||a.target!==undefined||a.ids!==undefined||a.where!==undefined);
          const filter=a.where===undefined?{}:object(a.where);
          if(a.where!==undefined) check(Object.keys(filter).length);
          if(a.where!==undefined&&!a.ids) check(!view?.partial,limited);
          const raw=a.target!==undefined?[a.target]:a.ids??scope.filter(id=>draft.get(id));
          check(Array.isArray(raw));
          const values=raw.length===1&&raw[0]==='$selection'?selection:raw.length===1&&raw[0]==='$result'?result:raw;
          // Pointing does not change the target. A locked object may be annotated.
          const items=a.tip!==undefined?[undefined]:[...new Set(values.map(inScope))].filter(id=>matches(draft,id,filter)).map(id=>{
            const item=draft.get(id);
            check(item);
            return item;
          });
          check(items.length,currentLocale()==='en'?'No matching objects.':'Подходящих объектов нет.');
          count+=items.length;
          check(count<=commandBudget,tooMany);
          check(items.length===1||a.ref===undefined);
          items.forEach((item,index)=>{
            check(!item?.members?.some(m=>hidden.has(m)),concealed);
            const text=a.template!==undefined?calloutLabel(a.template,item&&visibleItem(draft,item),index,a.lang):a.text??'';
            check(typeof text==='string'&&text.length<=4000);
            const id=addCallout(draft,item,a,text,layer,feedbackZoom);
            register(id,a.ref);
            if(item){
              const {x,y}=inkNodes(draft.get(id)!)[1].p;
              origins.set(id,{from:item.id,relation:'pointsTo'});
              anchors.set(id,{from:item.id,x,y,u:(x-item.x)/(item.w||1),v:(y-item.y)/(item.h||1)});
            }
          });
          break;
        }
        case 'add_chart': {
          fields(a,'op id chart ref');
          const table=draft.get(target(a.id))!;
          const chart=tableGraph(table,a.chart),id=uid(),size=DEFAULTS.chart;
          check(++count<=commandBudget);
          draft.add({...size,type:'chart',id,chart,x:table.x+table.w+80,y:table.y+(table.h-size.h)/2,
            z:draft.maxZ()+1,ly:table.ly});
          register(id,a.ref);
          place([id]);
          draft.addLink({id:uid(),from:table.id,to:id,fromSide:'right',toSide:'left',style:'elbow'});
          break;
        }
        case 'add_blocks': {
          fields(a,'op blocks');
          const result=addBlocks(draft,a.blocks,center,layer,commandBudget-count);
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
        case 'extend_table': {
          fields(a,'op id rows columns');
          check(('rows' in a)!==('columns' in a));
          const id=target(a.id);
          extendTable(draft,draft.get(id)!,'rows' in a?'row':'col',list('rows' in a?a.rows:a.columns));
          next=[id];
          break;
        }
        case 'add_stage': {
          fields(a,'op id title color');
          const id=target(a.id);
          appendStage(draft,draft.get(id)!,a.title,a.color);
          next=[id];
          break;
        }
        case 'move_cards': {
          fields(a,'op id column ids');
          next=requested(a.ids);
          list(next);
          // An omitted destination is unambiguous only for cards from one
          // visible kanban. An explicit unknown ID is always an error.
          const owners=features.cardBoards;
          const owner=a.id===undefined&&owners?.length===1?owners[0]:owners?.find(f=>f.id===a.id);
          if(owner){
            const frame=draft.get(owner.id);
            check(frame?.kb&&!locked.has(frame.id)&&next.every(id=>selection.includes(id)&&frame.members?.includes(id)));
            check(owner.stages.length===frame.kb.length&&frame.kb.every((s,i)=>s.n===owner.stages[i]));
            moveCards(draft,frame,a.column,next,implicit);
          }else moveCards(draft,draft.get(target(a.id))!,a.column,next);
          break;
        }
        case 'schedule_tasks': {
          fields(a,'op id tasks');
          const batch=schedule(draft,draft.get(target(a.id))!,list(a.tasks),target);
          generated.push(...batch.created);
          next=batch.ids;
          break;
        }
        case 'set_formula': {
          fields(a,'op id latex');
          const id=target(a.id),old=draft.get(id)!;
          check(old.type==='formula'&&old.formula&&!old.host);
          const formula=renderedFormula(formulas,a.latex);
          draft.update(id,{formula,...formulaBox(formula,old,[],old)});
          next=[id];
          break;
        }
        case 'format_cells': {
          fields(a,'op id cells fill vertical horizontal');
          const id=target(a.id),table=draft.get(id)!;
          check(table.type==='table'&&table.cols&&table.rows&&!table.calendar);
          const w=table.cols.length,h=table.rows.length;
          const cells=a.cells===undefined?[]:list(a.cells).map(value=>{
            const {row,col}=fields(value,'row col');
            return number(row,0,h-1,true)*w+number(col,0,w-1,true);
          });
          check(a.fill||a.vertical||a.horizontal);
          for(const key of ['fill','vertical','horizontal'] as const){
            if(a[key]===undefined) continue;
            const v=fields(a[key],'color opacity');
            const style:{color?:string;opacity?:number}={};
            if('color' in v){
              const colors=key==='fill'?FILLS:STROKE_COLORS;
              check(typeof v.color==='string'&&(Object.hasOwn(colors,v.color)||/^#[a-f0-9]{6}$/i.test(v.color)));
              style.color=v.color;
            }
            if('opacity' in v) style.opacity=number(v.opacity,0,1);
            check(Object.keys(style).length);
            const current=draft.get(id)!;
            draft.update(id,key==='fill'?withCellFormats(current,cells,{
              ...('color' in style&&{bg:style.color}),...('opacity' in style&&{bgo:style.opacity})
            }):withGridStyle(current,cells,key,style));
          }
          next=[id];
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
          next=[id];
          break;
        }
        case 'reparent_mind': {
          check(features.reparentMind,'Перенос веток недоступен.');
          fields(a,'op parent ids');
          const parent=target(a.parent);
          next=requested(a.ids);
          list(next);
          for(const id of next){
            check(!reparented.has(id),'У одной ветки указаны два родителя. Куда её поместить?');
            reparented.add(id);
          }
          reparentMind(draft,next,parent,implicit,locked);
          break;
        }
        case 'set_lock': {
          fields(a,'op ids locked');
          check(typeof a.locked==='boolean'&&(a.locked?features.lock:features.unlock),'Нужна прямая просьба заблокировать или разблокировать объекты.');
          // Lock controls are independent edits. A model may not unlock and
          // silently delete or change the same object in one response.
          check(actions.every(cmd=>cmd?.op==='set_lock'),'Блокировку можно менять отдельным шагом.');
          const requestedIds=Array.isArray(a.ids)&&a.ids.length===1&&a.ids[0]==='$selection'?selection:a.ids;
          next=list(requestedIds).map(key=>{
            check(typeof key==='string'&&allowed.has(key)&&!lockChanges.has(key));
            const item=draft.get(key);
            check(item&&!item.host&&(!locked.has(key)||item.lock),'Сначала разблокируй родительский объект.');
            lockChanges.add(key);
            if(!!item.lock!==a.locked) draft.update(key,{lock:a.locked||undefined});
            return key;
          });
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
        case 'frame_items':
        case 'make_component': {
          fields(a,a.op==='group_items'?'op ids':'op ids text ref');
          const ids=requested(a.ids), items=ids.map(id=>draft.get(target(id))!);
          for(const item of [...items]){
            const card=calloutCard(draft,item);
            if(!card||ids.includes(card.id)) continue;
            check(a.op!=='make_component');
            implicit.add(card.id);
            ids.push(card.id);
            items.push(card);
          }
          check(items.every(i=>!i.host && i.ly===items[0].ly));
          if(a.op==='group_items'){
            next=ids;
            const groups=grouped(draft.list(),items);
            check(groups);
            for(const [id,gp] of groups) draft.update(id,{gp});
          }else{
            check(items.every(i=>i.type!=='frame'&&!i.inst&&!i.comp||
              a.op==='frame_items'&&items.some(line=>calloutCard(draft,line)?.id===i.id)));
            const box=boundsOf(items)!;
            const comp=a.op==='make_component';
            const id=uid(),text=a.text??(comp?'Компонент':'Фрейм');
            check(typeof text==='string'&&text.length<=160);
            draft.add({...DEFAULTS.frame,id,type:'frame',...(comp&&{comp:true}),text,members:ids,ly:items[0].ly,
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
            const p:Fields=a.op==='add_doodles'?{...fields(value,'ref doodle x y size'),type:'doodle'}:{...object(value)};
            const style:Fields={};
            for(const key of Object.keys(p)){
              if(!initialStyle.has(key)||(key==='sw'&&(p.type==='ink'||p.type==='path'||p.type==='line'||p.type==='arrow'))) continue;
              style[key]=p[key];
              delete p[key];
            }
            if(p.color!==undefined && !(['ink','icon','formula'].includes(String(p.type)) && p.color==='ink')) props({color:p.color},'');
            const native=create(p,web.get(value));
            let id:string;
            if(native){
              id=native.id;
              draft.add({...native,z:draft.maxZ()+1});
            }else{
              const {ref,corners,...data}=p;
              const polygon=data.type==='polygon'&&typeof data.shape==='string'?POLYGONS.find(s=>s===data.shape):undefined;
              const custom=polygon&&(polygon==='cloud'||polygon==='longHexagon'||polygon.startsWith('flow'))&&specialShapeSize(polygon);
              const input=props({...data,x:data.x??0,y:data.y??0},'type');
              if(custom) delete input.shape;
              id=call('add_items',{items:[input]}).ids[0];
              const item=draft.get(id)!;
              if(custom) draft.update(id,{shape:polygon,...custom,...(data.w!==undefined&&{w:item.w}),...(data.h!==undefined&&{h:item.h})});
              if(corners!==undefined){
                check(item.type==='polygon'&&['triangle','pentagon','hexagon','star'].includes(item.shape??'')&&!custom);
                draft.update(id,{corners:number(corners,3,MAX_CORNERS,true)});
              }
              if(item.type==='frame'&&item.color&&p.sc===undefined)
                draft.update(id,{sc:item.color,so:item.color==='gray'?0.25:0.3});
            }
            if(Object.keys(style).length) editItem(draft,id,style);
            if(features.checklists&&p.type==='task'&&style.subs){
              const task=draft.get(id)!;
              if(task.subs?.length) setView(draft,task,'full');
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
          check(Array.isArray(a.ids)&&a.ids.length>0);
          const originals=requested(a.ids);
          check(!family(draft,originals).some(i=>hidden.has(i.id)),concealed);
          const result=duplicate(draft,originals,a,commandBudget-count);
          for(const [id,from] of result.origins) origins.set(id,{from,relation:'copyOf'});
          next=result.picked;
          place(result.made);
          copies.push(...result.picked);
          count+=result.count;
          for(const id of result.made){allowed.add(id);generated.push(id);}
          break;
        }
        case 'edit_text': {
          fields(a,'op id text at find');
          const id=target(a.id);
          check(++count<=commandBudget);
          editText(draft,id,a,incomplete.has(id)?incomplete.get(id)??'':undefined);
          patched.set(id,draft.get(id)!.text!);
          next=[id];
          break;
        }
        case 'update_items':
          fields(a,'op changes');
          next=[];
          check(Array.isArray(a.changes)&&a.changes.length);
          for(const value of a.changes){
            const {id:ref,...data}=object(value),id=exposed(ref);
            // Some models echo the read-only description. Only ignore exact
            // matches. A requested type conversion still goes through validation.
            const item=draft.get(id);
            if(item&&data.kind===itemKind(item)) delete data.kind;
            if(item&&data.type===item.type) delete data.type;
            check(Object.keys(data).length>0);
            editTarget(draft,id,data,implicit,feedbackZoom);
            if(features.checklists&&item?.type==='task'&&item.tv&&'subs' in data){
              const updated=draft.get(id)!;
              draft.update(id,{h:fitTask(updated)});
            }
            next.push(id);
          }
          break;
        case 'add_links': {
          fields(a,'op links');
          const links=list(a.links).map(v=>{
            const {from,to,...style}=object(v);
            const ends={from:target(from),to:target(to)};
            check(ends.from!==ends.to);
            return {ends,style};
          });
          next=call(a.op,{links:links.map(l=>l.ends)}).ids;
          next.forEach((id,index)=>editLink(draft,id,links[index].style));
          newLinks.push(...next);
          break;
        }
        case 'arrange_items':
          fields(a,'op ids layout gap columns x y points');
          for(const k of ['gap','columns','x','y']) if(k in a) check(Number.isFinite(a[k]) && Math.abs(a[k])<=1e7);
          if('columns' in a) check(Number.isInteger(a.columns) && a.columns>=1 && a.columns<=Math.max(commandBudget,scope.length));
          next=requested(a.ids);
          next.forEach(target);
          for(const child of family(draft,next)) implicit.add(child.id);
          if(a.layout==='circle'||a.layout==='path'||next.some(id=>draft.get(id)?.feedbackCard))
            compose(draft,next,a,implicit,feedbackZoom);
          else{
            check(a.points===undefined);
            call(a.op,{...a,ids:next});
          }
          break;
        case 'delete_items':
          fields(a,'op ids');
          {
            const ids=requested(a.ids);
            removedMasters+=erase(draft,ids,implicit);
          }
          break;
        default: throw new Error('Такое действие пока недоступно.');
      }
      result=next??generated.slice(start).filter(id=>!draft.get(id)?.host);
      for(const id of result) if(!board.get(id)&&!board.getLink(id)) allowed.add(id);
    }
    // Moving a frame through MCP can also move its contents. Check implicit changes too.
    for(const id of changed) {
      const old=board.get(id);
      if(!old) continue;
      check(!hidden.has(id),concealed);
      const after=draft.get(id);
      if(after&&incomplete.has(id)&&old.text!==after.text)
        check(patched.has(id)&&patched.get(id)===after.text,clipped);
      check((allowed.has(id)||implicit.has(id)) && (!locked.has(id)||lockChanges.has(id)),
        'Действие затрагивает другие или заблокированные объекты.');
      if(!draft.get(id)) removedItems.push(id);
    }
    // Only the native layout may shift unselected siblings. Direct edits above
    // must still be in scope and unlocked. Never display the intermediate tree.
    if(!lockChanges.size) tidyEditedMaps(draft,board,changed,locked);
    // A later arrangement or size edit can invalidate the initial placement.
    // Keep new content attached to existing kanbans and mind maps in its native layout.
    if(actions.some(a=>a.op==='arrange_items'||a.op==='update_items'||a.op==='apply')){
      // Do not push a new target away from its own annotation.
      for(const ids of batches){
        const attached:string[]=[];
        for(const [id,a] of anchors) if(ids.includes(a.from)){
          const line=draft.get(id),card=line&&calloutCard(draft,line);
          if(card) attached.push(id,card.id,...card.members!);
        }
        clearSpace(draft,ids,attached);
      }
    }
    for(const [id,a] of anchors){
      const line=draft.get(id),item=draft.get(a.from);
      if(!line||!item||!calloutCard(draft,line)) continue;
      const tip=inkNodes(line)[1].p;
      // An explicit move of the tip takes precedence over this automatic layout.
      if(Math.hypot(tip.x-a.x,tip.y-a.y)>.01) continue;
      const dx=item.x+item.w*a.u-a.x,dy=item.y+item.h*a.v-a.y;
      if(Math.hypot(dx,dy)>.01) editCallout(draft,line,{x:line.x+dx,y:line.y+dy},implicit,feedbackZoom);
    }
    if(samples.size){
      for(const {id} of family(board,[...samples.values()])) check(!changed.has(id)&&!changedLinks.has(id),currentLocale()==='en'?
        'This action would change a neighboring object.':'Действие затрагивает соседний объект.');
    }
    const copied=new Set(copies);
    const nested=new Set<string>();
    for(const id of generated){
      const i=draft.get(id);
      if(i?.type==='frame') for(const child of i.members??[]) nested.add(child);
    }
    const selected=[...new Set([...generated,...copies,...picked])].filter(id=>{
      const i=draft.get(id);
      return i?!i.host&&!nested.has(id):(copied.has(id)||picked.has(id))&&!!draft.getLink(id);
    });
    if(!selected.length) selected.push(...newLinks.filter(id=>draft.getLink(id)));
    const patch=updates.length ? Y.mergeUpdates(updates) : null;
    const focus=boundsOf(generated.flatMap(id=>draft.get(id)??[]));
    const removed=removedItems.length+removedLinks.length;
    const unpackOnly=removed>0&&removed===[...wrappers].filter(id=>board.get(id)).length;
    return {slideView,get affected(){return [...changed,...changedLinks];},removed,removedItems,removedLinks,removedMasters,unpackOnly,focus,selection:selected,pins,copies:copies.filter(id=>draft.get(id)||draft.getLink(id)),changed:!!patch,commit(confirmRemoval=false) {
      check(!used && board.getVersion()===version,'Доска изменилась. Повтори запрос.');
      check(!removed || confirmRemoval,'Подтверди удаление.');
      used=true;
      if(!patch) return;
      board.undoManager.stopCapturing();
      if(actions.some(a=>a.op==='add_comment')) board.undoManager.addToScope(board.doc.getMap('comments'));
      Y.applyUpdate(board.doc,patch,LOCAL);
      rememberSources(board,origins);
      board.undoManager.stopCapturing();
    }};
  } finally { draft.doc.destroy(); }
}
