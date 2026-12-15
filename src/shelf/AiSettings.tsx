import { Switch } from '../ui/Switch';
import { useEffect, useState, type FormEvent } from 'react';
import { aiPreferences, type AiPreferences } from '../ai/session';
import { AiHelp } from './AiHelp';
import './ai-settings.css';

export function AiSettings() {
  const [settings, setSettings] = useState<AiPreferences>();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    aiPreferences({ action: 'list' }, controller.signal).then(setSettings).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, []);
  async function change(body: Record<string, unknown>) {
    setBusy(true);
    setError('');
    try {
      setSettings(await aiPreferences(body));
      setAdding(false);
      try { localStorage.setItem('planx-ai-settings-change', String(Date.now())); } catch { /* Focus also refreshes board tabs. */ }
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось сохранить настройки.'); }
    finally { setBusy(false); }
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void change({ action: 'add', url: fields.get('url'), model: fields.get('model'), key: fields.get('key') });
  }
  return <main className="page-view settings ai-preferences">
    <h1>Настройка AI</h1>
    <div className="ai-preferences-body">
      <p>Выберите помощника для звёздочки на доске. Можно включить одного помощника или выключить всех.</p>
      {settings?.providers.map(p => <div className="ai-provider-row" key={p.id}>
        <button type="button" disabled={busy} role="switch" aria-checked={p.id === settings.active}
          onClick={() => void change({ action: 'select', id: p.id === settings.active ? null : p.id })}>
          <span>{p.label}</span><Switch on={p.id === settings.active} decorative />
        </button>
        {p.removable && <button className="btn" disabled={busy} onClick={() => void change({ action: 'remove', id: p.id })}>Удалить</button>}
      </div>)}
      {error && <p role="alert">{error}</p>}
      {settings && (adding ? <form className="ai-provider-form" onSubmit={add}>
        <label>Адрес API<input type="url" name="url" required placeholder="https://example.com/v1/chat/completions" /></label>
        <label>Название модели<input name="model" required maxLength={200} /></label>
        <label>Ключ API (если нужен)<input type="password" name="key" autoComplete="off" /></label>
        <small>Подходит сервис с API, совместимым с OpenAI Chat Completions.</small>
        <div><button className="btn" type="button" disabled={busy} onClick={() => setAdding(false)}>Отмена</button>
          <button className="btn primary" disabled={busy}>Сохранить и включить</button>
          <AiHelp />
        </div>
      </form> : <div className="ai-add-row">
        <button className="btn" onClick={() => setAdding(true)}>Добавить помощника</button>
        <AiHelp />
      </div>)}
    </div>
  </main>;
}
