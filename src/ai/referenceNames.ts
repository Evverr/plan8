// Compare whole titles, never substrings. Accept both "Deck2" and "Deck 2"
// while keeping "Deck", "Deck2" and "Deck20" distinct.
export function titleKey(text:string){
  return text.normalize('NFKC').trim().toLowerCase().replaceAll('ё','е')
    .replace(/\s+/gu,' ').replace(/(\p{L}) (?=\d)/gu,'$1');
}

const cue=/(?:^|\s)(?:(?:стиль|оформление|дизайн|цвет|шрифт|заливку|обводку|размеры?)\s+(?:как\s+)?(?:у|из|с|от|в)|(?:в стиле|по образцу|по примеру|по шаблону|как у|как в|как на|за образец|как образец|по имени|по названию)|(?:style|design|formatting|font|colou?r|fill)\s+(?:of|from)|like|named|called|using the template)\s+(.+)/iu;
const direct=/^(?:(?:давай|теперь|пожалуйста|please|now),? )*(?:(?:возьми|бери|скопируй|перенеси|примени) (?:стиль|оформление|дизайн) (?:у|с|из|от)|(?:use|copy|apply|take) (?:the )?(?:style|formatting|design) (?:of|from)) /iu;
const typePrefix=/^(?:(?:у |из |от |с )?(?:презентаци[ия]|таблиц[ыа]|объекта?|стикера?|фигуры|фрейма?|карточки|шаблона?)|(?:the )?(?:presentation|deck|table|object|sticky|shape|card|template))\s+/iu;

// An explicit name authorizes a local lookup. Only matching objects can enter
// the reference context from outside the viewport. Quoted titles may contain
// punctuation. Never treat an arbitrary substring of a command as a title.
export function referenceName(prompt:string){
  const q=prompt.trim().replace(/[ \t]+/g,' ');
  const tail=cue.exec(q)?.[1];
  if(!tail) return;
  const phrase=tail.split(/[,;]\s+|\s+(?:и (?:примени|сохрани|перенеси|оставь)|and (?:apply|keep|use))\s+/iu)[0];
  const bare=tail.replace(typePrefix,'');
  const quoted=/^[«"“]([^»"”]+)[»"”](.*)$/u.exec(bare);
  const label=quoted?quoted[1]:phrase.replace(typePrefix,'').replace(/[.!?]+$/,'').trim();
  if(!label||label.length>160) return;
  if(!quoted&&/(?:^|\s)(?:справа|слева|снизу|сверху|сосед[а-я]*|рядом|текущ[а-я]*|эт[а-я]*|выделенн[а-я]*|nearby|neighbor\w*|left|right|above|below|this|selected)(?:\s|$)/iu.test(label)) return;
  const full=quoted?titleKey(label):titleKey(phrase.replace(/[.!?]+$/,''));
  const key=/^\d+$/.test(label)?full:titleKey(label);
  const simple=direct.test(q)&&!q.includes('\n')&&!q.endsWith('?')&&
    (quoted?/^[.!]?$/.test(quoted[2]):phrase===tail&&!/[;,!?]|\s(?:и|and|кроме|без|except|but|только|only)\s/iu.test(label));
  return {key,full,simple,explicit:!!quoted||/\d/.test(key)||simple};
}

export function correctedReference(original:string,answer:string){
  if(!referenceName(original)?.simple) return;
  const label=/^[«"“]([^»"”]{1,160})[»"”][.!]?$/u.exec(answer)?.[1]??
    /^([\p{L}][\p{L}\d _-]{0,70}\d)[.!]?$/u.exec(answer)?.[1];
  const prefix=direct.exec(original.trim())?.[0];
  if(label&&prefix) return prefix+'"'+label+'"';
}
