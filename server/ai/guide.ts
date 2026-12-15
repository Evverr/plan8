import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

type Input={
  prompt?:string;
  history?:{role?:string;text?:string}[];
  board?:{selected?:boolean;items?:{kind?:string;selected?:boolean}[];links?:{selected?:boolean}[]};
};
const words=(s:unknown)=>typeof s==='string'?s.toLowerCase().replaceAll('ё','е').match(/[а-яa-z0-9]+/g)??[]:[];
const follow=/^(да( |$)|давай$|ок( |$)|теперь |дальше|еще |продолж|так же|а |туда|добавь еще|это|эти|именно|как выше|второй вариант|первый вариант|yes\b|ok(ay)?\b|go ahead|do it|continue|same |now |another |more |two more|that one|the (first|second))/;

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

// The Markdown index is authored with the skill. User text is only matched against
// terms. It is never interpolated into paths or higher-priority instructions.
export function topics(index:string,input:unknown){
  const q=(input??{}) as Input, b=q.board;
  const current=words(q.prompt), continuation=follow.test(current.join(' '));
  const history=continuation&&Array.isArray(q.history)?q.history.slice(-6):[];
  const previous=words(history.filter(m=>m?.role==='user').slice(-2).map(m=>m.text).join(' '));
  const proposal=words(history.at(-1)?.role==='assistant'?history.at(-1)?.text:'');
  const items=b?.selected&&Array.isArray(b.items)?b.items.filter(i=>i?.selected!==false):[];
  const kinds=new Set(items.map(i=>i?.kind));
  if(b?.selected&&Array.isArray(b.links)&&b.links.some(l=>l?.selected)) kinds.add('link');
  const ranked=new Map<string,number>();
  for(const line of index.split('\n')){
    const [,name,types,patterns]=line.split('|').map(s=>s.trim());
    if(!patterns||!name||!/^[a-z][a-z0-9-]*$/.test(name)||name==='connector'||name==='star') continue;
    const terms=[...new Set(patterns.toLowerCase().replaceAll('ё','е').split(',').map(s=>s.trim()).filter(Boolean))];
    const direct=match(current,terms);
    const selected=types.split(/\s+/).some(kind=>kinds.has(kind));
    let score=(direct?10+direct:0)+(selected?9:0);
    if(continuation) score+=Math.min(6,match(previous,terms)+match(proposal,terms));
    if(name==='editing'&&b?.selected) score+=4;
    if(name==='copies'&&b?.selected&&continuation&&/разн|вариант|different|more/.test(current.join(' '))) score+=7;
    if(score) ranked.set(name,Math.max(score,ranked.get(name)??0));
  }
  if(!ranked.size&&current.length>2) ranked.set('scenarios',1);
  return [...ranked].sort((a,b)=>b[1]-a[1]).map(([name])=>name);
}

const read=(file:string)=>readFile(join(process.cwd(),'skills','planx-board',file+'.md'),'utf8');
export async function guide(input:unknown){
  const [main,index]=await Promise.all([read('SKILL'),read('topics')]);
  const core=main.split('<!-- references -->')[0].replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'').trim();
  const files=topics(index,input).slice(0,6);
  const notes=await Promise.all(files.map(name=>read('references/'+name)));
  let remaining=12000;
  const parts=[core];
  for(const note of notes){
    if(note.length>remaining&&parts.length>1) continue;
    parts.push(note.trim());
    remaining-=note.length;
  }
  return parts.join('\n\n');
}

export const starProtocol=()=>read('references/star');
