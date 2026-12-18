import { useEscape } from '../ui/useEscape';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { SortHeading } from '../shelf/ShelfSort';
import { ago } from '../shelf/boards';
import { readText, writeText } from '../storage';
import { PanelIcon } from '../ui/PanelIcon';
import { REACTIONS } from './overlays';
import { RenderFeedback } from './RenderFeedback';
import { restricted, tr, useAccess } from './access';
import { Wishes, type Wish, type WishFeed, type WishSort } from './wishes';

/** A wish's menu: under the three dots at its right (shown with the pointer on it), «Удалить» and
 *  «Скрыть» (shown faintly; for now anyone's, later the admins' alone). */
function WishMenu({ wishes, w }: { wishes: WishFeed; w: Wish }) {
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open]);
  const row = (label: string, run: () => void) => (
    <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => { setOpen(false); run(); }}><span>{label}</span></button></div>
  );
  return (
    <div ref={ref} className={`wish-more-wrap ${open ? 'open' : ''}`}>
      <button className="wish-more" aria-label="Ещё" aria-expanded={open} onClick={() => setOpen(!open)}><PanelIcon name="more-vertical" /></button>
      {open && (
        <div className="board-menu wish-menu" role="menu" aria-label="Пожелание">
          {row('Удалить', () => wishes.remove(w.id))}
          {row(w.hidden ? 'Показать' : 'Скрыть', () => wishes.hide(w.id))}
        </div>
      )}
    </div>
  );
}

function WishLike({ wishes, w }: { wishes: WishFeed; w: Wish }) {
  const mine = w.rx.some((r) => r.emoji === REACTIONS[0] && r.mine);
  return (
    <button type="button" className="wish-like" aria-pressed={mine}
      aria-label={`${mine ? 'Убрать лайк' : 'Поставить лайк'}. Лайков: ${w.likes}`}
      onClick={() => wishes.react(w.id, REACTIONS[0])}>
      {w.likes > 0 && <span className="wish-count">{w.likes}</span>}
      <PanelIcon name="like" />
    </button>
  );
}

const categories = [
  { id: 'general', label: 'Общие вопросы' },
  { id: 'stickers', label: 'Стикеры' },
  { id: 'text', label: 'Работа с текстом' },
  { id: 'tasks', label: 'Задачи' },
  { id: 'shapes', label: 'Фигуры' },
  { id: 'documents', label: 'Документы' },
  { id: 'mind', label: 'Майнд-карты' },
  { id: 'tables', label: 'Таблицы' },
  { id: 'objects', label: 'Объекты' },
  { id: 'components', label: 'Компоненты' },
  { id: 'drawing', label: 'Рисование' },
  { id: 'emoji', label: 'Эмоджи' },
  { id: 'history', label: 'История' },
  { id: 'calls', label: 'Звонки' },
  { id: 'navigation', label: 'Ориентирование на доске' },
  { id: 'interface', label: 'Интерфейс' },
  { id: 'ai', label: 'AI-инструменты' },
  { id: 'files', label: 'Работа с файлами' },
  { id: 'other', label: 'Другое' },
];
const SORT_KEY = 'planx-wish-sort';
/** Wishes on a page; with more, page numbers under them. */
const PAGE = 40;
const SORT_OPTIONS = [{ id: 'likes', label: 'По лайкам' }, { id: 'new', label: 'По дате' }] as const;

