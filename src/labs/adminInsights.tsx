import { useEffect, useState } from 'react';
import { api, tr, useLanguage } from './access';
import { MB, tools, type Activity, type Dashboard, type Tool, type Visitor } from './accessTypes';

const bytes = (n:number) => n < 1024 ? n + tr(' Б',' B') :
  n < MB ? Math.ceil(n/1024) + tr(' КБ',' KB') : (n/MB).toFixed(1) + tr(' МБ',' MB');

const labels = (): Record<Tool,string> => ({
  sticky:tr('Стикеры','Sticky notes'), shape:tr('Фигуры','Shapes'), text:tr('Текст','Text'),
  mind:tr('Майнд-карты','Mind maps'), node:tr('Ветви майнд-карт','Mind map nodes'), link:tr('Линии','Lines'),
  page:tr('Документы','Documents'), table:tr('Таблицы','Tables'), frame:tr('Фреймы','Frames'),
  task:tr('Задачи','Tasks'), formula:tr('Формулы','Formulas'), ink:tr('Штрихи','Strokes'),
  doodle:tr('Дудлы','Doodles'), emoji:tr('Эмодзи','Emoji'), icon:tr('Иконки','Icons'), image:tr('Изображения','Images'),
  audio:tr('Аудиозаметки','Audio notes'), calendar:tr('Календари','Calendars'), timeline:tr('Таймлайны','Timelines'),
  kanban:tr('Канбан','Kanban'), todo:tr('Списки дел','To-do lists'), code:tr('Блоки кода','Code blocks'),
  object:tr('Объекты','Objects'),
});

