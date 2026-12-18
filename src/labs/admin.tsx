import { useEffect, useRef, useState } from 'react';
import { Switch } from '../ui/Switch';
import { api, refreshAccess, restricted, tr, useAccess, useLanguage } from './access';
import { Insights, VisitorDetails } from './adminInsights';
import { limits, operations, type Block, type Dashboard, type Quotas, type Scope, type SwitchName, type VisitorQuery } from './accessTypes';
import { useLabs } from './labs';
import './admin.css';

const scopes = () => ({
  all:tr('Весь сеанс','Entire session'), sync:tr('Синхронизация досок','Board sync'),
  history:tr('История досок','Board history'), create:tr('Создание досок','Board creation'),
  uploads:tr('Загрузка файлов','File uploads'), feedback:tr('Фидбек','Feedback'),
});
const reasons = () => ({
  surge:tr('Необычно высокая общая нагрузка','Unusually high traffic'),
  manual:tr('Ручная заморозка','Frozen manually'), rate:tr('Слишком много действий','Too many requests'),
  size:tr('Превышен размер','Size limit exceeded'), repeat:tr('Повторные превышения','Repeated violations'),
  resume:tr('Доступ восстановлен','Access restored'),
});
const expiry = (b: Block) => b.until ? tr('до ','until ') + new Date(b.until).toLocaleTimeString() : tr('до снятия ограничения','until restored');
const unavailable = () => tr('Не удалось связаться с сервером. Попробуйте ещё раз.', 'Cannot reach the server. Please try again.');

function SignIn() {
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  return <form className="admin-login" onSubmit={async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const key = new FormData(form).get('key');
    setBusy(true);
    setError('');
    try {
      await api('login',{ key });
      form.reset();
      await refreshAccess();
      history.replaceState(null, '', '?page=about');
    } catch (err) {
      setError(err instanceof Error && err.message === '429' ? tr('Повторите через 5 минут.', 'Try again in 5 minutes.') :
        tr('Не удалось войти. Проверьте ключ администратора.', 'Could not sign in. Check your admin key.'));
    } finally { setBusy(false); }
  }}>
    <label>{tr('Ключ администратора','Admin key')}
      <input name="key" type="password" className="shelf-input" autoComplete="current-password" required />
    </label>
    <button className="btn primary" disabled={busy}>{tr('Войти','Sign in')}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function VisitorPages({page,pages,turn}:{page:number; pages:number; turn:(page:number)=>void}) {
  if (pages < 2) return null;
  const middle = Math.max(2,Math.min(page,pages-3));
  const numbers = pages <= 7 ? Array.from({length:pages},(_,i)=>i) : [0,middle-1,middle,middle+1,pages-1];
  return <nav className="wish-pages admin-pages" aria-label={tr('Страницы посетителей','Visitor pages')}>
    <button disabled={!page} aria-label={tr('Назад','Previous')} onClick={()=>turn(page-1)}>‹</button>
    {numbers.map((i,k)=><span key={i}>
      {k>0 && i-numbers[k-1]>1 && <span aria-hidden="true">…</span>}
      <button className={page===i?'on':''} aria-current={page===i?'page':undefined}
        onClick={()=>turn(i)}>{i+1}</button>
    </span>)}
    <button disabled={page===pages-1} aria-label={tr('Дальше','Next')} onClick={()=>turn(page+1)}>›</button>
  </nav>;
}

