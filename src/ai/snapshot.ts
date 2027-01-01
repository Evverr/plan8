import {visibleItem,sourceOf,viewPolicy,styleParts} from './sourceFacts';
import {allOf,boardScope,type Access} from './boardScope';
import {nearbyObjects,nearbyRequest} from './nearby';
import {commandBudget,selectionBytes} from './limits';
import {activeSlide} from '../labs/presentation';
import {slideExamples} from './slideTemplates';
import {columnOf} from '../labs/kanban';
import {dayKey,dayOf,tlStart,TL_PAD} from '../canvas/timeline';
import {displayedMindFill,displayedMindStroke} from '../model/mind';
import type {Editor} from '../editor/editor';
import type {Item} from '../model/types';
import {calloutCard,family,lockedIds} from './family';
import {inkNodes,pointInRect} from '../canvas/geometry';
import {slot,assets} from './properties';
import {capabilities,itemKind} from './apply';
import {DOODLES} from '../canvas/doodles';
import {ICONS} from '../icons/icons';

const emojiNames:Record<string,string> = {
  "emoji-0": "улыбка",
  "emoji-1": "подмигивание",
  "emoji-2": "улыбка с зубами",
  "emoji-3": "сердце у рта",
  "emoji-4": "смех до слёз",
  "emoji-5": "удивление",
  "emoji-6": "грусть",
  "emoji-7": "тревога",
  "emoji-8": "плач",
  "emoji-9": "язык",
  "emoji-10": "подмигивание язык",
  "emoji-11": "очки",
  "emoji-12": "сомнение",
  "emoji-13": "нейтральный",
  "emoji-14": "румянец",
  "emoji-15": "смущение",
  "emoji-16": "злость",
  "emoji-17": "чертёнок",
  "emoji-18": "болеет",
  "emoji-19": "ладонь",
  "emoji-20": "какашка",
  "emoji-21": "бицепс",
  "emoji-22": "бомба",
  "emoji-23": "огонь",
  "emoji-24": "сердце",
  "emoji-25": "аплодисменты",
  "emoji-26": "стоп",
  "emoji-27": "лайк",
  "emoji-28": "дизлайк",
  "emoji-29": "влюблённый",
  "emoji-30": "сердечки",
  "emoji-31": "грустные глаза",
  "emoji-32": "умиление",
  "emoji-33": "спасибо",
  "emoji-34": "ок",
  "emoji-35": "рок",
  "emoji-36": "рок",
  "emoji-37": "привет",
  "emoji-38": "рукопожатие",
  "emoji-39": "скрещённые пальцы",
  "emoji-40": "клоун",
  "emoji-41": "вопрос",
  "emoji-42": "восклицание",
  "emoji-43": "лампочка",
  "emoji-44": "поцелуй",
  "emoji-45": "хохот",
  "emoji-46": "пот",
  "emoji-47": "закатил глаза",
  "emoji-48": "ухмылка",
  "emoji-49": "гримаса",
  "emoji-50": "спокойствие",
  "emoji-51": "слеза",
  "emoji-52": "вверх ногами",
  "emoji-53": "шок",
  "emoji-54": "разбитое сердце",
  "emoji-55": "праздник",
  "emoji-56": "искры",
  "emoji-57": "торт",
  "emoji-58": "кофе",
  "emoji-59": "круассан",
  "emoji-60": "сто",
  "emoji-61": "взрыв",
  "emoji-62": "молния",
  "emoji-63": "звезда",
  "emoji-64": "сияющая звезда",
  "emoji-65": "галочка",
  "emoji-66": "кот радость",
  "emoji-67": "кот улыбка",
  "emoji-68": "кот смех",
  "emoji-69": "кот любовь",
  "emoji-70": "кот довольный",
  "emoji-71": "кот шок",
  "emoji-72": "ракета",
  "emoji-73": "рост",
  "emoji-74": "не вижу",
  "emoji-75": "не слышу",
  "emoji-76": "не говорю",
  "emoji-77": "восторг",
  "emoji-78": "сон",
  "emoji-79": "крест",
  "emoji-80": "глаза"
};

