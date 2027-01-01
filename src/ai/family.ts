import {frameMemberIds} from '../canvas/geometry';
import type {Board} from '../model/board';
import type {Item} from '../model/types';

// Only a private annotation card may be reached through an arrow. In particular
// a stray feedbackCard field on an imported item must not pull in a user frame.
export function calloutCard(b:Board,line:Item){
  if(line.type!=='ink'||line.shapeLine!=='arrow'||line.pts?.length!==4||!line.feedbackCard||line.host) return;
  const card=b.get(line.feedbackCard);
  if(card?.type==='frame'&&card.inst==='@object'&&!card.host&&card.objectLayout?.frame.cardTemplate&&
      card.objectLayout.parts.length===2&&card.objectLayout.parts.some(i=>i.type==='rect')&&
      card.objectLayout.parts.some(i=>i.type==='text')&&card.members?.length===2&&
      card.members.every(id=>b.get(id)?.host===card.id)) return card;
}

// Follow containment, document attachments, titles and mind branches. A component
// reference is deliberately not a containment edge back to its master.
export function family(b:Board,roots:string[]):Item[]{
  const children=new Map<string,string[]>();
  function edge(parent:string|undefined,id:string){
    if(!parent) return;
    if(!children.has(parent)) children.set(parent,[]);
    children.get(parent)!.push(id);
  }
  for(const i of b.list()){
    const card=calloutCard(b,i);
    if(card){
      edge(i.id,card.id);
      edge(card.id,i.id);
      for(const id of card.members!) edge(id,i.id);
    }
    for(const m of i.type==='frame'?frameMemberIds(i,b.list()):[]) edge(i.id,m);
    for(const p of [i.host,i.inDoc,i.parent,i.tie]) edge(p,i.id);
    if(i.tie) edge(i.id,i.tie);
  }
  const ids=new Set(roots);
  for(const id of ids) for(const child of children.get(id)??[]) ids.add(child);
  return [...ids].map(id=>b.get(id)).filter((i):i is Item=>!!i);
}

export function lockedIds(b:Board){
  return new Set(family(b,b.list().filter(i=>i.lock).map(i=>i.id)).map(i=>i.id));
}