function Controls() {
  const [data,setData] = useState<Dashboard>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [query,setQuery] = useState<VisitorQuery>({search:'',filter:'all',sort:'recent',page:0});
  const heading = useRef<HTMLHeadingElement>(null);
  const pendingSearch = useRef(false);
  const [target,setTarget] = useState<Record<string,Scope>>({});
  const request = useRef(0);
  const {adminEvents:showEvents,adminInsights:showInsights} = useLabs();
  const [expanded,setExpanded] = useState('');
  const pinned = useRef<{pin:string;slot:number} | null>(null);
  function expand(pin:string,slot=0) {
    pinned.current = pin ? {pin,slot} : null;
    setExpanded(pin);
  }
  function browse(change:Partial<VisitorQuery>) {
    expand('');
    pendingSearch.current = change.search !== undefined;
    setQuery(q=>({...q,page:0,...change}));
    if (change.page !== undefined) heading.current?.scrollIntoView({block:'start'});
  }
  const [confirmLogout,setConfirmLogout] = useState(false);
  const [draft,setDraft] = useState<string>();
  async function logout(all=false) {
    setBusy(true);
    try { await api('logout',{all}); location.replace('?page=about'); }
    catch { setBusy(false); setError(unavailable()); }
  }
  const latest = useRef(query);
  async function load() {
    const id = ++request.current;
    try {
      const report = await api<Dashboard>('report',{...latest.current,...pinned.current});
      if (id !== request.current) return;
      if (pinned.current && !report.visitors.some(v=>v.id===pinned.current?.pin)) expand('');
      latest.current = {...latest.current,page:report.page};
      setData(report);
      setError('');
    } catch { if (id === request.current) { setError(unavailable()); void refreshAccess(); } }
  }
  useEffect(() => {
    latest.current = query;
    const delay = setTimeout(load,pendingSearch.current ? 180 : 0);
    const timer = setInterval(load, 8000);
    return () => { clearTimeout(delay); clearInterval(timer); request.current++; };
  }, [query]);
  async function change(body: object) {
    setBusy(true);
    try {
      await api('change',body);
      await Promise.all([load(),refreshAccess()]);
      return true;
    } catch { setError(tr('Изменение не сохранено. Проверьте значение и подключение.', 'Change not saved. Check the value and your connection.')); }
    finally { setBusy(false); }
    return false;
  }
  const labels = scopes();
  const switches: Record<SwitchName,string> = {
    paused:tr('Приостановить План','Pause Plan'), readOnly:tr('Только просмотр','View only'),
    closed:tr('Закрыть вход новым посетителям','Block new visitors'),
    feedback:tr('Принимать отзывы','Accept feedback'), create:tr('Разрешить новые доски','Allow new boards'),
    uploads:tr('Разрешить загрузку файлов','Allow file uploads'), auto:tr('Автоматическая заморозка','Automatic freeze'),
  };
  const names: Record<keyof Quotas,string> = {
    feedback:tr('Отзывов в минуту','Posts per minute'), create:tr('Досок в минуту','Boards per minute'),
    uploads:tr('Файл, МБ','File, MB'), board:tr('Доска, МБ','Board, MB'),
  };
  const filters = {all:tr('Все','All'),online:tr('В сети','Online'),frozen:tr('Замороженные','Frozen')};
  return <section className="plan-admin" translate="no">
    <div className="admin-line"><h2>{tr('Администрирование','Administration')}</h2>
      <button className="btn" disabled={busy} onClick={()=>void logout()}>{tr('Выйти','Sign out')}</button></div>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <Insights data={data} />
      <h3>{tr('Доступ посетителей','Visitor access')}</h3>
      {data.surges.map(b => <div className="admin-line" key={b.scope}>
        <p className="admin-block">{labels[b.scope]} · {reasons().surge} · {expiry(b)}</p>
        <button className="btn" disabled={busy} onClick={() => void change({scope:b.scope,resume:true})}>{tr('Разморозить','Unfreeze')}</button>
      </div>)}
      <div className="admin-grid">{(Object.keys(switches) as SwitchName[]).map(setting =>
        <button className="admin-line" role="switch" key={setting} aria-checked={data.settings[setting]} disabled={busy}
          onClick={() => void change({setting, value:!data.settings[setting]})}>
          {switches[setting]}<Switch decorative on={data.settings[setting]} /></button>)}</div>
      {data.settings.closed && <p>{tr('Вход разрешён только браузерам, которые уже посещали План и сохранили cookies.',
        'Only browsers that previously visited Plan and kept their cookies can enter.')}</p>}
      <p>{tr('Первое превышение приостанавливает действие на минуту. Три превышения за 15 минут замораживают сеанс на 15 минут. При отключении автоматики лимиты сохраняются.',
        'A violation pauses the activity for a minute. Three violations in 15 minutes freeze the session for 15 minutes. Limits still apply when automatic freezing is off.')}</p>
      <details><summary>{tr('Изменить лимиты','Edit limits')}</summary>
        <div className="admin-grid">{(Object.keys(names) as (keyof Quotas)[]).map(quota =>
          <form key={quota + data.quotas[quota]} className="admin-line" onSubmit={e => {
            e.preventDefault();
            void change({ quota, value:Number(new FormData(e.currentTarget).get('value')) });
          }}>
            <label>{names[quota]} <input type="number" name="value" className="shelf-input" required
              min={limits[quota][1]} max={limits[quota][2]} defaultValue={data.quotas[quota]} /></label>
            <button className="btn" disabled={busy}>{tr('Сохранить','Save')}</button>
          </form>)}</div>
      </details>
      <details className="admin-message" open={!!data.announcement || undefined}>
        <summary>{tr('Объявление для всех','Announcement for everyone')}{data.announcement && tr(' · Опубликовано',' · Published')}</summary>
        <form onSubmit={async e=>{
          e.preventDefault();
          const text = draft?.trim();
          if (!text) return;
          if (await change({announcement:text})) setDraft(undefined);
        }}>
          <textarea className="shelf-input" maxLength={500} value={draft ?? data.announcement?.text ?? ''}
            aria-label={tr('Текст объявления','Announcement text')} placeholder={tr('Например, сообщите о времени обновления','For example, announce an upcoming update')}
            onChange={e=>setDraft(e.target.value)} />
          <div className="admin-line">
            {data.announcement && <button className="btn" type="button" disabled={busy} onClick={async()=>{
              if (await change({announcement:''})) setDraft(undefined);
            }}>{tr('Снять объявление','Remove announcement')}</button>}
            <button className="btn primary" disabled={busy || !draft?.trim() || draft.trim()===data.announcement?.text}>
              {data.announcement ? tr('Обновить','Update') : tr('Опубликовать','Publish')}
            </button>
          </div>
        </form>
      </details>
      <h3 className="admin-visitors-title" ref={heading}>{tr('Посетители и действия','Visitors and activity')}</h3>
      <p>{tr('Браузеры за последние 90 дней и замороженные сеансы. Номер помогает различать одинаковые имена. Ручная заморозка действует до снятия.',
        'Browsers from the last 90 days and frozen sessions. The ID distinguishes visitors with the same name. Manual freezes last until lifted.')}</p>
      <div className="admin-line admin-find">
        <input className="shelf-input" type="search" aria-label={tr('Поиск посетителя','Find a visitor')}
          placeholder={tr('Имя или номер','Name or ID')} value={query.search} maxLength={64}
          onChange={e=>browse({search:e.target.value})} />
        <div className="select-field">
          <select className="shelf-input" aria-label={tr('Сортировка посетителей','Sort visitors')} value={query.sort}
            onChange={e=>browse({sort:e.target.value as VisitorQuery['sort']})}>
            <option value="recent">{tr('По последней активности','Most recently active')}</option>
            <option value="visits">{tr('По числу посещений','Most visits')}</option>
            <option value="bytes">{tr('По объёму загрузок','Largest upload volume')}</option>
          </select>
        </div>
      </div>
      <div className="admin-period admin-filters" role="group" aria-label={tr('Фильтр посетителей','Filter visitors')}>
        {(Object.keys(filters) as VisitorQuery['filter'][]).map(key=>
          <button key={key} aria-pressed={query.filter===key} onClick={()=>browse({filter:key})}>
            {filters[key]} · {data.counts[key]}
          </button>)}
      </div>
      {!data.visitors.length && <p>{tr('Нет посетителей','No visitors')}</p>}
      {data.visitors.map((v,slot) => {
        const scope = target[v.id] ?? v.blocks[0]?.scope ?? 'all';
        const stopped = v.blocks.some(b => b.scope === scope);
        return <div className="admin-line admin-visitor" key={v.id}>
          <div>{showInsights ? <button type="button" className="admin-name" aria-expanded={expanded===v.id}
            onClick={()=>expand(expanded===v.id ? '' : v.id,slot)}>{v.name || tr('Гость','Guest')} · {v.id.slice(0,8)}</button>
            : <b>{v.name || tr('Гость','Guest')} · {v.id.slice(0,8)}</b>}
            <small>{v.online ? tr('В сети','Online') : tr('Не в сети','Offline')}</small>
            <p>{operations.filter(op => v.activity[op]).map(op => labels[op] + ' · ' + v.activity[op]).join(' / ')}</p>
            {v.blocks.map(b => <p className="admin-block" key={b.scope}>{labels[b.scope]} · {reasons()[b.reason]} · {expiry(b)}</p>)}
          </div>
          {showInsights && expanded===v.id && <VisitorDetails visitor={v} close={()=>expand('')} />}
          <div className="select-field"><select className="shelf-input" aria-label={tr('Область ограничения','Restriction scope')} value={scope}
            onChange={e => setTarget({...target, [v.id]:e.target.value as Scope})}>
            {(['all',...operations] as Scope[]).map(op => <option key={op} value={op}>{labels[op]}</option>)}
          </select></div>
          <button className="btn" disabled={busy} onClick={() => void change({id:v.id, scope, freeze:!stopped})}>
            {stopped ? tr('Разморозить','Unfreeze') : tr('Заморозить','Freeze')}</button>
        </div>;
      })}
      <VisitorPages page={data.page} pages={data.pages} turn={page=>browse({page})} />
      {showEvents && <details><summary>{tr('Последние ограничения','Recent restrictions')}</summary>
        {data.events.map((e,i) => <p key={i}>{new Date(e.at).toLocaleString()} · {e.id ? e.name + ' · ' + e.id.slice(0,8) : tr('Все посетители','All visitors')} · {labels[e.scope]} · {reasons()[e.reason]}</p>)}
      </details>}
      <div className="admin-line admin-logout">
        {confirmLogout ? <>
          <span>{tr('Завершить все входы администратора, включая этот?','End every admin session, including this one?')}</span>
          <button className="btn" onClick={()=>setConfirmLogout(false)}>{tr('Отмена','Cancel')}</button>
          <button className="btn primary" disabled={busy} onClick={()=>void logout(true)}>{tr('Выйти везде','Sign out everywhere')}</button>
        </> : <button className="btn" onClick={()=>setConfirmLogout(true)}>{tr('Выйти на всех устройствах','Sign out on all devices')}</button>}
      </div>
    </>}
  </section>;
}

