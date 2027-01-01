import type {Archive} from '../labs/chatArchive';
import type {ask} from './session';

type Reply=Awaited<ReturnType<typeof ask>>;
export type LastResult={key:string;ids:string[]};
const numbers:Record<string,number>={
  один:1,одну:1,одна:1,два:2,две:2,пару:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10,
};
const counted=/^(?:(создай|добавь|сделай|поставь|накидай|закинь|размести) )?(\d{1,2}|один|одна|одну|два|две|пару|три|четыре|пять|шесть|семь|восемь|девять|десять) (?:пуст(?:ых|ые|ую|ой) )?(стикер(?:а|ов|ы)?|замет(?:ка|ки|ку|ок)|задач(?:а|у|и)?)$/u;
const simple=(s:string)=>s.toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ').trim().replace(/[.!]+$/,'').trim();
const record=/^запиши\s*:\s*([\s\S]+)$/iu;

const pictures=/^(?:(создай|добавь|сделай|поставь|накидай|накинь|брось|кинь|закинь|вставь|размести|положи|нарисуй|add|place|insert) (?:мне )?)?(\d{1,2}|один|одна|одну|два|две|пару|три|четыре|пять|шесть|семь|восемь|девять|десять) (?:разных |случайных |любых |random )?(дудл(?:а|ов|ы)?|doodles?|эмодзи|эмоджи|emojis?|икон(?:ка|ку|ки|ок)|icons?)(?: на доску| на доске)?$/u;

function countedWord(count:number,forms:string[]){
  return forms[count>=11&&count<=14?2:count%10===1?0:count%10>=2&&count%10<=4?1:2];
}

// Native catalogue items, one per entry. The editor picks unused IDs and lays
// out the complete batch in a single undo step. Never guess a named asset.
export function catalogueRequest(prompt:string,previous?:string):Reply|undefined {
  const s=simple(prompt).replace(/^пожалуйста,? /,'').replace(/,? пожалуйста$/,'').replace(/^(закинь|кинь|добавь|вставь), пожалуйста,? /,'$1 ');
  const m=pictures.exec(s);
  if(!m||(!m[1]&&previous?.trim().endsWith('?'))) return;
  const count=numbers[m[2]]??Number(m[2]);
  if(!(count>=1&&count<=50)) return;
  const type=/^(дудл|doodle)/.test(m[3])?'doodle':/^(икон|icon)/.test(m[3])?'icon':'emoji';
  const word=type==='emoji'?'эмодзи':countedWord(count,type==='doodle'?['дудл','дудла','дудлов']:['иконку','иконки','иконок']);
  const message=/^[a-z0-9 ]+$/.test(s)?'Added '+count+' '+type+(count===1?'':'s')+'.':'Добавил '+count+' '+word+'.';
  return {message,actions:[{op:'add_items',items:Array.from({length:count},()=>({type,[type]:'any'}))}]};
}

// Closed grammar only. A question, qualifier, colour, named target, or second
// operation falls through to the actual model. The editor still validates each action.
export function literalRequest(prompt:string,previous?:string):Reply|undefined {
  const raw=prompt.trim();
  const content=record.exec(raw)?.[1].trim();
  if(content && content.length<=4000){
    const text=content.replace(/^(?:«([\s\S]+)»|"([\s\S]+)"|“([\s\S]+)”)$/u,(_,a,b,c)=>a??b??c);
    return {message:'Записал на стикере.',actions:[{op:'add_items',items:[{type:'sticky',text}]}]};
  }
  const m=counted.exec(simple(raw));
  if(!m) return catalogueRequest(raw,previous);
  if(!m[1]&&previous?.trim().endsWith('?')) return;
  const count=numbers[m[2]]??Number(m[2]);
  if(!(count>=1&&count<=50)) return;
  const task=m[3].startsWith('задач'),note=m[3].startsWith('замет');
  const forms=task?['задачу','задачи','задач']:note?['заметку','заметки','заметок']:['стикер','стикера','стикеров'];
  const word=countedWord(count,forms);
  return {message:'Добавил '+count+' '+word+'.',
    actions:[{op:'add_items',items:Array.from({length:count},()=>({type:task?'task':'sticky',text:''}))}]};
}

