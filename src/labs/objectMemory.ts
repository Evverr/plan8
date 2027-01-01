import {selectionBytes} from '../ai/limits';
import type {Board} from '../model/board';
import {slideGroups} from './presentation';
import {mindRoot} from '../model/mind';
import type {Message} from '../ai/session';
import type {Archive} from './chatArchive';

// Only history follows the root. The editor and action validator retain the exact selection.
// The slide frame owns the conversation, even when its current page changes.
// Membership is explicit, never inferred from an overlap on the canvas.
export function memoryIds(board:Board,ids:string[],presentations=true){
  if(presentations&&ids.length){
    for(const deck of board.list()){
      if(!deck.slides?.length) continue;
      const groups=slideGroups(board,deck);
      if(ids.every(id=>id===deck.id||[...groups.values()].some(group=>group.has(id)))) return [deck.id];
    }
  }
  const roots=new Set<string>();
  for(const id of ids){
    const item=board.get(id);
    if(item?.type!=='mind') return ids;
    roots.add(mindRoot(item,x=>board.get(x)).id);
  }
  return roots.size===1?[...roots]:ids;
}

export function searchMessages(messages:Message[],query:string){
  const q=query.trim().toLowerCase();
  if(!q) return messages;
  // Include the partner of a matching message, including in very old conversations.
  return messages.filter((m,i)=>m.text.toLowerCase().includes(q) ||
    messages[i+(m.role==='user'?1:-1)]?.text.toLowerCase().includes(q));
}

const day=86400000;
function age(prompt:string){
  if(/вчера|yesterday/i.test(prompt)) return 1;
  const m=prompt.toLowerCase().match(/(\d+|одну|две|два|три|one|two|three|a)?\s*(недел[\p{L}]*|день|дня|дней|месяц[а-я]*|days?|weeks?|months?)\s+(назад|ago)/u);
  if(!m) return;
  const n=Number(m[1])||(/^(две|два|two)$/.test(m[1])?2:/^(три|three)$/.test(m[1])?3:1);
  return n*(/^(нед|week)/.test(m[2])?7:/^(мес|month)/.test(m[2])?30:1);
}

const skip=new Set('помн верн обсу была было этот этом этой тогд кото пред стар дава неде наза вспо про that this prev with what abou were reme disc week days'.split(' '));
function terms(s:string){
  return new Set((s.toLowerCase().match(/[\p{L}\d]{3,}/gu)??[])
    .map(t=>t.slice(0,4)).filter(t=>!skip.has(t)));
}
function fragment(text:string,needles:Set<string>){
  const lower=text.toLowerCase();
  const pos=Math.max(0,...[...needles].map(t=>lower.indexOf(t)));
  const start=Math.max(0,pos-130);
  return (start?'…':'')+text.slice(start,start+410)+(text.length>start+410?'…':'');
}
function recall(older:Message[],prompt:string,now:number){
  const needles=terms(prompt),days=age(prompt);
  const hits=[];
  for(let i=0;i<older.length;i++){
    const question=older[i],answer=older[i+1];
    if(question.role!=='user'||answer?.role!=='assistant') continue;
    const words=terms(question.text+' '+answer.text);
    const score=[...needles].filter(t=>words.has(t)).length;
    const delta=days!==undefined&&question.at ? Math.abs((now-question.at)/day-days):Infinity;
    const dateScore=delta<=(days&&days>=7?3:1)?4/(1+delta):0;
    if(score || dateScore) hits.push({i,score:score+dateScore,question,answer});
  }
  return hits.sort((a,b)=>b.score-a.score||b.i-a.i).slice(0,3).map(({question,answer})=>({
    date:question.at?new Date(question.at).toISOString().slice(0,10):undefined,
    user:fragment(question.text,needles),assistant:fragment(answer.text,needles)
  }));
}

// Providers without structured memory can still use the initial goal and explicit decisions.
export function localSummary(messages:Message[]){
  const users=messages.filter(m=>!m.failed&&m.role==='user');
  const decisions=users.slice(1).filter(m=>/решили|выбрали|отказ|вместо|не будем|осталось|нужно|decided|chose|reject|instead|remaining|todo/i.test(m.text));
  return [users[0],...decisions.slice(-4)].filter(Boolean).map(m=>m.text.slice(0,230)).join('\n');
}
export function withHistory<T extends {prompt:string;board?:unknown}>(base:T,archive:Archive,enabled:boolean,now=Date.now()){
  const valid=archive.messages.filter(m=>!m.failed);
  const history=valid.slice(-8).map(({role,text})=>({role,text:text.slice(0,1000)}));
  const memory=enabled?{summary:archive.summary||localSummary(valid.slice(0,-8)),
    excerpts:recall(valid.slice(0,-8),base.prompt,now)}:undefined;
  const payload={...base,history,memory};
  const board=base.board as {selected?:boolean;expanded?:boolean}|null;
  const budget=board?.selected||board?.expanded?selectionBytes:63000;
  const bytes=()=>new TextEncoder().encode(JSON.stringify(payload)).length;
  while(memory?.excerpts.length && bytes()>budget) memory.excerpts.pop();
  while(memory && history.length>2 && bytes()>budget) history.splice(0,2);
  if(memory && bytes()>budget) payload.memory=undefined;
  while(history.length && bytes()>budget) history.shift();
  if(bytes()>budget) throw new Error('Слишком много данных. Выдели меньше объектов или сократи запрос.');
  return payload;
}