export function AdminSection() {
  const state = useAccess();
  useLanguage();
  if (state?.admin) return <Controls />;
  if (!new URLSearchParams(location.search).has('admin')) return <p>{tr(
    'Для статистики администратор видит имя и номер браузера, время активности и количество действий. Текст и содержимое досок в статистику не входят.',
    'The administrator sees your display name, browser ID, active time and action counts. Statistics exclude text and board content.')}</p>;
  return state?.configured ? <SignIn /> : <p>{tr('Вход администратора не настроен.', 'Admin sign-in is not configured.')}</p>;
}

function Notice({block, pause, dismiss}: {block?: Block; pause?: boolean; dismiss?: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  const state = useAccess();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className="pop admin-alert" role="alertdialog" ref={ref} aria-labelledby="access-title"
    onCancel={e => { e.preventDefault(); dismiss?.(); }}>
    <h2 id="access-title">{pause ? tr('Технический перерыв','Maintenance in progress') : tr('Доступ приостановлен','Access paused')}</h2>
    {state?.refused && !pause ? <p>{tr('Вход для новых посетителей временно закрыт. Обратитесь к администратору.',
      'New visitors cannot enter at the moment. Contact the administrator.')}</p> : pause ? <p>{tr('Скоро вернёмся. Страница обновится автоматически.', 'We’ll be back soon. This page will update automatically.')}</p> :
      <>{block && <p>{scopes()[block.scope]} · {reasons()[block.reason]} · {expiry(block)}</p>}
        <p>{tr('Обратитесь к администратору и сообщите номер сеанса', 'Contact your administrator and share this session ID')} <b>{state?.id.slice(0,8)}</b>.</p></>}
    {dismiss && <button className="btn primary" onClick={dismiss}>{tr('Понятно','Got it')}</button>}
  </dialog>;
}

export function AccessGate({children, about, board}: {children: React.ReactNode; about:boolean; board:boolean}) {
  const state = useAccess();
  useLanguage();
  const [seen,setSeen] = useState('');
  const block = state?.blocks.find(b => b.scope === 'all') ?? state?.blocks.at(-1);
  const key = JSON.stringify(block);
  useEffect(() => { if (!block) setSeen(''); }, [key]);
  const [dismissed,setDismissed] = useState('');
  const announcement = state?.announcement;
  const message = announcement && announcement.id!==dismissed &&
    <aside className="pop admin-broadcast" role="status" translate="no">
      <b>{tr('Объявление администратора','Admin announcement')}</b>
      <div>{announcement.text}</div>
      <button className="btn" onClick={()=>setDismissed(announcement.id)}>{tr('Понятно','Got it')}</button>
    </aside>;
  if (!state || state.admin) return <>{children}{!about && message}</>;
  if (state.settings.paused || restricted('all',state)) {
    if (about && new URLSearchParams(location.search).has('admin')) return <div className="shelf-page"><AdminSection /></div>;
    return <Notice pause={state.settings.paused} block={block} />;
  }
  const stopped = board && (restricted('sync',state) || state.board === 'create');
  return <>
    {stopped ? <div className="shelf-page admin-return">
      <p>{state.board ? tr('Создание досок приостановлено','Creating boards is paused') : tr('Синхронизация приостановлена','Sync is paused')}</p>
      <a href="/">{tr('На главную','Home')}</a></div> : children}
    {message}
    {block && seen !== key && <Notice block={block} dismiss={() => setSeen(key)} />}
  </>;
}
