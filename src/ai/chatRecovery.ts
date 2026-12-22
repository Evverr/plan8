import {codexErrors} from './codexErrors';
import type {Editor} from '../editor/editor';

type Pending={key:string;original:string;offered?:string[];retry?:boolean};
type Plan={prompt:string;target?:Set<string>;question?:string;pending?:Pending};
const plain=(s:string)=>s.trim().toLowerCase().replaceAll('ё','е').replace(/[!,. ]+$/gu,'');
const yes=/^(да|давай|давай еще раз|да,? продолжай|да,? давай|да,? с ним|с ним|с ней|да,? с ней|да,? с ними|ага|го|ок|хорошо|конечно|согласен|продолжай|продолжи|попробуй|попробуй еще раз|повтори|повторить|повтори запрос|еще раз|с оставшимися|с ними|да,? с оставшимися|yes|ok|go ahead|retry|try again|continue)$/u;
const no=/^(нет|отмена|стоп|не надо|не нужно|отмени запрос|не продолжай|нет,? спасибо|cancel|stop|no)$/u;
const current=/^(?:да[, ]+)?(?:(?:теперь|работай|возьми|используй|продолжай|попробуй|давай) )?(?:(?:по|с|на|для) )?(?:(?:нов|текущ|сейчас выделенн|эт|друг)[а-я]* (?:выделени[а-я]*|объект[а-я]*)|выделил[аи]?|готово|готов[а]?|выбрал[аи]?|new selection|current selection|done)$/u;
const available=(ed:Editor,ids:Set<string>)=>{
  const shown=new Set(ed.shown().map(i=>i.id));
  return [...ids].filter(id=>shown.has(id)||ed.board.getLink(id));
};
const same=(a:string[],b:string[])=>a.length===b.length&&a.every(id=>b.includes(id));

// A stale choice never silently retargets an edit to the viewport. On consent
// repeat the user's words against a fresh snapshot, never the old operations.
export function resolveTurn(ed:Editor,key:string,text:string,pinned?:Set<string>,waiting?:Pending,en=false):Plan{
  const pending=waiting?.key===key?waiting:undefined;
  const s=plain(text),answer=yes.test(s);
  if(pending&&no.test(s)) return {prompt:text,question:en?'Cancelled. Nothing was changed.':'Хорошо, оставляю всё как есть.'};
  const original=pending&&(answer||current.test(s))?pending.original:text;
  const pick=()=>({prompt:text,pending:{key,original,offered:[]},question:en?
    'I can’t see the earlier selection. Select the objects you want and reply “done”. Which objects should I use?':
    'Я больше не вижу прежнее выделение. С какими объектами продолжить? Выдели их и напиши «готово». Просьбу повторять не нужно.'});
  if(pending&&current.test(s)){
    const selected=available(ed,ed.selection);
    if(!selected.length||selected.length!==ed.selection.size) return pick();
    return {prompt:original,target:pinned?new Set(selected):undefined};
  }
  const retry=pending?.retry&&answer;
  const prompt=retry?original:text;
  const selection=pinned??ed.selection;
  const kept=available(ed,selection);
  if(pending?.offered&&answer){
    if(!pending.offered.length) return pick();
    if(same(kept,pending.offered)) return {prompt:original,target:new Set(kept)};
  }
  if(selection.size!==kept.length||(pending?.offered&&answer)){
    if(!kept.length) return pick();
    const names=kept.slice(0,3).map(id=>ed.board.get(id)?.text?.trim().slice(0,36)).filter(Boolean);
    const label=names.length?' («'+names.join('», «')+(kept.length>3?'»…':'»')+')':'';
    const detail=kept.length===1?'Вижу только один объект'+label+'. Продолжить с ним?':
      'Вижу '+kept.length+' из '+selection.size+' объектов'+label+'. Продолжить с ними?';
    return {prompt,pending:{key,original:answer?original:prompt,offered:kept},question:en?
      'I can still see '+kept.length+' of '+selection.size+' objects'+label+'. Continue with those? Or select another set and reply “done”.':
      detail+' Можно выделить другие и написать «готово».'};
  }
  return {prompt,target:pinned};
}

export function recoverTurn(key:string,original:string,reason:string,en=false):Plan{
  const ask=(ru:string,english:string,retry=false)=>({prompt:original,question:en?english:ru,pending:{key,original,retry}});
  if(/Выделение изменилось|Выбери объекты/i.test(reason))
    return ask('Уже не вижу прежнего выделения. С чем продолжить? Выдели нужное и напиши «готово».',
      'I can’t see the earlier selection. Which objects should I use? Select them and reply “done”.');
  if(/объект недоступен|блокировк|заблокиро/i.test(reason))
    return ask('Не могу изменить часть объектов. Они скрыты или заблокированы. С какими продолжить? Выдели доступные и напиши «готово».',
      'Some objects are hidden or locked. Which ones should I use? Select them and reply “done”.');
  if(/доска изменилась/i.test(reason))
    return ask('Пока я работал, доска изменилась. Я ничего не применил. Проверить актуальную версию и выполнить просьбу заново?',
      'The board changed while I was working. I didn’t apply the edits. Check the latest version and try again?',true);
  if(/Слишком много|Выдели меньше|сократи запрос/i.test(reason))
    return ask('За раз всё не помещается. С чего начнём? Выдели меньшую часть и напиши «готово».',
      'That’s too much for one step. Where should we start? Select a smaller set and reply “done”.');
  const codex=Object.values(codexErrors).find(([ru])=>ru===reason);
  if(codex) return ask(codex[0]+' На доске ничего не изменилось. Повторить запрос?',
    codex[1]+' The board is unchanged. Try again?',true);
  if(/не удалось подключить .*codex/i.test(reason))
    return ask('Не удалось связаться с Codex. Я ничего не изменил. Повторить запрос?',
      'I couldn’t reach Codex. Nothing changed. Try again?',true);
  if(/подключ|соединен|fetch|network|дожд|ответ помощника|не завершил|неверный формат|время ожидания|превышено время/i.test(reason))
    return ask('Я не получил подходящий ответ. Доска осталась как была. Попробовать ещё раз?',
      'I couldn’t get a usable response. The board is unchanged. Try again?',true);
  if(/войти|войди|вход |лимит|выключен|ключ|обнови страниц/i.test(reason))
    return ask(reason+' Когда всё будет готово, повторить просьбу?', 'The provider needs attention. Try again when it is available?',true);
  if(reason.endsWith('?')) return ask(reason,'I can’t apply that change as stated. Which objects should I use and where should they go?');
  if(/узел|ветк|центр|карт[ые]/i.test(reason))
    return ask('Какую ветку перенести и под какой узел? Можно просто назвать оба.',
      'Which branch should I move, and under which node? You can use their names.');
  if(/изменить|изменен|Недоступное свойство|Проверь|Выбери|действие|параметр/i.test(reason))
    return ask('Эту правку применить не получилось. Что именно изменить? Можно назвать объект и описать результат.',
      'I couldn’t apply that change. What should the object look like afterwards?');
  return ask('Я не смог применить правку. Ничего не поменялось. Попробовать выполнить просьбу ещё раз?',
    'I couldn’t apply that edit. Nothing changed. Try again?',true);
}
export type {Pending};
