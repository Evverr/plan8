import {AsyncLocalStorage} from 'node:async_hooks';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

type Input={
  prompt?:string;
  history?:{role?:string;text?:string}[];
  board?:{freshTopic?:boolean;selected?:boolean;items?:{kind?:string;selected?:boolean;column?:number}[];links?:{selected?:boolean}[]};
};
const words=(s:unknown)=>typeof s==='string'?s.toLowerCase().replaceAll('ё','е').match(/[а-яa-z0-9]+/g)??[]:[];
const follow=/^(да( |$)|давай$|(?:ага|го|делай|поехали|согласен|согласна|угу|sure|yep|go|proceed)$|ок( |$)|теперь |дальше|еще |продолж|так же|а |туда|добавь еще|это|эти|именно|как выше|второй вариант|первый вариант|yes\b|ok(ay)?\b|go ahead|do it|continue|same |now |another |more |two more|that one|the (first|second))/;

// Small spelling slips should find a guide, never trigger an operation.
function similar(word:string,term:string){
  if(term.length<6||Math.abs(word.length-term.length)>1) return false;
  let i=0;
  while(i<word.length&&word[i]===term[i]) i++;
  if(word.length!==term.length) return word.slice(i+Number(word.length>term.length))===term.slice(i+Number(term.length>word.length));
  return word.slice(i+1)===term.slice(i+1)||
    (word[i]===term[i+1]&&word[i+1]===term[i]&&word.slice(i+2)===term.slice(i+2));
}

function match(input:string[],terms:string[]){
  if(!input.length) return 0;
  let score=0;
  for(const phrase of terms){
    const parts=phrase.split(/\s+/);
    let best=0;
    for(let i=0;i<=input.length-parts.length;i++){
      let weight=2;
      for(let n=0;n<parts.length;n++){
        const raw=parts[n],stem=raw.replace(/\*$/,''),word=input[i+n];
        if(raw.endsWith('*')?word.startsWith(stem):word===stem) continue;
        if(similar(word,stem)) weight=1;
        else {weight=0;break;}
      }
      best=Math.max(best,weight*parts.length);
      if(best===2*parts.length) break;
    }
    score+=best;
    if(score>=8) break;
  }
  return score;
}

// Resolve the shorthand only for reference lookup. Keep the actual prompt intact.
function topicWords(text:unknown){
  const terms=words(text);
  return terms.map((term,i)=>{
    if(!/^карт(?:а|у|ы|е|ой|ою|ам|ами|ах)?$/.test(term)) return term;
    if(/^(майнд|ментальн|интеллект|дорожн|географ|топограф|политическ|физическ|банковск|кредитн|дебетов|игральн)/.test(terms[i-1]??'')) return term;
    if(/^(мир[а]?|город|стран|росси|москв|европ|местност|маршрут|метро|сайт|проезд|путешеств|банка|оплат)/.test(terms[i+1]??'')) return term;
    return 'майнд';
  });
}

