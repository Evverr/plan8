import type {ask} from './session';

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

// An add_blocks entry is self-contained (including its title or entire tree).
// Pick it before layout. Never replay other operations against a reduced set of IDs.
export function scopeCreation(prompt:string,reply:Reply,english:boolean):Reply{
  const kind=requestedBlock(prompt);
  if(!kind||!reply.actions.length) return reply;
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
