import {canMoveTo,descendants,foldedWays,folding,mindRoot,mindWay,moveBranch} from '../model/mind';
import {moveMindInserts} from '../labs/linkJoint';
import type {Board} from '../model/board';
import {DEFAULTS,kanbanCol,KB,uid,type Item} from '../model/types';
import {withCount} from '../model/table';
import {columns,kanbanLayout,stageOrder,STAGE_COLORS} from '../labs/kanban';
import {dayKey,dayOf,tlStart,TL_PAD} from '../canvas/timeline';
import {taskSize} from '../canvas/task';
import {number,object,requireValue as check} from './properties';

// Stage the same geometry as dragging a branch by its ring. Only the chosen
// branch changes parent. Limit layout to this tree, including folded descendants.
export function reparentMind(b:Board,ids:string[],to:string,implicit:Set<string>,locked:ReadonlySet<string>){
  const get=(key:string)=>b.get(key);
  const destination=get(to);
  check(destination?.type==='mind'&&!destination.host,'Выбери узел карты, под который нужно перенести ветки.');
  const root=mindRoot(destination,get);
  check(root.type==='mind'&&!root.parent&&!root.host,'Проверь, что у карты есть центр.');
  const tree=[root.id,...descendants([root.id],b.list())];
  const members=new Set(tree);
  const sources=new Set(ids);
  const initial=tree.map(key=>get(key)!);
  for(const id of ids){
    const it=get(id);
    check(it?.type==='mind'&&it.parent&&members.has(id)&&!it.host,'Нужны ветки и новый родитель из одной карты. Центр переносить нельзя.');
    const children=descendants([id],initial);
    check(!children.some(key=>sources.has(key)),'Перенести целую ветку или вынести её дочерние ветки отдельно?');
    check(!children.some(key=>locked.has(key)),'В ветке есть заблокированные узлы.');
  }
  for(const id of ids){
    const node=get(id)!,target=get(to)!,old=get(node.parent!);
    if(node.parent===to) continue;
    const items=tree.map(key=>get(key)!);
    check(old&&canMoveTo(id,to,items),'Ветку нельзя поместить внутрь неё самой. Под какой другой узел её перенести?');
    const way=mindWay(node,old);
    const moves=moveBranch(id,to,items,way==='left'?-1:way==='right'?1:way);
    moveMindInserts({board:b},moves);
    b.update(id,{parent:to});
    for(const [key,pos] of moves){
      // Native layout can move siblings, but must not move locked branches.
      if(locked.has(key)) continue;
      implicit.add(key);
      b.update(key,pos);
    }
    const direction=mindWay(get(id)!,target);
    if(foldedWays(target,target.parent?get(target.parent):undefined).includes(direction))
      b.update(to,folding(target,direction,false));
  }
}

function label(value:unknown,limit=160){
  check(typeof value==='string'&&value.trim().length>0&&value.length<=limit);
  return value.trim();
}

// Grow from the bottom or right using the editor's own formatting rules.
// A short row must not shift later cells into a different column.
export function extendTable(b:Board,item:Item,axis:'row'|'col',entries:unknown[]){
  check(item.type==='table'&&!item.calendar&&!item.host&&item.cols?.length&&item.rows?.length);
  const rows=item.rows.length,cols=item.cols.length;
  const height=rows+(axis==='row'?entries.length:0),width=cols+(axis==='col'?entries.length:0);
  check(height<=500&&width<=200&&height*width<=4000);
  let table=item;
  for(const entry of entries){
    check(Array.isArray(entry)&&entry.length===(axis==='row'?cols:rows),'Выровняй число ячеек в строках.');
    table={...table,...withCount(table,axis,1)};
    const newCols=table.cols!.length, newRows=table.rows!.length;
    entry.forEach((v,k)=>{
      check((typeof v==='string'||typeof v==='number')&&String(v).length<=500);
      const index=axis==='row'?(newRows-1)*newCols+k:k*newCols+newCols-1;
      table.cells![index]=String(v);
    });
  }
  const {cols:cs,rows:rs,cells,cellFmt,w,h}=table;
  b.update(item.id,{cols:cs,rows:rs,cells,cellFmt,w,h});
}

