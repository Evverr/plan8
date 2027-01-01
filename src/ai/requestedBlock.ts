import type {ask} from './session';
import {correctedReference,referenceName,titleKey} from './referenceNames';

type Reply=Awaited<ReturnType<typeof ask>>;
type Kind='document'|'mind';

// Only direct requests for one new native block. Never infer a restriction
// from a selection, a past message, or an object mentioned as source material.
const create=/^(?:создай|сделай|составь|подготовь|построй|собери|напиши|нарисуй|добавь|сгенерируй|нужен|нужна|хочу|create|make|build|draw|draft|write|add|generate|i need|i want) /;
const modifiers=/^(?:(?:мне|только|один|одну|новый|новую|me|just|only|a|an|one|new) )+/;
const target=/^(документ|document|майнд[ -]?карту|ментальную карту|интеллект[ -]?карту|карту|mind[ -]?map)(?=$|[ :])/;
const compound=/[,;.!?\n+&]|(?:^| )(?:и|или|а также|плюс|затем|потом|еще|также|отдельно|and|or|plus|also|then|along with)(?: |$)/;

export function requestedBlock(prompt:unknown):Kind|undefined{
  if(typeof prompt!=='string') return;
  const text=prompt.toLowerCase().replaceAll('ё','е').replace(/[‑–]/g,'-')
    .replace(/«[^»]*»|"[^"]*"|“[^”]*”/g,'«…»').trim().replace(/[.!]+$/,'')
    .replace(/[ \t]+/g,' ').replace(/^(?:пожалуйста|теперь|давай|please|now),? /,'')
    .replace(/,? (?:пожалуйста|please),?(?= |$)/g,'');
  const prefix=create.exec(text)?.[0];
  if(!prefix) return;
  const subject=text.slice(prefix.length).replace(modifiers,'');
  const name=target.exec(subject)?.[1];
  if(!name) return;
  const tail=subject.slice(name.length).trim();
  const kind=name==='документ'||name==='document'?'document':'mind';
  if(!tail) return kind;
  // Leave edits ("сделай карту синей") and multi-output requests intact.
  if(compound.test(tail)) return;
  if(/^(?:«…»|:|на холсте|на доске|про |для |по |из |на тему |на основе |без |о |об |about |on |for |from |without |called |titled )/.test(tail)) return kind;
  const detail=kind==='document'?/^(?:раздел|глав|абзац|заголов|section|chapter|paragraph|heading)/:
    /^(?:ветк|ветв|узл|branch|node|level)/;
  if(/^(?:с|со|with) /.test(tail)&&tail.split(' ').some(word=>detail.test(word))) return kind;
}

