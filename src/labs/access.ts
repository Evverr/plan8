import { useSyncExternalStore } from 'react';
import { currentLocale, subscribeLocale } from '../i18n/english';
import { endpoint, MB, type Scope, type Status } from './accessTypes';
import { acceptNickname, nicknameRequest, nicknameOnly } from './nicknameProfile';

export const tr = (ru: string, en: string) => currentLocale() === 'en' ? en : ru;
export const useLanguage = () => useSyncExternalStore(subscribeLocale, currentLocale);
let current: Status | null = null;
const listeners = new Set<() => void>();
export const access = () => current;
export const useAccess = () => useSyncExternalStore(fn => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}, access);

export async function api<T>(method: string, body: object = {}): Promise<T> {
  const r = await fetch(endpoint + method, { method:'POST', headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify(body), cache:'no-store', mode:'same-origin', signal:AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

let generation = 0;
let lastInput = 0;
export async function refreshAccess() {
  if (!nicknameOnly || (import.meta.env.DEV && import.meta.env.PLAN_ACCESS !== true)) return;
  const n = ++generation;
  const board = new URLSearchParams(location.search).get('board');
  try {
    const visible = !document.hidden;
    const working = visible && document.hasFocus() && Date.now()-lastInput < 60000;
    const next = await api<Status>('session', { ...nicknameRequest(), locale:currentLocale(), board, visible, working });
    if (n !== generation || !next.id) return;
    if (next.nickname) acceptNickname(next.nickname);
    if (JSON.stringify(current) !== JSON.stringify(next)) {
      current = next;
      listeners.forEach(fn => fn());
    }
  } catch { /* Leave the last policy in effect while offline. */ }
}

export function observeAccess() {
  if (!nicknameOnly || (import.meta.env.DEV && import.meta.env.PLAN_ACCESS !== true)) return;
  const activity = () => { lastInput = Date.now(); };
  const signals = ['pointerdown','keydown','wheel','touchstart'];
  for (const event of signals) window.addEventListener(event,activity,{capture:true,passive:true});
  document.addEventListener('visibilitychange',refreshAccess);
  const timer = window.setInterval(refreshAccess, 10000);
  window.addEventListener('focus', refreshAccess);
  window.addEventListener('planx:nickname-edited',refreshAccess);
  window.addEventListener('popstate', refreshAccess);
  return () => {
    clearInterval(timer);
    for (const event of signals) window.removeEventListener(event,activity,true);
    document.removeEventListener('visibilitychange',refreshAccess);
    window.removeEventListener('focus', refreshAccess);
    window.removeEventListener('planx:nickname-edited',refreshAccess);
    window.removeEventListener('popstate', refreshAccess);
  };
}

export function restricted(scope: Scope, s = current) {
  if (!s || s.admin) return false;
  return !!s.refused || s.settings.paused || s.blocks.some(b => b.scope === 'all' || b.scope === scope)
    || ((scope === 'feedback' || scope === 'create' || scope === 'uploads') && (!s.settings[scope] || s.settings.readOnly));
}
export function warn(text: string) {
  window.dispatchEvent(new CustomEvent('planx:toast', { detail:{ text, bottom:true } }));
}
export function checkFiles(files: File[]) {
  if (!current || !files.length) return true;
  if (restricted('uploads')) warn(tr('Загрузка файлов приостановлена', 'File uploads are paused'));
  else if (files.length > 10) warn(tr('Выберите до 10 файлов за раз', 'Choose up to 10 files at once'));
  else if (files.some(f => f.size > current!.quotas.uploads * MB)) {
    warn(tr('Максимальный размер файла — ', 'Maximum file size is ') + current.quotas.uploads + tr(' МБ',' MB'));
  } else return true;
  return false;
}