function layout(b:Board,id:string,implicit?:Set<string>){
  kanbanLayout(b,b.get(id)!,b.list()).forEach((patch,key)=>{
    implicit?.add(key);
    b.update(key,patch);
  });
}

export function appendStage(b:Board,f:Item,title:unknown,color:unknown){
  check(!f.host&&f.kb?.length&&f.kb.length<8,'Выбери канбан, в котором меньше восьми колонок.');
  const kb=f.kb;
  const c=color===undefined?stageOrder.find(t=>!kb.some(s=>s.c===t)):color;
  check(typeof c==='string'&&STAGE_COLORS.includes(c),'Выбери цвет колонки из палитры канбана.');
  b.update(f.id,{kb:[...kb,{n:label(title,42),c}],w:Math.round(f.w+kanbanCol(f)+KB.GAP)});
  layout(b,f.id);
}

export function moveCards(b:Board,f:Item,col:unknown,ids:string[],implicit?:Set<string>){
  check(!f.host&&f.kb?.length&&f.members,'Выбери канбан.');
  const index=number(col,0,f.kb.length-1,true);
  const x=columns(f)[index].x;
  let y=f.y+f.h+1;
  for(const id of ids){
    const i=b.get(id);
    check(i?.type==='task'&&f.members.includes(id)&&!i.host,'Проверь, что задачи принадлежат выбранному канбану.');
    b.update(id,{x,y});
    y+=i.h+1;
  }
  layout(b,f.id,implicit);
}

// Explicit inclusive calendar dates are often easier to provide than offsets.
// Count UTC day numbers so daylight-saving changes do not shift a due date.
function dayNumber(value:unknown){
  const message='Проверь даты задачи на таймлайне.';
  check(typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value),message);
  const time=Date.parse(value);
  check(Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value,message);
  return time/86400000;
}

export function taskSpan(origin:string,row:Record<string,unknown>){
  const dates='start' in row||'finish' in row;
  check(!dates||!('day' in row||'days' in row));
  const first=dates?dayNumber(row.start):0;
  const day=number(dates?first-dayNumber(origin):row.day,0,730,true);
  const days=number(dates?dayNumber(row.finish)-first+1:row.days,1,365,true);
  return {day,days};
}

// Work in board days as the timeline does. The right edge is exclusive.
// Use the same object for a reschedule, including its metadata and links.
export function schedule(b:Board,f:Item,entries:unknown[],target:(ref:unknown)=>string){
  check(f.tl&&!f.host&&f.members,'Выбери таймлайн.');
  const step=dayOf(f),members=[...f.members],created:string[]=[],ids:string[]=[];
  let w=f.w,h=f.h,z=b.maxZ(),y=f.y+66;
  for(const id of members){
    const child=b.get(id);
    if(child) y=Math.max(y,child.y+child.h+16);
  }
  for(const v of entries){
    const row=object(v);
    check(Object.keys(row).every(k=>['day','days','start','finish','id','text'].includes(k))&&('id' in row)!==('text' in row));
    const {day,days}=taskSpan(dayKey(tlStart(f)),row);
    const box={x:f.x+TL_PAD+day*step,w:days*step};
    const id='id' in row?target(row.id):uid();
    check(!ids.includes(id));
    if('id' in row){
      const old=b.get(id);
      check(old?.type==='task'&&!old.host&&members.includes(id),'Задача должна быть на этом таймлайне.');
      const height=taskSize({...old,...box}).h;
      b.update(id,{...box,h:height});
      h=Math.max(h,old.y-f.y+height+28);
      y=Math.max(y,old.y+height+16);
    }else{
      const task:Item={...DEFAULTS.task,...box,id,type:'task',z:++z,ly:f.ly,y,text:label(row.text),color:'blue'};
      task.h=taskSize(task).h;
      b.add(task);
      members.push(id);
      created.push(id);
      y+=task.h+16;
      h=Math.max(h,y-f.y+12);
    }
    w=Math.max(w,TL_PAD*2+(day+days+1)*step);
    ids.push(id);
  }
  b.update(f.id,{members,w,h});
  return {ids,created};
}