// Only unambiguous single-output requests. "Plan a presentation", "put
// a chart on a slide" and multi-output requests keep their usual paths.
export function slideRequest(prompt:unknown){
  if(typeof prompt!=='string') return;
  const q=prompt.toLowerCase().replaceAll('ё','е').trim().replace(/\s+/g,' ')
    .replace(/^(?:теперь|давай|пожалуйста|please|now),? /,'');
  if(/(?:^| )(?:отдельно|рядом|отдельн[а-я]*|separate|separately|alongside)(?: |$)/.test(q)||
    /(?:[.,;]| и | and )\s*(?:создай|добавь|сделай|нарисуй|create|make|add|draw) /.test(q)) return;
  // Keep conjuncts that request another deliverable, even without a repeated verb.
  // Conjunctions in a title or a topic ("coffee and tea") still describe one deck.
  const outside=q.replace(/«[^»]*»|"[^"]*"|“[^”]*”/g,'');
  if(/(?: и | а также | плюс | and | plus |[+,;]\s*)(?:(?:еще|одну?|один|несколько|новую|новый|также|a|an|another|some|\d+) ){0,3}(?:таблиц[уы]|документ[аы]?|стикер[а-я]*|заметк[уи]|карточк[уи]|(?:майнд[ -]?)?карт[уы]|график[аи]?|диаграмм[уы]|канбан|фрейм[ыа]?|выноск[уи]|список|таймлайн|tables?|documents?|stick(?:y|ies)|notes?|cards?|mind[ -]?maps?|charts?|diagrams?|frames?|callouts?|checklists?|timelines?)(?:$|[ .,!?:])/u.test(outside)) return;
  const prefix=create.exec(q)?.[0]??/^(?:вставь|дополни|добавить|append|insert) /.exec(q)?.[0];
  if(!prefix) return;
  const subject=q.slice(prefix.length).replace(modifiers,'');
  const deck=/^(?:презентаци[юя]|презу|presentation|slide deck|slideshow|deck)(?=$|[ .,!?:])/.exec(subject);
  if(deck){
    const tail=subject.slice(deck[0].length).trim();
    if(/^(?:дополни|append)/.test(prefix)) return;
    if(!tail||/^(?:[.!?:«"]|про |о |об |по |в стиле |как |на основе |на тему |на \d+ |для |из |с |со |about |on |for |from |with |of |in the style |like |using )/.test(tail))
      return 'new';
    return;
  }
  const count=/^(?:(?:еще|мне|another|more|нов[а-я]+|new|\d+|один|два|три|четыре|пять|шесть|семь|восемь|девять|десять|пару|несколько|one|two|three|four|five|six|some) )+/;
  const target=subject.replace(/^в (?:(?:эту |выбранную )?презентацию|нее) /,'').replace(count,'');
  if(/^(?:слайд(?:а|ов|ы)?|slides?)(?:$|[ .,!?:])/.test(target)&&!/(?: и | and )(?:таблицу|документ|стикер|карту|a table|a document|a sticky)(?: |$)/.test(target))
    return /^(?:добав|встав|дополни|append|insert|add)/.test(prefix)?'append':'slides';
}

type Candidate={id:string;kind:string;selected:boolean;activeSlide?:number;text?:string};
type Neighbor={ref:string;kind:string;side:string;distance:number;text?:string;activeSlide?:number;byName?:boolean};

export function asksForSample(prompt:string){
  return !/(?:без (?:образц|шаблон)|не (?:бери|используй|копируй)|without (?:a )?template)/i.test(prompt)&&
    /образц|образец|эталон|референс|по (?:шаблон|примеру)|как (?:на |у |в |эт|здесь|тут|сосед|справа|слева)|в стиле (?:эт|выдел|слайд|сосед|шаблон|[«"“])|(?:возьми|бери).{0,32}(?:стил|шрифт|оформлен|дизайн|отсюда)|череду[йя]|use .{0,32}(?:example|reference|style)|template|like (?:this|these|slide|the )|match (?:the |this )?(?:style|slide)|same (?:style|layout)/i.test(prompt);
}

export function restyleRequest(prompt:string){
  const q=prompt.trim().toLowerCase().replace(/^(?:теперь|давай|пожалуйста|please|now),? /,'');
  return /^(?:переоформ|оформи|перенеси (?:оформлен|стил)|примени |возьми (?:оформлен|стил)|сделай (?:эту|выделенную|готовую|существующую|как )|restyle|apply |copy the style|make (?:this|the selected))/.test(q)&&
    /образц|образец|как |стил|оформлен|шаблон|референс|template|style|like |match /i.test(q)&&
    !/(?:добавь|создай|новую презентац|new (?:deck|presentation)|add slides)/i.test(q);
}

function named(prompt:string,i:{text?:string}){
  const label=i.text?.trim().toLowerCase();
  return !!label&&label.length>=3&&prompt.toLowerCase().includes(label);
}
function clarify(english:boolean):Reply{
  return {actions:[],message:english?'Which object should I use as the reference? Specify its name or position.':
    'Какой объект взять за образец? Уточните название или расположение.'};
}

// A complete, unqualified request to copy a known style needs no generation.
// Use the same validated commands and undo step as a provider reply.
export function namedStyleRequest(prompt:string,english:boolean,items:Candidate[],nearby?:Neighbor[],explicit=false):Reply|undefined{
  const name=referenceName(prompt);
  const direct=explicit&&/^(?:(?:перенеси|скопируй|примени|возьми) (?:стиль|оформление)(?: (?:с|у|из) образца)?|(?:оформи|сделай) (?:по образцу|как (?:у )?образец)|(?:use|apply|copy|match) (?:the )?(?:reference )?style)[.!]?$/iu.test(prompt.trim());
  if(!nearby||(!direct&&(explicit||!name?.simple))) return;
  const roots=items.filter(i=>i.selected);
  if(roots.length!==1) return;
  const target=roots[0],deck=target.kind==='presentation';
  const sources=nearby.filter(i=>(direct||i.byName)&&(!deck||i.kind==='presentation'));
  if(sources.length>1) return {actions:[],message:english?
    'Several objects have that name. Which one should I use as the reference?':
    'У нескольких объектов такое название. Какой взять за образец?'};
  if(!sources.length){
    if(direct) return clarify(english);
    if(nearby.length) return;
    return {actions:[],message:english?'I couldn’t find that reference on this board. What is its exact name?':
      'На этой доске не нашёл образец с таким названием. Как он называется точно?'};
  }
  const source=sources[0].ref;
  const action=deck?{op:'restyle_slides',id:target.id,template:{id:source}}:
    {op:'apply',action:'style',source,ids:[target.id]};
  return {actions:[action],message:english?'Applied the reference style.':'Оформление перенесено.'};
}

// Only a short answer to a reference question in this same selection may reuse
// the previous request. The caller always takes a fresh snapshot of the board.
export function referenceAnswer(original:string,answer:string){
  const text=answer.trim();
  const corrected=correctedReference(original,text);
  if(corrected) return corrected;
  if(!/^(?:(?:тот|та|ту|те|которая|который|the one|on the)[, ]+)*(?:справа|слева|снизу|сверху|выше|ниже|ближайш[а-я]*|перв[а-я]*|втор[а-я]*|трет[а-я]*|left|right|above|below|closest|nearest|first|second|third|[«"“][^»"”]{1,80}[»"”])[.!]?$/i.test(text)) return;
  return original+'\n'+text;
}

// Even a provider that guesses a plausible ref must not silently choose between
// several indistinguishable examples. References expire with each snapshot.
function ambiguous(prompt:string,nearby:Neighbor[],ref:unknown){
  if(ref===undefined) return false;
  const source=nearby.find(i=>i.ref===ref);
  const matches=nearby.filter(i=>i.byName);
  if(matches.length) return matches.length!==1||matches[0]!==source;
  if(!source) return typeof ref==='string'&&ref.startsWith('near:');
  const peers=nearby.filter(i=>i.kind===source.kind);
  const names=peers.filter(i=>named(prompt,i));
  if(names.length===1) return names[0]!==source;
  if(/ближайш|поближе|nearest|closest/i.test(prompt))
    return peers.some(i=>i!==source&&i.distance<=source.distance);
  return peers.length>1&&!/перв|втор|трет|верхн|нижн|дальн|first|second|third|top|bottom|farthest/i.test(prompt);
}

function referenceReply(prompt:string,reply:Reply,english:boolean,items:Candidate[],nearby:Neighbor[]){
  const roots=items.filter(i=>i.selected);
  const decks=roots.filter(i=>i.kind==='presentation');
  const command=reply.actions[0] as {op?:string;id?:unknown;template?:{id?:unknown};action?:string;source?:unknown};
  const existing=decks.length&&roots.length===decks.length&&restyleRequest(prompt)&&
    (asksForSample(prompt)||/сосед|шаблон|справа|слева|nearby|adjacent|like the/i.test(prompt));
  if(existing||command?.op==='restyle_slides'){
    if(reply.actions.length!==1||command?.op!=='restyle_slides') return clarify(english);
    if(roots.length&&!decks.some(i=>i.id===command.id)) return clarify(english);
    const ref=command.template?.id;
    if(!ref||ref===command.id||ambiguous(prompt,nearby,ref)) return clarify(english);
    const sources=[...items.filter(i=>i.kind==='presentation'),...nearby.filter(i=>i.kind==='presentation').map(i=>({...i,id:i.ref}))];
    if(!sources.some(i=>i.id===ref)) return clarify(english);
    // The order of a multi-selection is not evidence of which deck is the
    // reference. Respect a source named explicitly in either language.
    const from=/(?:из|с|у|в стиле|по образцу|from|like|in the style of)\s+(?:(?:презентаци[ия]|шаблона|the|presentation|template)\s+)*[«"“]([^»"”]+)[»"”]/i.exec(prompt)?.[1];
    if(from){
      const matches=sources.filter(i=>i.text&&titleKey(i.text)===titleKey(from));
      if(matches.length!==1||matches[0].id!==ref) return clarify(english);
    }else if(decks.length>1&&!decks.some(i=>named(prompt,i))&&
      !/перв|втор|лев|прав|сверху|снизу|first|second|left|right|above|below/i.test(prompt)) return clarify(english);
    return reply;
  }
  for(const raw of reply.actions){
    const a=raw as typeof command;
    const source=a?.op==='apply'?a.source:a?.template?.id;
    if(ambiguous(prompt,nearby,source)) return clarify(english);
  }
}

// The model can pick a precise subset or assign each slide explicitly. For an
// unambiguous reference keep the example even if the provider omitted its ID.
function withSample(prompt:string,reply:Reply,items:Candidate[],english:boolean,nearby:Neighbor[]):Reply{
  const exact=nearby.filter(i=>i.byName&&i.kind==='presentation');
  if(reply.actions.length!==1||(!exact.length&&!asksForSample(prompt))) return reply;
  const a=reply.actions[0] as Record<string,unknown>;
  if(a?.op!=='add_slides'||a.template!==undefined) return reply;
  let selected=items.filter(i=>i.selected&&i.kind==='presentation');
  if(exact.length){
    if(exact.length!==1) return clarify(english);
    selected=[{...exact[0],id:exact[0].ref,selected:true}];
  }else if(/сосед|слева|справа|рядом|сверху|снизу|nearby|adjacent|\b(?:left|right|above|below)\b/i.test(prompt)){
    const refs=nearby.filter(i=>i.kind==='presentation');
    const source=refs.find(i=>named(prompt,i))??refs[0];
    if(!source||ambiguous(prompt,refs,source.ref)) return clarify(english);
    selected=[{...source,id:source.ref,selected:false}];
  }
  if(!selected.length&&!/образц|образец|эталон|по (?:примеру|шаблон)|референс|(?:this|these) (?:template|example|slide)/i.test(prompt)) return reply;
  if(selected.length!==1) return {actions:[],message:english?'Select one presentation containing the reference slides.':
    'Выберите одну презентацию со слайдами-образцами.'};
  const {id,activeSlide}=selected[0];
  const current=/(?:эт(?:от|ого|ом)|текущ[а-я]+) (?:слайд|кадр)|(?:this|current) slide/i.test(prompt);
  const template={id,...(current&&activeSlide?{slides:[activeSlide]}:{}),
    mode:/череду|по (?:кругу|очереди)|alternate|cycle|in order/i.test(prompt)?'cycle':'match'};
  return {...reply,actions:[{...a,template}]};
}
function scopeSlides(request:NonNullable<ReturnType<typeof slideRequest>>,reply:Reply,english:boolean,items:Candidate[]):Reply{
  const decks=items.filter(i=>i.kind==='presentation');
  const selected=decks.filter(i=>i.selected);
  const matches=reply.actions.filter(a=>(a as {op?:string})?.op==='add_slides') as Record<string,unknown>[];
  if(matches.length!==1) throw new Error(english?'No single presentation returned. The board is unchanged.':
    'Не удалось собрать слайды в одну презентацию. Доска не изменилась.');
  const a={...matches[0]};
  if(request==='new') delete a.id;
  else if(request==='append'||selected.length){
    const targets=selected.length?selected:decks;
    if(a.id===undefined&&targets.length===1) a.id=targets[0].id;
    if(!targets.some(i=>i.id===a.id))
      return {message:english?'Which presentation should I add slides to? Select it on the board.':
        'В какую презентацию добавить слайды? Выберите её на доске.',actions:[]};
  }
  if(reply.actions.length===1) return {...reply,actions:[a]};
  return {message:a.id?(english?'Slides added.':'Слайды добавлены.'):(english?'Presentation created.':'Презентация создана.'),actions:[a]};
}

// An add_blocks entry is self-contained (including its title or entire tree).
// Pick it before layout. Never replay other operations against a reduced set of IDs.
export function scopeCreation(prompt:string,reply:Reply,english:boolean,items:Candidate[]=[],nearby:Neighbor[]=[]):Reply{
  if(reply.actions.length){
    const result=referenceReply(prompt,reply,english,items,nearby);
    if(result) return result;
  }
  const request=slideRequest(prompt);
  if(request&&reply.actions.length) return withSample(prompt,scopeSlides(request,reply,english,items),items,english,nearby);
  const kind=requestedBlock(prompt);
  if(!kind||!reply.actions.length) return withSample(prompt,reply,items,english,nearby);
  const matches=reply.actions.flatMap(action=>{
    const a=action as {op?:string;blocks?:unknown};
    const blocks=a?.blocks;
    if(a?.op!=='add_blocks'||!Array.isArray(blocks)) return [];
    return blocks.filter(b=>b?.kind===kind).map(block=>blocks.length===1?a:{...a,blocks:[block]});
  });
  if(matches.length!==1) throw new Error(english
    ?'Could not identify a single matching object. The board is unchanged.'
    :'Не удалось однозначно выбрать нужный объект. Доска не изменилась.');
  if(reply.actions.length===1&&reply.actions[0]===matches[0]) return reply;
  // The provider's message and memory may claim the discarded objects exist.
  const message=kind==='document'?(english?'Document created.':'Документ создан.'):
    (english?'Mind map created.':'Майнд-карта создана.');
  return {message,actions:matches};
}