export function VisitorDetails({ visitor, close }: { visitor:Visitor; close:()=>void }) {
  const [info,setInfo] = useState<Activity>();
  const [period,setPeriod] = useState<'today'|'week'|'total'>('today');
  const [failed,setFailed] = useState(false);
  const locale = useLanguage();
  useEffect(() => {
    let open = true;
    const load = async () => {
      try {
        const next = await api<Activity>('activity',{id:visitor.id});
        if (open) { setInfo(next); setFailed(false); }
      } catch { if (open) setFailed(true); }
    };
    void load();
    const timer = setInterval(load,12000);
    return () => { open=false; clearInterval(timer); };
  },[visitor.id]);
  const date = (at:number) => new Date(at).toLocaleString(locale==='en'?'en-GB':'ru-RU',{
    day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit', timeZone:'Europe/Kaliningrad',
  });
  const counts = info?.[period] ?? {};
  const names = labels();
  const used = tools.filter(key=>counts[key]).sort((a,b)=>counts[b]!-counts[a]!);
  return <section className="admin-detail" aria-label={tr('Активность посетителя','Visitor activity')}>
    <div className="admin-line">
      <div className="admin-period" role="group" aria-label={tr('Период','Period')}>
        {(['today','week','total'] as const).map((id,i)=>
          <button type="button" key={id} aria-pressed={period===id} onClick={()=>setPeriod(id)}>
            {[tr('Сегодня','Today'),tr('Неделя','Week'),tr('Всё время','All time')][i]}
          </button>)}
      </div>
      <button className="btn" onClick={close}>{tr('Свернуть','Collapse')}</button>
    </div>
    {failed && <p role="alert">{tr('Сведения о сеансе недоступны.','Session details unavailable.')}</p>}
    {!failed && !info && <p>{tr('Загрузка…','Loading…')}</p>}
    {info && <>
      <dl className="admin-metrics">
        {[
          [tr('Первый визит','First visit'),date(info.first)],
          [tr('Последняя активность','Last activity'),date(info.lastAction)],
          [tr('Посещения','Visits'),counts.visits ?? 0],
          [tr('Время работы','Active time'), Math.floor((counts.activeMs ?? 0)/60000) + tr(' мин ',' min ') +
            Math.floor((counts.activeMs ?? 0)/1000%60) + tr(' с',' s')],
          [tr('Создано досок','Boards created'), counts.boards ?? 0],
          [tr('Загружено файлов','Files uploaded'),counts.uploads ?? 0],
          [tr('Объём загрузок','Upload volume'),bytes(counts.bytes ?? 0)],
          [tr('Оставлено отзывов','Feedback posts'),counts.posts ?? 0],
          [tr('Нарушения','Violations'),counts.violations ?? 0],
        ].map(([label,n])=><div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}
      </dl>
      <b>{tr('Использование инструментов','Tool usage')}</b>
      {!used.length && <p>{tr('За этот период объекты не создавались.','No objects created in this period.')}</p>}
      {used.map(t=><div className="admin-tool" key={t}>
        <span>{names[t]}</span><i><i style={{width:100*counts[t]!/counts[used[0]]!+'%'}} /></i><b>{counts[t]}</b>
      </div>)}
      <p>{tr('Время по Калининграду. Неделя — последние 7 дней. Даты первого визита и последнего действия указаны за всё время.',
        'Times in Kaliningrad. Week covers the past 7 days. First visit and last activity are shown for all time.')}</p>
    </>}
  </section>;
}

export function Insights({ data }: { data: Dashboard }) {
  const {health:h} = data;
  const days = Math.floor(h.uptime/86400);
  return <>
    <div className="admin-line admin-health">
      <b data-level={h.level}>{h.level==='red' ? tr('Высокая нагрузка или всплеск нарушений','High load or spike in violations') :
        h.level==='yellow' ? tr('Требуется внимание','Needs attention') : tr('Всё в норме','All clear')}</b>
      <span>{tr('Превышений за минуту','Violations in the last minute')} · {h.recent}</span>
    </div>
    <dl className="admin-stats">
      <div><dt>{tr('Сейчас онлайн','Online now')}</dt><dd>{data.online}</dd></div>
      <div><dt>{tr('Посетители за сегодня','Visitors today')}</dt><dd>{data.visitorsToday}</dd></div>
      <div><dt>{tr('Открыто досок','Active boards')}</dt><dd>{data.active}</dd></div>
      <div><dt>{tr('Досок на сервере','Saved boards')}</dt><dd>{data.boards}</dd></div>
      <div><dt>{tr('Занято на диске','Disk usage')}</dt><dd>{bytes(data.bytes)}</dd></div>
      <div><dt>{tr('Превышений с запуска','Violations since startup')}</dt><dd>{data.denied}</dd></div>
      <div><dt>{tr('Процессор','CPU')}</dt><dd>{h.cpu}%</dd></div>
      <div><dt>{tr('Память сервера','Server memory')}</dt><dd>{bytes(h.memory)}{h.memoryLimit ? ' / '+bytes(h.memoryLimit) : ''}</dd></div>
      <div><dt>{tr('С последнего запуска','Uptime')}</dt><dd>{days ? days+tr(' д ',' d ') : ''}
        {Math.floor(h.uptime/3600%24)}{tr(' ч ',' h ')}{Math.floor(h.uptime/60%60)}{tr(' мин',' min')}</dd></div>
    </dl>
    <div className="admin-line">
      <a className="admin-unread" href="/?wishlist&unread">{tr('Новые отзывы','Unread feedback')} · {data.unread} →</a>
      <span>{tr('Отзывов за сутки','Posts in 24 h')} · {data.today}</span>
    </div>
    <details className="admin-largest">
      <summary>{tr('Самые тяжёлые доски','Largest boards')}</summary>
      <p>{tr('До 10 сохранённых досок. Указан первый браузер, открывший доску на сервере, если он известен.',
        'Up to 10 saved boards. The first browser to open each board on the server is shown when known.')}</p>
      {data.largest.map(b=>{
        return <div className="admin-line" key={b.id}>
          <a href={'/?board='+b.id} target="_blank" rel="noopener">{b.id} ↗</a>
          <span>{b.creator ? (b.creatorName || tr('Гость','Guest'))+' · '+b.creator.slice(0,8) : tr('Неизвестно','Unknown')}</span>
          <b>{bytes(b.bytes)}</b>
        </div>;
      })}
    </details>
    <p className="admin-storage">{tr('Если данные хранятся на временном диске Render, при перезапуске можно потерять доски, статистику и ограничения. Сохраните важные доски перед обновлением.',
      'Boards, statistics and restrictions on temporary Render storage can be lost on restart. Back up important boards before deploying.')}</p>
  </>;
}