/** "Wishlist" on the shelf page: a wish written in at the top, everyone's below, liked one each. */
export function WishlistPage({ feed, mode = 'wishlist' }: { feed?: WishFeed; mode?: 'wishlist' | 'discussion' } = {}) {
  const state = useAccess();
  const remote = !!state && !feed && mode === 'wishlist';
  const wishes = useMemo<WishFeed>(() => feed ?? (remote ? new RenderFeedback() : new Wishes()), [feed, remote]);
  const online = wishes instanceof RenderFeedback ? wishes : null;
  const disabled = !!online && restricted('feedback',state);
  const [sending,setSending] = useState(false);
  useEffect(() => () => { if (!feed) wishes.destroy(); }, [feed, wishes]);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => wishes.subscribe(redraw), [wishes]);
  const [newOnly,setNewOnly] = useState(() => !!online && !!state?.admin && new URLSearchParams(location.search).has('unread'));
  const unread = newOnly && !!state?.admin;
  const [category, setCategory] = useState(unread ? '' : categories[0].id);
  const [drafts, setDrafts] = useState<Record<string,string>>({});
  const text = drafts[category] ?? '';
  const setText = (value:string) => setDrafts(old => ({...old, [category]:value}));
  const sortKey = mode === 'discussion' ? 'planx-discussion-sort' : SORT_KEY;
  const [sort, setSort] = useState<WishSort>(() => (readText(sortKey) === 'new' ? 'new' : 'likes'));
  useEffect(() => writeText(sortKey, sort), [sort, sortKey]);
  const [page, setPage] = useState(0);
  const heading = useRef<HTMLDivElement>(null);
  const discussion = mode === 'discussion';
  const title = discussion ? 'Сообщения' : SORT_OPTIONS.find(option => option.id === sort)!.label;
  const readAll = !discussion && category === '';
  const selectCategory = (id: string) => { setNewOnly(false); setCategory(id); setPage(0); };

  // A new wish is on the first page (by date, at its top).
  useEffect(() => { online?.setPage(sort, category, page, unread); }, [online, sort, category, page, unread]);
  const add = async () => {
    if (readAll || disabled || sending || !text.trim()) return;
    if (online) {
      setSending(true);
      const sent = await online.add(text, category);
      setSending(false);
      if (!sent) return;
    } else wishes.add(text, discussion ? undefined : category);
    setText('');
    setPage(0);
  };
  const all = wishes.list(sort);
  const list = discussion || readAll ? all : all.filter(w => w.category === category);
  const count = online?.total ?? list.length;
  const pages = Math.ceil(count / PAGE), at = Math.min(page, Math.max(0, pages - 1));
  const renderWish = (w: Wish) => (
    <li key={w.id} className={`wish ${w.hidden ? 'hidden' : ''}`}>
      <p className="wish-body">{w.text}</p>
      {(!online || state?.admin) && <WishMenu wishes={wishes} w={w} />}
      <span className={readAll ? 'wish-meta with-category' : 'wish-meta'}>
        {w.by && <span translate="no">{w.by} · </span>}{ago(w.at)}
        {readAll && <> · <span>{categories.find(c => c.id === w.category)?.label ?? categories[0].label}</span></>}
      </span>
      {!disabled && <WishLike wishes={wishes} w={w} />}
    </li>
  );
  const turn = (n: number) => { setPage(n); heading.current?.scrollIntoView({ block: 'start' }); };
  return (
    <div className="wishlist">
      <form className="wish-form" onSubmit={(e) => { e.preventDefault(); add(); }}>
        {!discussion && <div className="wish-filters">
          <label className="wish-category select-field">
            {/* A base-select measures just the current choice. Size the field from all translated labels. */}
            {categories.map(c => <span key={c.id} aria-hidden="true" className={category === c.id ? 'selected' : undefined}>{c.label}</span>)}
            <select className="shelf-input" aria-label="Категория обратной связи" value={category} onChange={e => selectCategory(e.target.value)}>
              <option value="" hidden disabled />
              {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <button type="button" className="wish-read-all" aria-pressed={readAll} onClick={() => selectCategory('')}>Читать все</button>
        </div>}
        {disabled && <p role="status">{tr('Приём отзывов приостановлен', 'Feedback is paused')}</p>}
        {online?.error && <p role="alert">{online.error}</p>}
        <textarea value={text} readOnly={readAll || sending || disabled}
          placeholder={discussion ? 'Что обсудим?' : readAll ? 'Выберите категорию, чтобы оставить отзыв' : 'Чего не хватает в Plan?'}
          aria-label={discussion ? 'Сообщение' : 'Пожелание'} rows={3} maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add(); } }} />
        <button className="btn primary" type="submit" disabled={readAll || disabled || sending || !text.trim()}>Отправить</button>
      </form>
      {unread && online && <div className="admin-line admin-new" translate="no">
        <b>{tr('Новые отзывы','Unread feedback')} · {count}</b>
        <button type="button" className="btn" disabled={sending || !all.length} onClick={async()=>{
          setSending(true);
          try { if (await online.markRead()) setPage(0); } finally { setSending(false); }
        }}>{tr('Отметить страницу прочитанной','Mark page as read')}</button>
      </div>}
      <div className="wish-head" ref={heading}>
        <SortHeading title={title + (count ? ` · ${count}` : '')}
          label="Сортировка сообщений" options={SORT_OPTIONS} sort={sort}
          onSort={(value) => { setSort(value); setPage(0); }} />
      </div>
      {!list.length && <p className="wish-empty">{unread ? tr('Нет новых отзывов','No unread feedback') : discussion ? 'Пока пусто. Начните обсуждение.' : 'Пока пусто. Напишите первое пожелание.'}</p>}
      <ul className="wish-list">
        {(online ? list : list.slice(at * PAGE, (at + 1) * PAGE)).map(renderWish)}
      </ul>
      {pages > 1 && (
        <nav className="wish-pages" aria-label="Страницы">
          <button disabled={at === 0} aria-label="Назад" onClick={() => turn(at - 1)}>‹</button>
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} className={i === at ? 'on' : ''} aria-current={i === at ? 'page' : undefined} onClick={() => turn(i)}>{i + 1}</button>
          ))}
          <button disabled={at === pages - 1} aria-label="Дальше" onClick={() => turn(at + 1)}>›</button>
        </nav>
      )}
    </div>
  );
}
