import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const topics: [RegExp,string][] = [
  [/бизнес|экономик|стартап|прибыл|инвест|окупаем|swot|canvas|business|финанс|кофейн/i,'business'],
  [/cjm|путь клиент|исследован|интервью|продукт|сценари|приорит|ретро|rice|user flow/i,'product'],
  [/план|проект|карт|обуч|курс|канбан|таймлайн|схем|процесс|штурм|совещан|roadmap|mind/i,'planning'],
  [/цвет|залив|палитр|оттен|обвод|темн|тёмн|красн|син[иь]|зел[её]н/i,'colors'],
  [/как |умеешь|инструмент|настрой|комментар|слои|экспорт|компонент|панел/i,'tools'],
];
export async function guide(input:unknown) {
  const q=input as {prompt?:string;history?:{text:string}[]};
  const text=[q.prompt,...(Array.isArray(q.history)?q.history.slice(-2).map(m=>m.text):[])].join(' ');
  const root=join(process.cwd(),'skills','planx-board');
  const files=['SKILL.md',...topics.filter(([match])=>match.test(text)).map(([,name])=>'references/'+name+'.md')];
  return (await Promise.all(files.map(file=>readFile(join(root,file),'utf8')))).join('\n\n');
}