// The Markdown index is authored with the skill. User text is only matched against
// terms. It is never interpolated into paths or higher-priority instructions.
export function topics(index:string,input:unknown){
  const q=(input??{}) as Input, b=q.board;
  const current=topicWords(q.prompt);
  const last=Array.isArray(q.history)?q.history.at(-1):undefined;
  const answer=last?.role==='assistant'&&typeof last.text==='string'&&last.text.trim().endsWith('?')&&current.length<=5&&
    /^(на |в |из |да |нет |перв|втор|трет|англ|русск|испан|немец|франц|кита|япон|по |into |in |the |english|spanish|russian)/.test(current.join(' '));
  const quantity=last?.role==='assistant'&&typeof last.text==='string'&&last.text.trim().endsWith('?')&&
    /^(?:\d+|пять|шесть|семь|восемь|девять|десять|five|six|seven|eight|nine|ten)$/.test(current.join(' '));
  const continuation=!b?.freshTopic&&(follow.test(current.join(' '))||answer||quantity);
  const history=continuation&&Array.isArray(q.history)?q.history.slice(-6):[];
  const previous=history.filter(m=>m?.role==='user').slice(-2).flatMap(m=>topicWords(m.text));
  const proposal=topicWords(history.at(-1)?.role==='assistant'?history.at(-1)?.text:'');
  // Fresh work may leave an unrelated frame selected. Keep its actual scope
  // unchanged but do not use that old selection to choose instruction files.
  const relevant=b?.selected&&!b.freshTopic;
  const items=relevant&&Array.isArray(b.items)?b.items.filter(i=>i?.selected!==false):[];
  const kinds=new Set(items.map(i=>i?.kind));
  if(relevant&&Array.isArray(b.links)&&b.links.some(l=>l?.selected)) kinds.add('link');
  const ranked=new Map<string,number>();
  for(const line of index.split('\n')){
    const [,name,types,patterns]=line.split('|').map(s=>s.trim());
    if(!patterns||!name||!/^[a-z][a-z0-9-]*$/.test(name)||name==='connector'||name==='star') continue;
    const terms=[...new Set(patterns.toLowerCase().replaceAll('ё','е').split(',').map(s=>s.trim()).filter(Boolean))];
    const direct=match(current,terms);
    const selected=types.split(/\s+/).some(kind=>kinds.has(kind));
    // «График смен» is a work schedule, even though 'график' can also mean a chart.
    if(name==='charts'&&!selected&&/график[а-я]* (?:смен|работ|дежурств|отпуск)/.test(current.join(' '))) continue;
    let score=(direct?10+direct:0)+(selected?9:0);
    if(continuation) score+=Math.min(6,match(previous,terms)+match(proposal,terms));
    // A card can be selected without its kanban. Keep the stage commands
    // ahead of generic examples and old topics within the reference budget.
    if(name==='presentations'&&(direct||selected||score&&continuation)) score+=25;
    if(name==='callouts'&&(direct||selected||score&&continuation)) score+=25;
    if(name==='structures'&&items.some(i=>i?.kind==='task'&&i.column!=null)) score+=22;
    if(name==='structures'&&direct&&current.some(w=>/^(переподчин|перевес|перевеш|reparent)/.test(w))) score+=20;
    if(name==='editing'&&relevant) score+=4;
    if(name==='copies'&&relevant&&continuation&&/разн|вариант|different|more/.test(current.join(' '))) score+=7;
    if(score) ranked.set(name,Math.max(score,ranked.get(name)??0));
  }
  // A self-contained swatch change already has the palette and the edit protocol.
  if(current.length<=4&&ranked.has('colors')&&ranked.get('editing')===4&&!continuation)
    ranked.delete('editing');
  if(!ranked.size&&current.length>2) ranked.set('scenarios',1);
  return [...ranked].sort((a,b)=>b[1]-a[1]).map(([name])=>name);
}

// A trusted host may supply its own skill for the duration of one request.
// Never derive this directory from a prompt, board, or HTTP parameter.
export const skillDirectory=new AsyncLocalStorage<string>();
const read=(file:string)=>readFile(join(skillDirectory.getStore()??join(process.cwd(),'skills','planx-board'),file+'.md'),'utf8');
export async function guide(input:unknown,included?:string[]){
  const [main,index]=await Promise.all([read('SKILL'),read('topics')]);
  const core=main.split('<!-- references -->')[0].replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'').trim();
  const ranked=topics(index,input);
  // A long example for one operation must not displace the other requested operations.
  const files=ranked.filter((name,i)=>i<6||['structures','reasoning','callouts','charts','presentations','examples'].includes(name));
  const notes=await Promise.all(files.map(name=>read('references/'+name)));
  const essentials=notes.map(note=>note.includes('<!-- details -->')?note.split('<!-- details -->')[0].trim():'');
  let remaining=12000-essentials.reduce((n,s)=>n+s.length,0);
  const parts=[core];
  for(const [i,note] of notes.entries()){
    const extra=note.length-essentials[i].length;
    if(i<6&&extra<=remaining){
      parts.push(note.replace('<!-- details -->','').trim());
      remaining-=extra;
    }else if(essentials[i]) parts.push(essentials[i]);
    else continue;
    included?.push(files[i]);
  }
  return parts.join('\n\n');
}

export const starProtocol=()=>read('references/star');
