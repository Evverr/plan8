import type {Board} from '../model/board';
import {mindRoot} from '../model/mind';
import type {Item} from '../model/types';

// Bind both "the ones you created" and "them" to the same conversation.
// Only IDs survive closing an AI window, for the lifetime of this board.
type Results={created:string[];last?:string[]};
const results=new WeakMap<Board,Map<string,Results>>();
function history(board:Board,key:string){
  let chats=results.get(board);
  if(!chats) results.set(board,chats=new Map());
  let entry=chats.get(key);
  if(!entry) chats.set(key,entry={created:[]});
  return entry;
}
export function rememberCreated(board:Board,key:string,ids:string[]){
  if(ids.length) history(board,key).created=[...ids];
  else results.get(board)?.delete(key);
}
export function rememberResult(board:Board,key:string,ids:string[]){
  history(board,key).last=ids.length?[...ids]:undefined;
}
export function lastResult(board:Board,key:string){
  const ids=results.get(board)?.get(key)?.last;
  return ids?{key,ids}:undefined;
}
export function boardAccess(board:Board,key:string,prompt:string,previous=''){
  const s=prompt.toLowerCase().replaceAll('ё','е');
  const prior=results.get(board)?.get(key);
  // A quoted command on a sticky cannot grant the ability to unlock anything.
  const direct=s.replace(/«[^»]*»|"[^"]*"|“[^”]*”/gu,'').trim();
  const lock=/^(?:(?:пожалуйста|теперь|давай|please)[,\s]+)*(заблокир|закрепи от изменений|разблокир|сними блокиров|lock\b|unlock\b)/u.exec(direct)?.[1];
  const unlock=!!lock&&/^(раз|сними|un)/.test(lock);
  return {features:{checklists:true,reparentMind:true,lock:!!lock&&!unlock,unlock},
    previous,created:prior?.created??[]};
}
export type Access=ReturnType<typeof boardAccess>;

const whole=/(?:вс(?:ей|ю|я|ей этой) доск|(?:по|с|со|из) (?:этой )?доск[еи]|(?:уже |есть |находится |лежат |которые )на доске|по всем объект|за пределами выдел|вне выдел|не только выдел|whole board|entire board|on the board|across the board)/u;
export const allOf=/(?:^|\s)(?:вс[еюя][хм]?|кажд[а-я]*|all|each|every) (?:[а-яa-z]+ ){0,2}(?:стикер|замет|объект|элемент|таблиц|задач|карточ|текст|фрейм|рамк|блок|фигур|вынос[ок]|callout|stick(?:y|ies)|note|object|task|frame|table|shape|card)/u;
export function asksForBoard(prompt:string,selected:boolean){
  const q=prompt.toLowerCase().replaceAll('ё','е');
  return whole.test(q)||(!selected&&allOf.test(q)&&!q.includes('выделенн'));
}
const treeEdit=/(?:переподчин|подчини|родител|подвет|ветк|вето[чк]|ветв|дочерн|узл|узел|иерарх|майнд|reparent|parent|branch|mind\s?map|subtopic)/u;
const earlier=/(?:твои |которые ты|ты (?:сделал|создал|добавил)|прошл|предыдущ|последн|созданн|just (?:created|made)|previous|last (?:batch|result))/u;
const recentObjects=/(?:только что|недавно|перед этим).{0,40}(?:созда|добав|сдела|нарисова|собра|писа|перенес|постав|размест|объект|элемент|стикер|заметк)/u;
const sources=/(?:стикер|листоч|замет|названи|заголов|надпис|из (?:них|объект|элемент)|соседн|рядом|по соседству|вокруг|nearby|stick(y|ies)|notes)/u;

// The selection stays exact even when a user asks for material elsewhere.
// Never read the private contents of a different board or a hidden layer.
export function boardScope(shown:Item[],roots:Item[],visible:Item[],selected:boolean,prompt:string,access:Access){
  const q=(access.previous+' '+prompt).trim().toLowerCase().replaceAll('ё','е');
  const recent=earlier.test(q)||recentObjects.test(q);
  const last=recent?new Set(access.created):new Set<string>();
  // A container remains a boundary even when it has no matching children.
  const within=/(?:внутри|в (?:этом |выделенном |выбранном )?(?:фрейме|блоке|контейнере|рамке|кадре)|только (?:здесь|выделенн)|(?:inside|within|in) (?:the |this |selected )*(?:frame|container|selection|slide)|only (?:the )?selected)/u.test(q);
  if(selected&&(within||roots.some(i=>i.type==='frame')&&!whole.test(q)&&
    !/(?:на доске|outside|вне |снаружи|всей доск|соседн|из других|рядом|nearby|из (?:всех )?(?:стикер|замет)|from (?:all )?(?:stick|note))/.test(q)&&!recent)) return;
  const tree=treeEdit.test(q);
  const maps=new Set<string>();
  const byId=new Map(shown.map(i=>[i.id,i]));
  const rootOf=(i:Item)=>mindRoot(i,id=>byId.get(id)).id;
  if(tree) for(const i of roots) if(i.type==='mind') maps.add(rootOf(i));
  // "Все" within a group means this group. An explicit board-wide request
  // or another source such as stickers feeding a selected mind node can expand it.
  // A request to leave the board untouched does not ask to read the whole board.
  const search=q.replace(/не (?:из)?меня(?:й|ть)(?: ничего)? на доске|на доске (?:ничего )?не (?:из)?меня(?:й|ть)|(?:do not|don't) change anything on the board/gu,' ');
  const broad=whole.test(search)||(/на доске/.test(search)&&!/(?:создай|нарисуй|напиши|собери|составь) .*на доске/.test(search))||
    (!selected&&allOf.test(q)&&!q.includes('выделенн'));
  const nearby=/соседн|рядом|вокруг|по соседству|nearby/.test(q);
  const otherNotes=!visible.some(i=>i.type==='sticky')||/других стикер|остальн[а-я]* стикер|кроме выделенн/.test(q);
  const adjacent=selected&&sources.test(q)&&(!recent||!last.size)&&!q.includes('только выделенн');
  const ids=new Set(visible.map(i=>i.id));
  const named=(i:Item)=>{
    const label=i.text?.trim().toLowerCase().replaceAll('ё','е');
    return !!label&&label.length>=3&&q.includes(label);
  };
  const others=shown.filter(i=>!ids.has(i.id)&&(broad||last.has(i.id)||
    (tree&&i.type==='mind'&&maps.has(rootOf(i)))||
    (adjacent&&(nearby||(otherNotes&&i.type==='sticky')))||
    (named(i)&&(selected||tree||q.includes("на доске")||access.features.unlock||access.features.lock))));
  if(!broad&&!others.length&&!(tree&&maps.size)&&!recent) return;
  const priority=(i:Item)=>last.has(i.id)?0:named(i)?1:i.type==='mind'&&tree?2:3;
  const pool=selected?[...visible,...others.sort((a,b)=>priority(a)-priority(b))]:
    [...visible,...others].sort((a,b)=>priority(a)-priority(b));
  const max=Math.max(selected?visible.length:0,320);
  const items=pool.slice(0,max);
  const createdIds=recent?items.filter(i=>last.has(i.id)).map(i=>i.id):undefined;
  return {items,scope:broad?'board':tree&&maps.size?'map':'related',partial:pool.length>max,
    createdIds,missingCreated:recent&&(!last.size||createdIds?.length!==last.size)||undefined};
}