// Send editable data only. Never serialize embedded files, image bytes or audio.
export function selectionSnapshot(ed:Editor,start:{x:number;y:number},end:{x:number;y:number},prompt:string,selection=ed.selection,access?:Access,refs?:Map<string,string>,reference?:string){
  const selected=selection.size>0;
  // Inactive slides and folded branches may belong to a selected object.
  // A hidden layer, however, must stay out of every path into the prompt.
  const hidden=ed.hiddenLayerIds?.()??new Set<string>();
  const shown=ed.shown().filter(i=>!hidden.has(i.id));
  const sources=new Map<string,string>();
  const roots=shown.filter(i=>selected?selection.has(i.id):
    i.x+i.w>=start.x&&i.y+i.h>=start.y&&i.x<=end.x&&i.y<=end.y);
  // On crowded boards keep exact named targets ahead of unrelated visible items.
  // Never add items from outside the viewport or change the user's selection.
  if(!selected&&roots.length>40){
    const question=prompt.toLowerCase();
    const named=new Set<string>();
    for(const item of roots){
      const label=item.text?.trim().toLowerCase();
      if(label&&label.length>=3&&question.includes(label)){
        named.add(item.id);
        if(item.tie) named.add(item.tie);
        if(item.host) named.add(item.host);
      }
    }
    roots.sort((a,b)=>Number(named.has(b.id))-Number(named.has(a.id)));
  }
  const pickedLinks=ed.board.linkList().filter(l=>selection.has(l.id)&&!hidden.has(l.from)&&!hidden.has(l.to));
  if(selection!==ed.selection && roots.length+pickedLinks.length!==selection.size)
    throw new Error('Выделение изменилось. Открой меню нужного объекта ещё раз.');
  if(selected&&!roots.length&&!pickedLinks.length)
    throw new Error('Выбери объекты на доске.');
  const annotations=new Map<string,Item>(),parts=new Map<string,Item>();
  const byId=new Map(shown.map(i=>[i.id,i]));
  const frames=selected&&/вынос[ок]|callouts?/iu.test(prompt)?roots.filter(i=>i.type==='frame'&&!i.inst):[];
  const marks:Item[]=[];
  for(const line of shown){
    const card=calloutCard(ed.board,line);
    if(!card||!byId.has(card.id)||!card.members!.every(id=>byId.has(id))) continue;
    annotations.set(line.id,byId.get(card.id)!);
    for(const id of [card.id,...card.members!]) parts.set(id,line);
    if(frames.some(f=>pointInRect(inkNodes(line)[1].p,f))) marks.push(line);
  }
  const visible=selected?family(ed.board,[...roots,...marks].map(i=>i.id))
    .filter(i=>!hidden.has(i.id)):roots;
  const locked=lockedIds(ed.board);
  // Only include relationships in the existing scope, never adjacent hidden content.
  const owners=new Map<string,Item>();
  const neighbors=selected&&roots.length?(reference?
    {sample:true,spatial:true,side:undefined,name:undefined}:nearbyRequest(prompt)):undefined;
  const focusedMarks=selected&&roots.every(i=>annotations.has(i.id)||parts.has(i.id))&&
    !/на (?:всей )?доске|whole board|on the board|вне выдел|outside the selection/i.test(prompt);
  const expanded=access&&!neighbors&&!focusedMarks?boardScope(shown,roots,visible,selected,prompt,access):undefined;
  // A callout has one editable identity, regardless of which part was selected.
  const logical=new Map<string,Item>();
  for(const i of expanded?.items??visible){
    const line=parts.get(i.id)??i;
    logical.set(line.id,line);
  }
  const viewportAll=!selected&&allOf.test(prompt.toLowerCase().replaceAll('ё','е'));
  const included=[...logical.values()].slice(0,selected||expanded?undefined:viewportAll?320:40);
  for(const owner of included){
    if(owner.kb||owner.tl||owner.slides?.length) for(const id of owner.members??[]) owners.set(id,owner);
  }
  // A selected card needs its actual column. Other customers' orders stay out
  // of the prompt. Only move_cards can use these parent IDs as destinations.
  const cardBoards:{id:string;stages:string[]}[]=[];
  if(access&&selected){
    const cards=new Set(roots.filter(i=>i.type==='task'&&!owners.has(i.id)).map(i=>i.id));
    if(cards.size) for(const owner of shown){
      if(!owner.kb||!owner.members?.some(id=>cards.has(id))) continue;
      cardBoards.push({id:owner.id,stages:owner.kb.map(s=>s.n)});
      for(const id of owner.members) if(cards.has(id)) owners.set(id,owner);
    }
  }
  const features=access&&{...access.features,cardBoards:cardBoards.length?cardBoards:undefined};
  // Keep selected IDs even for large tables. Reserve request space for history,
  // palette, asset names and the prompt. Leave the automatic viewport sample small.
  let remaining=selected||expanded||viewportAll?Math.min(selectionBytes-40000,Math.max(24000,included.length*650)):24000;
  const encoder=new TextEncoder();
  const bytes=(value:unknown)=>encoder.encode(JSON.stringify(value)).length;
  const detailed=selected&&roots.length<=4&&/оглавлен|допиш|раздел|документ|перепиш|абзац|дополни|редактир|исправ|главу|главы|contents|document|append|section|paragraph|содерж|перескаж|сократ|резюм|вывод|итог|переве|текст|прочти|прочита|выдели|собери|анализ|сравн|разбер|преврат|составь|по этому|из этого|из них|analy[sz]|summari|extract|translate|read|rewrite|turn .* into|compare/i.test(prompt);
  const inScope=new Map(included.map(i=>[i.id,i]));
  const items=included.map((raw,index)=>{
    const concealed=raw.members?.some(id=>hidden.has(id));
    const i=!concealed&&styleParts(ed.board,raw)?visibleItem(ed.board,raw):raw;
    const budget=Math.max(0,remaining-340*(included.length-index-1));
    const item=describe(i,locked.has(i.id),selection.has(i.id),owners.get(i.id),selected?undefined:40);
    if(hidden.size){
      if(item.members) item.members=item.members.filter(id=>!hidden.has(id));
      for(const key of ['host','parent','tie','container','inst'] as const){
        const id=item[key];
        if(id&&hidden.has(id)) item[key]=undefined;
      }
    }
    const relation=sourceOf(ed.board,raw,byId);
    if(relation&&(item.selected||inScope.has(relation.source.id)||annotations.has(i.id)&&selected)&&!relation.source.members?.some(id=>hidden.has(id))){
      const source=visibleItem(ed.board,relation.source);
      const reference={relation:relation.relation,kind:itemKind(source),color:source.color,
        id:inScope.has(source.id)?source.id:undefined,st:source.st,done:source.done,due:source.due};
      if(bytes(reference)+bytes(item)+20<=budget){
        Object.assign(item,{source:reference});
        if(relation.relation==='pointsTo') sources.set(i.id,source.id);
      }
    }
    const card=annotations.get(i.id);
    if(card){
      const label=card.members!.map(id=>byId.get(id)!).find(p=>p.type==='text');
      const tip=inkNodes(i)[1].p;
      item.selected||=[card.id,...card.members!].some(id=>selection.has(id));
      item.text=label?.text?.slice(0,500);
      item.truncated=(label?.text?.length??0)>500;
      Object.assign(item,{tip:[tip.x,tip.y],cardAt:[card.x,card.y],cardSize:[card.w,card.h]});
    }
    if(i.slides?.length){
      item.activeSlide=i.slides.indexOf(activeSlide(ed.board,i))+1;
      const examples=slideExamples(i,inScope);
      if(bytes(examples)<budget/2) item.slideExamples=examples;
    }
    if(i.type==='mind'){
      item.color=displayedMindFill(i,id=>ed.board.get(id));
      item.sc=displayedMindStroke(i,id=>ed.board.get(id));
    }
    if(i.chart){
      const {labels,series,unavailable}=i.chart;
      // Only the data rendered by this chart, with no source IDs or unrelated columns.
      if(!unavailable){
        const data={labels:labels.slice(0,60),series:series.map(s=>({name:s.name,unit:s.unit,values:s.values.slice(0,60)}))};
        if(bytes(item)+bytes(data)+20<=budget) Object.assign(item,{chartData:data});
        else item.truncated=true;
        if(labels.length>60) item.truncated=true;
      }else Object.assign(item,{chartUnavailable:true});
    }
    if(access&&selection.has(i.id)&&i.type==='task'&&i.subs?.length){
      const full={...item,subs:i.subs.map(({t,done})=>({t,done})),truncated:(i.text?.length??0)>500||(i.desc?.length??0)>250};
      if(bytes(full)<=budget) Object.assign(item,full);
      else item.truncated=true;
    }
    const revise=access&&i.type==='page'&&roots.length<=4&&/добав|встав|начал|конец|сохран|удал|убери|append|insert|keep|remove/i.test(prompt);
    if((detailed||revise)&&selection.has(i.id)&&i.text&&i.text.length>500){
      const original=item.text;
      item.text=i.text.slice(0,8000);
      if(bytes(item)>budget) item.text=original;
      else if(item.text.length===i.text.length&&!i.cells&&!i.subs&&(i.desc?.length??0)<=250) item.truncated=false;
    }
    if(bytes(item)>budget){
      item.truncated=true;
      item.cells=undefined;
      item.subs=undefined;
      item.latex=undefined;
      item.text=item.text?.slice(0,80);
      item.desc=undefined;
    }
    remaining-=bytes(item);
    return item;
  });
  const ids=new Set(items.map(i=>i.id));
  const relevant=ed.board.linkList().filter(l=>!selection.has(l.id)&&ids.has(l.from)&&ids.has(l.to));
  const links=(selected||expanded?[...pickedLinks,...(expanded?relevant.slice(0,200):relevant)]:relevant.slice(0,60)).map(({id,from,to,style,color,lo,lw,dash,dashLength,dashGap,heads,startTip,endTip,tipScale,noGaps})=>
    ({id,from,to,style,color,lo,lw,dash,dashLength,dashGap,heads,startTip,endTip,tipScale,noGaps,selected:selection.has(id)}));
  const needs=(kind:string)=>items.some(i=>i.replace===kind);
  const words=prompt.toLowerCase().match(/[а-яёa-z0-9-]{3,}/g)??[];
  // Include the catalogue on empty boards too, but avoid matching «кот» in «который».
  const wantsEmoji=needs('emoji')||/эмод|смайл|лайк|реакци|карточ|emoji|smile|reaction|card|thumbs/i.test(prompt);
  // Catalogue captions include ordinary words such as "В работе" and "Готово".
  const picture=/дудл|doodle|наклейк|капибар|котик|capybara|kitten|картинк|рисунк|иллюстрац|picture|illustration/i.test(prompt);
  const wantsDoodles=needs('doodle')||picture||(!access&&/стикер|sticker/i.test(prompt))
    || words.some(word=>/^кот(а|у|ом|е|ы|ов|ам|ами|ах)?$/.test(word))
    || ((!access||/^(?:добавь|вставь|поставь|закинь|нарисуй|add|insert) /i.test(prompt))&&
      DOODLES.some(d=>prompt.toLowerCase().includes(d.name.toLowerCase())));
  const icons=(needs('icon')||/икон|значок|icon/i.test(prompt))?ICONS.map(i=>({id:i.id,name:i.ru,score:words.reduce((n,w)=>
    n+([i.id,i.ru,i.en].join(' ').toLowerCase().includes(w.slice(0,5))?1:0),0)}))
    .sort((a,b)=>b.score-a.score).slice(0,32).map(i=>[i.id,i.name]):undefined;
  // Nearby material is opt-in and read-only. Never include its IDs in the edit scope.
  const nearby=neighbors?nearbyObjects(ed.board,shown,roots,new Set(inScope.keys()),start,end,prompt,neighbors,refs,hidden,reference):undefined;
  if(reference&&(!nearby?.length||family(ed.board,[reference]).some(i=>hidden.has(i.id)||inScope.has(i.id))))
    throw new Error('Образец недоступен или входит в выделение. Выберите другой образец.');
  const result={selected,capabilities,nearby,
    coverage:{included:items.length,selected:items.filter(i=>i.selected).length,maxCallouts:commandBudget},
    scope:expanded?.scope??(selected?'selection':'viewport'),
    expanded:expanded?true:undefined,features,createdIds:expanded?.createdIds,missingCreated:expanded?.missingCreated,
    partial:(expanded?.partial??(logical.size>items.length))||pickedLinks.length+relevant.length>links.length,items,links,
    choices:{emoji:wantsEmoji?assets.emoji.map(id=>[id,emojiNames[id]??id]):undefined,icon:icons,doodle:wantsDoodles?DOODLES.map(i=>[i.id,i.name]):undefined}};
  viewPolicy.set(result,{hidden,sources});
  return result;
}

