import {commandBudget} from './limits';
import {taskSpan} from './structures';
import {descendants,mindRoot,tidyBranches} from '../model/mind';
import {moveMindInserts} from '../labs/linkJoint';
import {mindSize} from '../canvas/text';
import {Board} from '../model/board';
import {DEFAULTS,FILLS,kanbanLane,uid,type Item} from '../model/types';
import {tableLook} from '../model/table';
import {currentLocale,interfaceText} from '../i18n/english';
import {labOn} from '../labs/labs';
import {chartColumns,chartKinds,funnelWarning,initialColumns,makeChart,pieAllowed,radarWarning,type ChartKind} from '../labs/tableChart';
import {columns,kanbanLayout,kanbanSize,stageOrder,STAGE_COLORS} from '../labs/kanban';
import {HEADER_W,headerHeight,tiedAt} from '../labs/header';
import {DAY,TL_PAD,dayKey} from '../canvas/timeline';
import {taskSize} from '../canvas/task';
import {boundsOf,type Point,type Rect} from '../canvas/geometry';
import {answer} from '../../server/mcp';

function valid(ok:unknown,why='Проверь структуру разделов.'):asserts ok {
  if(!ok) throw new Error(why);
}
function label(v:unknown,max=160) {
  valid(typeof v==='string' && !!v.trim() && v.length<=max,'Нужен непустой текст до '+max+' символов.');
  return v.trim();
}
function integer(n:unknown,min:number,max:number) {
  valid(typeof n==='number' && Number.isInteger(n) && n>=min && n<=max);
  return n;
}
function array(v:unknown,min=1,max=commandBudget):unknown[] {
  valid(Array.isArray(v) && v.length>=min && v.length<=max);
  return v;
}
function record(v:unknown,keys:string) {
  valid(v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).every(k=>keys.split(' ').includes(k)));
  return v as Record<string,unknown>;
}
function color(v:unknown,fallback:string) {
  if(v===undefined) return fallback;
  valid(typeof v==='string' && (Object.hasOwn(FILLS,v)||/^#[a-f0-9]{6}$/i.test(v)));
  return v;
}
function date(s:unknown) {
  valid(typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && dayKey(new Date(s+'T12:00:00'))===s,'Проверь дату начала таймлайна.');
  return s;
}
const sum=(ns:number[])=>ns.reduce((a,b)=>a+b,0);


export function appendCards(b:Board,f:Item,column:unknown,tasks:unknown[]) {
  valid(f.kb?.length && f.members,'Выбери канбан.');
  const i=integer(column,0,f.kb.length-1), lane=columns(f)[i], tint=f.kb[i].c;
  const members=[...f.members];
  let z=b.maxZ();
  const ids=tasks.map((v,j)=>{
    const t={...DEFAULTS.task,id:uid(),type:'task',text:label(v),color:tint,nck:true,
      x:lane.x,y:f.y+f.h+100+j*100,w:kanbanLane(f),ly:f.ly,z:++z} as Item;
    b.add({...t,h:taskSize(t).h});
    members.push(t.id);
    return t.id;
  });
  b.update(f.id,{members});
  kanbanLayout(b,b.get(f.id)!,b.list()).forEach((patch,id)=>b.update(id,patch));
  return ids;
}

// Measure the completed tree before laying it out. Resizing around centres
// preserves the side of each branch even for long labels.
function layoutMap(b:Board,root:Item,items:Item[],locked:ReadonlySet<string>=new Set()){
  const measured=items.map(i=>{
    if(typeof document==='undefined'||locked.has(i.id)) return i;
    const {w,h}=mindSize(i);
    return {...i,w,h,x:Math.round(i.x+(i.w-w)/2),y:Math.round(i.y+(i.h-h)/2)};
  });
  const moves=tidyBranches(root.id,measured);
  for(const item of measured){
    const old=b.get(item.id)!;
    if(locked.has(item.id)){moves.delete(item.id);continue;}
    const {x,y}=moves.get(item.id)??item;
    if(x!==old.x||y!==old.y) moves.set(item.id,{x,y});
    if(item.w!==old.w||item.h!==old.h) b.update(item.id,{w:item.w,h:item.h});
  }
  moveMindInserts({board:b},moves);
  for(const [id,pos] of moves) if(!locked.has(id)) b.update(id,pos);
  if(root.mhand&&!locked.has(root.id)) b.update(root.id,{mhand:undefined});
}

// Called once after the complete AI edit, also when a removed branch
// is no longer present in the draft. Do not touch other maps.
export function tidyEditedMaps(b:Board,before:Board,changed:ReadonlySet<string>,locked:ReadonlySet<string>){
  const roots=new Set<string>();
  for(const id of changed){
    const from=b.get(id)?b:before;
    const item=from.get(id);
    if(item?.type!=='mind'||item.host) continue;
    const root=mindRoot(item,key=>from.get(key));
    if(before.get(root.id)&&b.get(root.id)?.type==='mind') roots.add(root.id);
  }
  if(!roots.size) return;
  const all=b.list();
  for(const id of roots){
    const root=b.get(id)!;
    const members=descendants([id],all).map(key=>b.get(key)!);
    layoutMap(b,root,[root,...members],locked);
  }
}

export function tableGraph(table:Item,kind:unknown){
  valid(labOn('tableChart')&&chartKinds.some(([k])=>k===kind));
  const columns=chartColumns(table),choice=initialColumns(columns);
  const english=currentLocale()==='en';
  valid(choice,english?'A chart needs labels and numeric values.':'Для графика нужны подписи и числовые значения.');
  const chart=makeChart(table,kind as ChartKind,choice.category,choice.series);
  valid(chart);
  return checkedChart(chart);
}

export function changeChart(b:Board,item:Item,kind:unknown){
  valid(item.type==='chart'&&item.chart&&!item.chart.unavailable&&labOn('tableChart')&&chartKinds.some(([k])=>k===kind));
  b.update(item.id,{chart:checkedChart({...item.chart,kind:kind as ChartKind})});
}

function checkedChart(chart:NonNullable<Item['chart']>){
  const {kind}=chart,english=currentLocale()==='en';
  if(kind==='pie') valid(chart.series.length===1&&pieAllowed(chart.series[0].values),
    english?'A pie chart needs one series of nonnegative numbers.':'Для круговой диаграммы нужен один ряд неотрицательных чисел.');
  if(kind==='funnel') valid(chart.series.length===1,
    english?'A funnel needs a single series.':'Для воронки нужен один ряд данных.');
  if(kind==='radar'||kind==='funnel'){
    const warning=kind==='radar'?radarWarning(chart):funnelWarning(chart);
    if(warning) throw new Error(interfaceText(warning));
  }
  return chart;
}

// Build each section independently so native mind layout cannot move an existing branch.
function section(raw:unknown):Item[] {
  const b=new Board();
  function add(type:Item['type'],patch:Partial<Item>) {
    const it={...DEFAULTS[type],type,id:uid(),z:b.maxZ()+1,x:0,y:0,...patch} as Item;
    b.add(it);
    return it;
  }
  function title(item:Item,text:string,icon:string,tint:string) {
    const h=add('rect',{hd:true,tie:item.id,text,icon,color:tint,sc:'none',w:HEADER_W});
    h.h=headerHeight(h);
    b.update(h.id,{h:h.h,...tiedAt(h,item)});
  }
  try {
    const {kind,title:name}=record(raw,'kind title nodes columns start tasks rows text chart showTable');
    const heading=label(name,90);
    switch(kind) {
      case 'mind': {
        const a=record(raw,'kind title nodes');
        let branches=0;
        const nodes:Record<string,unknown>[]=[{key:'n0',text:heading,x:0,y:0}];
        for(const v of array(a.nodes,1,commandBudget-1)) {
          const n=record(v,'text parent side');
          const parent=integer(n.parent??0,0,nodes.length-1);
          const side=n.side??(parent ? undefined : (++branches%2?'right':'left'));
          valid(side===undefined || ['left','right','up','down'].includes(String(side)));
          nodes.push({key:'n'+nodes.length,parent:'n'+parent,text:label(n.text,100),side});
        }
        const result=answer({id:1,method:'tools/call',params:{name:'add_mind_nodes',arguments:{board:'local',nodes}}},(_,fn)=>fn(b));
        valid(result && b.list().length===nodes.length);
        layoutMap(b,b.list().find(i=>!i.parent)!,b.list());
        break;
      }
      case 'chart':
      case 'table': {
        const a=record(raw,kind==='chart'?'kind title rows chart showTable':'kind title rows');
        const rows=array(a.rows,1,30).map(r=>array(r,1,12).map(c=>{
          valid(typeof c==='string'||typeof c==='number');
          valid(String(c).length<=500);
          return String(c);
        }));
        valid(rows.every(r=>r.length===rows[0].length),'Выровняй число ячеек в строках.');
        const cols=rows[0].map((_,i)=>Math.max(132,Math.min(320,24+9*Math.max(...rows.map(r=>r[i].length)))));
        const heights=rows.map(r=>Math.max(44,...r.map((s,i)=>20+21*sum(s.split('\n').map(line=>Math.max(1,Math.ceil(line.length*9/(cols[i]-24))))))));
        const t=add('table',{...tableLook(cols.length),cols,rows:heights,cells:rows.flat(),w:sum(cols),h:sum(heights)});
        if(kind==='chart'){
          valid(a.showTable===undefined||typeof a.showTable==='boolean');
          const chart=tableGraph(t,a.chart);
          if(!a.showTable){
            delete chart.source;
            b.remove([t.id]);
          }
          const graph=add('chart',{chart,x:a.showTable?t.w+80:0,y:a.showTable?(t.h-DEFAULTS.chart.h)/2:0});
          title(graph,heading,'none','ink');
        }else title(t,heading,'none','ink');
        break;
      }
      case 'document': {
        const a=record(raw,'kind title text');
        const page=add('page',{text:label(a.text,1800)});
        title(page,heading,'none','ink');
        break;
      }
      case 'kanban': {
        const a=record(raw,'kind title columns');
        const stages=array(a.columns,1,8).map(v=>record(v,'title color tasks'));
        const kb=stages.map((s,i)=>{
          const fallback=stageOrder[i%stageOrder.length];
          const requested=color(s.color,fallback);
          const c=requested==='gray'||requested==='graphite' ? fallback : requested;
          valid(STAGE_COLORS.includes(c),'Выбери цвет колонки из палитры канбана.');
          return {n:label(s.title,42),c};
        });
        const f=add('frame',{color:undefined,sc:undefined,so:undefined,...kanbanSize(kb.length),kb,text:heading,members:[]});
        const cards=stages.map(s=>array(s.tasks??[],0));
        valid(sum(cards.map(c=>c.length))<=commandBudget-2);
        cards.forEach((tasks,i)=>appendCards(b,b.get(f.id)!,i,tasks));
        title(b.get(f.id)!,heading,'kanban','blue');
        break;
      }
      case 'timeline': {
        const a=record(raw,'kind title start tasks'),start=date(a.start);
        const tasks=array(a.tasks??[],0,commandBudget-2).map(v=>{
          const t=record(v,'text day days start finish color');
          return {text:label(t.text),...taskSpan(start,t),color:color(t.color,'blue')};
        });
        const end=Math.max(0,...tasks.map(t=>t.day+t.days));
        const ts=Math.min(6,...tasks.map(t=>t.days>=10?1:t.days>=5?2:t.days>=3?4:6));
        const step=DAY*ts;
        const f=add('frame',{color:undefined,sc:undefined,so:undefined,tl:start,ts,text:heading,w:2*TL_PAD+step*Math.max(7,end+1),members:[]});
        let y=66;
        const members=tasks.map(t=>{
          const card=add('task',{text:t.text,color:t.color,x:TL_PAD+t.day*step,y,w:t.days*step});
          const h=taskSize(card).h;
          b.update(card.id,{h}); y+=h+16;
          return card.id;
        });
        b.update(f.id,{members,h:Math.max(240,y+12)});
        title(f,heading,'timeline','green');
        break;
      }
      default: throw new Error('Этот раздел пока нельзя создать через AI.');
    }
    return b.list();
  } finally { b.doc.destroy(); }
}

export function addBlocks(b:Board,raw:unknown,center:Point,layer:string|undefined,budget:number) {
  const parts=array(raw,1,8).map(section);
  const count=sum(parts.map(p=>p.length));
  valid(count<=budget,'Слишком много объектов. Раздели запрос на две части.');
  const boxes=parts.map(p=>boundsOf(p)!);
  const gap=96, width=Math.max(...boxes.map(r=>r.w),Math.min(2400,Math.sqrt(sum(boxes.map(r=>r.w*r.h))*1.65)));
  let x=0,y=0,row=0;
  const offsets=boxes.map(r=>{
    if(x && x+r.w>width){x=0;y+=row+gap;row=0;}
    const at={x:x-r.x,y:y-r.y};
    x+=r.w+gap;row=Math.max(row,r.h);
    return at;
  });
  const items=parts.flatMap((part,i)=>part.map(it=>({...it,x:it.x+offsets[i].x,y:it.y+offsets[i].y})));
  const size=boundsOf(items)!;
  const left=Math.round(center.x-size.w/2);
  let top=Math.round(center.y-size.h/2);
  const occupied:Rect[]=b.list().map(i=>boundsOf([i])!).sort((a,b)=>a.y-b.y);
  for(const r of occupied) {
    if(left<r.x+r.w+gap && left+size.w+gap>r.x && top<r.y+r.h+gap && top+size.h+gap>r.y)
      top=Math.ceil(r.y+r.h+gap);
  }
  let z=b.maxZ();
  for(const it of items) {
    const settings=it.type==='mind'&&!it.parent ? b.mindDefaults() : {};
    b.add({...it,...settings,x:it.x+left-size.x,y:it.y+top-size.y,ly:layer,z:++z});
  }
  for(const it of items) if(it.chart?.source) b.addLink({id:uid(),from:it.chart.source,to:it.id,fromSide:'right',toSide:'left',style:'elbow'});
  return {count,ids:items.map(i=>i.id)};
}