const reset=/^(?:новая тема|другая тема|новая задача|новый запрос|другое дело|с чистого листа|давай с чистого листа|начнем заново|забудь предыдущий запрос|new topic|start over)(?:$|[ .,!?—:])/u;
const recall=/(?:^| )(?:помнишь|предыдущ[а-я]*|вернись|вернемся|обсуждали|напомни|вспомни|раньше|прошл[а-я]*|earlier|previous|remember)(?:$|[ .,!?—:])/u;
const reference=/(?:^| )(?:эти[хм]?|это[тм]?|этой|эту|этого|этим|этот|теми|тем же|то же|тоже|отсюда|оставш[а-я]*|аналогичн[а-я]*|таким же|такой же|их|его|ее|них|ним|него|нее|ими|еще|сюда|туда|опять|снова|так же|добавь к|выделенн[а-я]*|предыдущ[а-я]*|таких|же|последн[а-я]*|как раньше|с доски|на основе|по материалам|по образцу|из списка|по списку|по таблице|по тексту|из текста|из заметок|вместо|it|those|their|these|them|same|more|again)(?:$|[ .,!?—:])/u;
const topic=/^(?:(?:пожалуйста|теперь)[:,]? )?(?:сделай|создай|накидай|собери|составь|придумай|подготовь|нарисуй|напиши|построй|нужен|нужна|нужно|нужны|хочу|create|make|draft) .+ (?:про|о|об|для|на тему|по теме|about|for) .+/u;
// "Для руководителя" often specifies an audience for the current material.
// "Для открытия магазина" or "план ремонта кухни" supplies a new subject.
const audience=/(?:для|for) (?:директор|началь|руковод|презентац|показ|выступлен|отчет|встреч|печати|меня|нас|клиент|коллег|них|шеф|собран|заказчик|менеджер|моей команд|команд|my boss|the team|me)/u;
const explicitSubject=/^(?:(?:а )?теперь[ ,]+)?(?:составь|сделай|собери|построй|набросай|накидай|нужен|хочу) (?:план|график|список дел|смету) (?:открытия|запуска|переезда|ремонта|покупки|поездки|строительства|подготовки) .+/u;
const refers=/(?:^| )(?:их|ими|это|эти|этого|них|ним|ними|его|ее|нему|в рамку|во фрейм|так же|туда|them|these|those|it)(?:$|[ .,!?—:])/u;

// Separate a self-contained request from earlier topics in the general chat.
// Keep the actual log, current selection and pinned conversations intact.
export function generalContext(prompt:string,log:Archive,key:string,last:LastResult|undefined,
  selected:boolean,visible:string[],memory=false){
  const clean=simple(prompt);
  const valid=log.messages.filter(m=>!m.failed);
  const recent=memory?valid:valid.slice(-8);
  const previous=recent.at(-1)?.text;
  const literal=literalRequest(prompt,previous);
  const newTopic=(s:string)=>{
    // Discard an explicitly retired subject only for an independent next request.
    const next=/^(?:забудь(?:те)? (?:про |об? )|forget (?:about )?)[^.!?]{1,120}[.!?]+\s+(.+)$/u.exec(s)?.[1];
    return reset.test(s)||!!(next&&!reference.test(next)&&!recall.test(next))||
      (!recall.test(s)&&!reference.test(s)&&!audience.test(s)&&
        !/(?:про|для|about|for) (?:(?:мою|эту|моей|этой) папк[уи]|(?:my|this|that) folder)(?:$|[ .,!])/u.test(s)&&
        (topic.test(s)||explicitSubject.test(s)));
  };
  const fresh=!!literal||newTopic(clean);
  // Do not reattach the old topic on the very next follow-up. An explicit
  // request to recall it may still use the normal recent-message window.
  let start=0;
  if(!fresh&&!recall.test(clean)){
    for(let i=recent.length-1;i>=0;i--){
      const m=recent[i];
      if(m.role==='user'&&(newTopic(simple(m.text))||literalRequest(m.text,recent[i-1]?.text))){
        start=i;
        break;
      }
    }
  }
  const ids=last?.key===key?last.ids:undefined;
  const lastResultIds=!fresh&&!selected&&!recall.test(clean)&&refers.test(clean)&&ids?.length&&ids.every(id=>visible.includes(id))?ids:undefined;
  const messages=fresh?[]:recent.slice(start);
  return {fresh,literal,lastResultIds,archive:{messages,summary:memory&&!fresh&&!start?log.summary:''}};
}
