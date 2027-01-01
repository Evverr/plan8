import {inkNodes} from '../canvas/geometry';
import {displayedMindFill} from '../model/mind';
import {STICKY_DEFAULT,type Item} from '../model/types';
import type {Board} from '../model/board';
import {calloutCard} from './family';

// A built-in card is a wrapper. Its visible fill and label belong to two
// separate children. Never read an unrelated ID from an imported member list.
export function styleParts(b:Board,i:Item){
  if(!i.inst||!(i.objectLayout?.frame??b.get(i.inst))?.cardTemplate) return;
  const parts=(i.members??[]).map(id=>b.get(id)).filter(p=>p?.host===i.id&&!p.hid&&!p.stowed);
  const face=parts.find(p=>p?.type==='rect'),label=parts.find(p=>p?.type==='text');
  if(face&&label) return {face,label};
}

// User-facing values rather than the generic component wrapper.
export function visibleItem(b:Board,i:Item){
  const parts=styleParts(b,i);
  if(parts) return {...i,text:parts.label.text,color:parts.face.color};
  if(i.type==='sticky'&&!i.color) return {...i,color:STICKY_DEFAULT};
  if(i.type==='mind') return {...i,color:displayedMindFill(i,id=>b.get(id))};
  return i;
}

export type Association={from:string;relation:'pointsTo'|'copyOf'};
const associations=new WeakMap<Board,Map<string,Association>>();

// Only local identities, never board content or edits to the document.
export function rememberSources(b:Board,entries:Map<string,Association>){
  if(!entries.size) return;
  const index=associations.get(b)??new Map<string,Association>();
  for(const [id,value] of entries) index.set(id,value);
  for(const id of index.keys()) if(!b.get(id)) index.delete(id);
  associations.set(b,index);
}

export function touches(line:Item,target:Item){
  const tip=inkNodes(line)[1].p;
  const x=Math.abs(tip.x-target.x-target.w/2),y=Math.abs(tip.y-target.y-target.h/2);
  return x<=target.w/2+1&&y<=target.h/2+1&&
    (Math.abs(x-target.w/2)<=1||Math.abs(y-target.h/2)<=1);
}

export function sourceOf(b:Board,item:Item,shown:Map<string,Item>){
  const entry=associations.get(b)?.get(item.id);
  // A chart already carries a native source ID. Do not trust it to name arbitrary items.
  const from=item.chart?.source??entry?.from;
  const source=from&&shown.get(from);
  if(!source||source.hid||source.stowed||item.chart?.source&&source.type!=='table') return;
  const relation=item.chart?.source?'chartOf':entry?.relation;
  if(relation==='pointsTo'&&(!calloutCard(b,item)||!touches(item,source))) return;
  return {source,relation};
}

// This request-local information must not be serialized with the board.
export const viewPolicy=new WeakMap<object,{hidden:ReadonlySet<string>;sources:Map<string,string>}>();
