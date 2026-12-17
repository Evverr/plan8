import { useEffect, useRef, useState } from 'react';
import { Switch } from '../ui/Switch';
import { api, refreshAccess, restricted, tr, useAccess, useLanguage } from './access';
import { limits, MB, operations, type Block, type Dashboard, type Quotas, type Scope, type SwitchName } from './accessTypes';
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

function Controls() {
  const [data,setData] = useState<Dashboard>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [filter,setFilter] = useState('');
  const [target,setTarget] = useState<Record<string,Scope>>({});
  const request = useRef(0);
  const showEvents = useLabs().adminEvents;
  async function load() {
    const id = ++request.current;
    try {
      const report = await api<Dashboard>('report');
      if (id === request.current) { setData(report); setError(''); }
    } catch { setError(unavailable()); void refreshAccess(); }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(load, 8000);
    return () => { clearInterval(timer); request.current++; };
  }, []);
  async function change(body: object) {
    setBusy(true);
    try {
      await api('change',body);
      await Promise.all([load(),refreshAccess()]);
    } catch { setError(tr('Изменение не сохранено. Проверьте значение и подключение.', 'Change not saved. Check the value and your connection.')); }
    finally { setBusy(false); }
  }
  const labels = scopes();
  const switches: Record<SwitchName,string> = {
    paused:tr('Приостановить План','Pause Plan'), readOnly:tr('Только просмотр','View only'),
    feedback:tr('Принимать отзывы','Accept feedback'), create:tr('Разрешить новые доски','Allow new boards'),
    uploads:tr('Разрешить загрузку файлов','Allow file uploads'), auto:tr('Автоматическая заморозка','Automatic freeze'),
  };
  const names: Record<keyof Quotas,string> = {
    feedback:tr('Отзывов в минуту','Posts per minute'), create:tr('Досок в минуту','Boards per minute'),
    uploads:tr('Файл, МБ','File, MB'), board:tr('Доска, МБ','Board, MB'),
  };
  const query = filter.trim().toLowerCase();
  const visitors = data?.visitors.filter(v => (v.name + ' ' + v.id).toLowerCase().includes(query)) ?? [];
  return <section className="plan-admin" translate="no">
    <div className="admin-line"><h2>{tr('Администрирование','Administration')}</h2>
      <button className="btn" onClick={async () => {
        try { await api('logout'); location.replace('?page=about'); } catch { setError(unavailable()); }
      }}>{tr('Выйти','Sign out')}</button></div>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <dl className="admin-stats">{[
        [tr('Сейчас онлайн','Online now'), data.online], [tr('Открыто досок','Active boards'), data.active],
        [tr('Досок на сервере','Saved boards'), data.boards],
        [tr('Занято на диске','Disk usage'), (data.bytes / MB).toFixed(1) + tr(' МБ',' MB')],
        [tr('Отзывов за сутки','Posts in 24 h'), data.today], [tr('Превышений с запуска','Violations since startup'), data.denied],
      ].map(([name,num]) => <div key={name}><dt>{name}</dt><dd>{num}</dd></div>)}</dl>
      <h3>{tr('Доступ посетителей','Visitor access')}</h3>
      {data.surges.map(b => <div className="admin-line" key={b.scope}>
        <p className="admin-block">{labels[b.scope]} · {reasons().surge} · {expiry(b)}</p>
        <button className="btn" disabled={busy} onClick={() => void change({scope:b.scope,resume:true})}>{tr('Разморозить','Unfreeze')}</button>
      </div>)}
      <div className="admin-grid">{(Object.keys(switches) as SwitchName[]).map(setting =>
        <button className="admin-line" role="switch" key={setting} aria-checked={data.settings[setting]} disabled={busy}
          onClick={() => void change({setting, value:!data.settings[setting]})}>
          {switches[setting]}<Switch decorative on={data.settings[setting]} /></button>)}</div>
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
      <h3>{tr('Посетители и действия','Visitors and activity')}</h3>
      <p>{tr('Сеансы за последние 30 минут и все замороженные. Номер отличает браузеры с одинаковым именем. Ручная заморозка действует до снятия.',
        'Sessions in the past 30 minutes and all frozen sessions. The ID distinguishes browsers with the same name. Manual freezes last until lifted.')}</p>
      <input className="shelf-input" type="search" aria-label={tr('Поиск посетителя','Find a visitor')}
        placeholder={tr('Имя или номер','Name or ID')} value={filter} onChange={e => setFilter(e.target.value)} />
      {!visitors.length && <p>{tr('Нет посетителей','No visitors')}</p>}
      {visitors.map(v => {
        const scope = target[v.id] ?? v.blocks[0]?.scope ?? 'all';
        const stopped = v.blocks.some(b => b.scope === scope);
        return <div className="admin-line admin-visitor" key={v.id}>
          <div><b>{v.name || tr('Гость','Guest')} · {v.id.slice(0,8)}</b>
            <small>{v.last > Date.now() - 45000 ? tr('В сети','Online') : tr('Не в сети','Offline')}</small>
            <p>{operations.filter(op => v.activity[op]).map(op => labels[op] + ' · ' + v.activity[op]).join(' / ')}</p>
            {v.blocks.map(b => <p className="admin-block" key={b.scope}>{labels[b.scope]} · {reasons()[b.reason]} · {expiry(b)}</p>)}
          </div>
          <div className="select-field"><select className="shelf-input" aria-label={tr('Область ограничения','Restriction scope')} value={scope}
            onChange={e => setTarget({...target, [v.id]:e.target.value as Scope})}>
            {(['all',...operations] as Scope[]).map(op => <option key={op} value={op}>{labels[op]}</option>)}
          </select></div>
          <button className="btn" disabled={busy} onClick={() => void change({id:v.id, scope, freeze:!stopped})}>
            {stopped ? tr('Разморозить','Unfreeze') : tr('Заморозить','Freeze')}</button>
        </div>;
      })}
      {showEvents && <details><summary>{tr('Последние ограничения','Recent restrictions')}</summary>
        {data.events.map((e,i) => <p key={i}>{new Date(e.at).toLocaleString()} · {e.id ? e.name + ' · ' + e.id.slice(0,8) : tr('Все посетители','All visitors')} · {labels[e.scope]} · {reasons()[e.reason]}</p>)}
      </details>}
    </>}
  </section>;
}

export function AdminSection() {
  const state = useAccess();
  useLanguage();
  if (state?.admin) return <Controls />;
  if (!new URLSearchParams(location.search).has('admin')) return null;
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
    {pause ? <p>{tr('Скоро вернёмся. Страница обновится автоматически.', 'We’ll be back soon. This page will update automatically.')}</p> :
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
  if (!state || state.admin) return children;
  if (state.settings.paused || restricted('all',state)) {
    if (about && new URLSearchParams(location.search).has('admin')) return <div className="shelf-page"><AdminSection /></div>;
    return <Notice pause={state.settings.paused} block={block} />;
  }
  const stopped = board && (restricted('sync',state) || state.board === 'create');
  return <>
    {stopped ? <div className="shelf-page admin-return">
      <p>{state.board ? tr('Создание досок приостановлено','Creating boards is paused') : tr('Синхронизация приостановлена','Sync is paused')}</p>
      <a href="/">{tr('На главную','Home')}</a></div> : children}
    {block && seen !== key && <Notice block={block} dismiss={() => setSeen(key)} />}
  </>;
}
