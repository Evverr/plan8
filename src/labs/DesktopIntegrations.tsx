import { useEffect, useRef, useState } from 'react';
import { currentLocale, interfaceText } from '../i18n/english';
import { PanelIcon } from '../ui/PanelIcon';
import { Switch } from '../ui/Switch';
import { desktopEvent } from './desktopTools';
import './desktop-integrations.css';

type Item = { id: string; label: string; hint: string; on: boolean; disabled: boolean };
type Catalog = { pending: boolean; groups: { label: string; hint?: string; items: Item[] }[] };

// Preserve the original text when copying. Never render HTML or load embedded resources.
function SkillSource({ text }: { text: string }) {
  return <div className="skill-source">{text.split(/(^#{1,6} [^\n]+|\*\*[^*\n]+\*\*)/gm).map((part, index) => {
    if (index % 2 === 0) return part;
    const heading = part.startsWith('#');
    const n = heading ? part.indexOf(' ') : 2;
    return <strong key={index} className={heading ? 'skill-heading' : undefined}>
      <span className="skill-mark">{part.slice(0, n)}</span>{heading ? part.slice(n) : part.slice(n, -n)}
      {!heading && <span className="skill-mark">**</span>}
    </strong>;
  })}</div>;
}

function SkillPreview({ item, close }: { item: Item; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState<string | null>();
  const en = currentLocale() === 'en';
  useEffect(() => {
    let active = true;
    dialog.current?.showModal();
    void desktopEvent<{ text: string }>({ type: 'skill-preview', id: item.id }).then(result => {
      if (active) setText(result?.text ?? null);
    });
    return () => { active = false; };
  }, [item.id]);
  return <dialog ref={dialog} className="modal ai-help skill-preview" aria-label={item.label} translate="no"
    onClose={close} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
    <div className="modal-head">
      <h2>{item.label}</h2>
      <button type="button" className="ib" aria-label={interfaceText('Закрыть')}
        onClick={() => dialog.current?.close()}><PanelIcon name="cross" /></button>
    </div>
    <div className="modal-body" tabIndex={0}>
      <p className="skill-summary">{item.hint}</p>
      {text === undefined ? <p role="status">{en ? 'Loading…' : 'Загрузка…'}</p>
        : !text ? <p role="alert">{en ? 'Could not read the skill.' : 'Не удалось прочитать навык.'}</p>
        : <SkillSource text={text} />}
    </div>
  </dialog>;
}

export function DesktopIntegrations() {
  const lang = currentLocale();
  const en = lang === 'en';
  const [scope, setScope] = useState('');
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<Catalog | null>();
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Item>();
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load(scan: boolean) {
      const next = await desktopEvent<Catalog>({ type: 'integrations', lang, scan });
      if (!live) return;
      setCatalog(next);
      if (next?.pending) timer = setTimeout(() => void load(false), 1000);
    }
    void load(true);
    return () => { live = false; clearTimeout(timer); };
  }, [lang, revision]);
  async function toggle(item: Item) {
    setSaving(true);
    const next = await desktopEvent<Catalog>({ type: 'integrations', lang, id: item.id, on: !item.on });
    setSaving(false);
    if (next) setCatalog(next);
  }
  const filter = query.trim().toLowerCase();
  const groups = catalog?.groups.map(group => ({ ...group, items: group.items.filter(item =>
    (!scope || (scope === 'on' ? item.on : item.id.startsWith(scope))) &&
    [item.label, item.hint, group.label].some(s => s.toLowerCase().includes(filter))) })).filter(g => g.items.length);
  const search = en ? 'Find a service or skill' : 'Найти сервис или навык';
  return <main className="page-view settings desktop-integrations">
    <h1>Интеграции</h1>
    <div className="integrations-body">
      <p>{en ? 'For Codex on this Mac. Only reading is allowed. Requested content is sent to Codex with your question.'
        : 'Для Codex на этом Маке. Доступ только на чтение. Запрошенные данные передаются в Codex вместе с вопросом.'}</p>
      <div className="integrations-search">
        <input type="search" autoComplete="off" aria-label={search} placeholder={search}
          value={query} onChange={event => setQuery(event.target.value)} />
        <button type="button" disabled={catalog?.pending || saving} onClick={() => setRevision(n => n + 1)}>
          {en ? 'Refresh' : 'Обновить'}
        </button>
      </div>
      <div className="integrations-filters">
        {Object.entries(en ? { '': 'All', 'service:': 'Services', 'skill:': 'Skills', on: 'Enabled' }
          : { '': 'Все', 'service:': 'Сервисы', 'skill:': 'Навыки', on: 'Включённые' }).map(([key, label]) =>
          <button key={key} type="button" aria-pressed={scope === key} onClick={() => setScope(key)}>{label}</button>)}
      </div>
      {catalog === null ? <p role="alert">{en ? 'Unable to load the list.' : 'Не удалось загрузить список.'}</p>
        : !groups ? <p role="status">{en ? 'Loading…' : 'Загрузка…'}</p>
        : !groups.length ? <p role="status">{en ? 'No matches' : 'Ничего не найдено'}</p>
        : groups.map(group => <section key={group.label}>
          <h2 className="settings-title">{group.label}</h2>
          {group.hint && <p>{group.hint}</p>}
          <div className="settings-list labs-list">
            {group.items.map(item => item.id.startsWith('skill:') ?
              <div className="settings-row skill-row" key={item.id}>
                <span>
                  <b>
                    <button type="button" className="skill-toggle" disabled={saving} role="switch"
                      aria-checked={item.on} onClick={() => void toggle(item)}>{item.label}</button>
                    <button type="button" className="skill-read" aria-haspopup="dialog"
                      aria-label={(en ? 'Read skill ' : 'Прочитать навык ') + item.label}
                      onClick={() => setPreview(item)}><PanelIcon name="book-open" /></button>
                  </b>
                  <i>{item.hint}</i>
                </span>
                <Switch on={item.on} decorative />
              </div> : <button type="button" className="settings-row" key={item.id}
              disabled={item.disabled || saving} role="switch" aria-checked={item.on} onClick={() => void toggle(item)}>
              <span><b>{item.label}</b><i>{item.hint}</i></span>
              {!item.disabled && <Switch on={item.on} decorative />}
            </button>)}
          </div>
        </section>)}
    </div>
    {preview && <SkillPreview item={preview} close={() => setPreview(undefined)} />}
  </main>;
}