function describe(i:Item,locked:boolean,selected:boolean,owner?:Item,memberLimit?:number){
  const step=owner?.tl?dayOf(owner):undefined;
  const day=step&&owner?Math.floor((i.x-owner.x-TL_PAD+.5)/step):undefined;
  const days=step&&owner&&day!==undefined?Math.max(1,Math.ceil((i.x+i.w-owner.x-TL_PAD-.5)/step)-day):undefined;
  const {id,type,x,y,w,h,z,text,color,parent,kb,tl,tie,cells,cols,st,code,sc,tc,fs,shape,fc,host,inst,comp,
    emoji,icon,doodle,gp,fo,so,sw,rot,rad,fw,fi,fu,fx,ta,va,ff,mk,to,mo,inkDash,dashLength,dashGap,inkHeads,frameContrast,desc,due,subs}=i;
  return {id,type,selected,kind:itemKind(i),container:owner?.id,
    column:owner?.kb?columnOf(owner,i.x+i.w/2):undefined,day,days,
    taskStart:owner&&day!==undefined?dayKey(tlStart(owner),day):undefined,
    taskFinish:owner&&day!==undefined&&days?dayKey(tlStart(owner),day+days-1):undefined,
    slideCount:i.slides?.length,activeSlide:undefined as number|undefined,
    slideExamples:undefined as ReturnType<typeof slideExamples>|undefined,
    slide:owner?.slides?.length?Math.max(0,owner.slides.indexOf(i.slideId??''))+1:undefined,
    slidePlayback:i.slidePlayback,slideEffect:i.slideEffect,slideSpeed:i.slideSpeed,
    chart:i.chart?.kind,textPaddingX:i.textPaddingX,textPaddingY:i.textPaddingY,
    shapeAngle:i.shapeAngle,rayDepth:i.rayDepth,waveHeight:i.waveHeight,
    rowCount:i.rows?.length,latex:i.formula?.latex,
    richText:i.rs?.length||i.links?.length?true:undefined,embedded:i.rs?.some(r=>r.o)||undefined,
    editable:!locked,locked,host,inst,comp,group:gp,replace:slot(i),emoji,icon,doodle,
    code,dfs:i.dfs,stagesWithColors:kb?.slice(0,8),columnWidths:cols?.slice(0,30),rowHeights:i.rows?.slice(0,30),
    ntag:i.ntag,nck:i.nck,tsb:i.tsb,tpp:i.tpp,tdu:i.tdu,tbtn:i.tbtn,nd:i.nd,hideMindColors:i.hideMindColors,
    members:i.members?.slice(0,memberLimit),corners:i.corners,shadow:i.shadow,shadowColor:i.shadowColor,shadowOpacity:i.shadowOpacity,
    shadowX:i.shadowX,shadowY:i.shadowY,shadowBlur:i.shadowBlur,sc,tc,fs,shape,fo,so,sw,rot,rad,fw,fi,fu,fx,ta,va,ff,mk,to,mo,inkDash,dashLength,dashGap,inkHeads,frameContrast,
    truncated:(text?.length??0)>500||(desc?.length??0)>250||(cells?.length??0)>60||cells?.slice(0,60).some(c=>c.length>100)||(subs?.length??0)>12||subs?.some(s=>s.t.length>100)===true,
    x,y,w,h,z,text:text?.slice(0,500),desc:desc?.slice(0,250),due,subs:subs?.slice(0,12).map(s=>({t:s.t.slice(0,100),done:s.done})),
    color:type==='mind'?fc??color:color,parent,st:st??(type==='task'&&i.done?'done':undefined),tie,stages:kb?.map(s=>s.n),start:tl,columns:cols?.length,
    cells:cells?.slice(0,60).map(c=>c.slice(0,100))};
}
