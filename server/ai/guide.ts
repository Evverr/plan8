import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

// Match intent, including requests that never name a Plan tool.
const topics: [string,RegExp][] = [
  ['business',/бизнес|экономик|стартап|прибыл|инвест|окупаем|swot|canvas|business|финанс|кофейн|монетиз|выручк|продавать|бюджет|открыть свое/],
  ['product',/cjm|путь клиент|исследован|интервью|продукт|сценари|приорит|ретро|rice|user flow|онбординг|гипотез|путь пользовател|воронк|дорожн/],
  ['planning',/план|проект|обуч|курс|канбан|тайм[ -]?лайн|timeline|гант|gantt|календар|график|срок|совещан|roadmap|недел|месяц|по (дат|дня|времени)|расписан|дедлайн|этап|ремонт|переезд|запуск|успеть|параллельно/],
  ['scenarios',/сравн|выбр|выбор|решени|вариант|разлож|разбер|иде[яиюйе]|штурм|структур|организ|подготов|помоги|придум|хочу|с нуля|хаос|команд|отслеж|статус|протокол|встреч|стратег|контент|бриф|канбан|таблиц|документ|майнд|карт|mind|kanban|compare|brainstorm/],
  ['diagrams',/схем|блок[ -]?схем|процесс|алгоритм|развил|связ|соедин|стрел|фигур|flow|диаграмм(?!у? гант)/],
  ['editing',/выдел|дополни|продолж|измени|добав|передел|преобраз|преврат|причеш|порядок|выров|раздвин|сгрупп|разнес|перенес|красив|оформ|убери|удали|замени|так же|сюда|из этих/],
  ['colors',/цвет|залив|палитр|оттен|обвод|темн|красн|син[иь]|зелен|желт|розов|фиолет|голуб|оранж|перекрас/],
  ['tools',/как (?:мне |тут |здесь )?(?:сделать|создать|включить|открыть|работ|добавить|пользоваться)|умеешь|инструмент|настрой|коммент|сло[ийяе]|экспорт|импорт|компонент|панел|таймер|голосован|опрос|форму|рисова|стилус|карандаш|перо|фломастер|ластик|эмод|иконк|аудио|микрофон|звонок|обсуждени|фидбек|курсор|указк|истори|пресет|корзин|папк|картинк|изображен|файл|замок|заблок|поиск|стопк|pdf|png|код|реакци|лайк|масштаб|зум/],
];

export async function guide(input:unknown) {
  const q=input as {prompt?:string;history?:{role:string;text:string}[];board?:{selected?:boolean;items?:{kind?:string}[]}};
  const normalize=(s:string)=>s.toLowerCase().replaceAll('ё','е');
  const text=normalize(String(q?.prompt??''));
  const follow=/^(да(?=$|[ ,.!])|ок(?=$|[ ,.!])|теперь|дальше|еще|продолж|так же|а |туда|добавь еще|сделай так|давай$)|этот|этих|из них|к нему/.test(text.trim());
  const history=follow && Array.isArray(q.history)
    ? normalize(q.history.filter(m=>m?.role==='user').slice(-2).map(m=>m.text).join(' ')) : '';
  const selected=q?.board?.selected && Array.isArray(q.board.items) ? q.board.items : [];
  const names=new Set<string>();
  for(const [name,re] of topics) if(re.test(text)) names.add(name);
  if(selected.length) names.add('editing');
  if(selected.some(i=>i?.kind==='timeline')) names.add('planning');
  for(const [name,re] of topics) if(re.test(history)) names.add(name);
  const root=join(process.cwd(),'skills','planx-board');
  const files=['SKILL.md',...Array.from(names).slice(0,4).map(name=>'references/'+name+'.md')];
  const board=(input as {board?:{selected?:boolean}})?.board;
  if(board?.selected || /копи|копий|копию|дубл|размнож|тираж|экземпляр|компонент|флаж|флаг|замен|удал|убер|свойств|измен|помен|перекрас|прозрач|скругл|вариант|клони|duplicate|clone|delete|replace/i.test(text))
    files.push('references/copies.md');
  return (await Promise.all(files.map(file=>readFile(join(root,file),'utf8')))).join('\n\n');
}
