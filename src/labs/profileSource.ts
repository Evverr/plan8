import { offlineApp } from '../offline';

// Render also supports custom domains. Never opt a nickname-only installation into profiles.
export const nicknameOnly = !offlineApp && (import.meta.env?.PLAN_RENDER === true ||
  (typeof location !== 'undefined' && location.hostname?.endsWith('.onrender.com') === true));
export const externalProfile = !offlineApp && !nicknameOnly && typeof document !== 'undefined' &&
  !!document.querySelector?.('meta[name="plan-profile"][content="external"]');

export interface ProfileCard {
  name: string;
  photo?: string;
  role: string;
  email: string;
  phone: string;
  zone: string;
  pending: boolean;
}

// Presence is client-controlled. Only ever load portraits from the local avatar route.
export function portraitPath(value: unknown, expectedId?: string): string | undefined {
  if (typeof value !== 'string') return;
  const match = /^\/avatar\?id=(\d{1,20})(?:&v=\d{1,20})?$/.exec(value);
  if (match && (!expectedId || match[1] === expectedId)) return value;
}

export function parseProfile(data: unknown): ProfileCard | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !/^\d{1,20}$/.test(raw.id)) return null;
  const text = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 256) : '';
  return {
    name: text(raw.name).slice(0, 80), photo: portraitPath(raw.photo, raw.id),
    role: text(raw.role), email: text(raw.email), phone: text(raw.phone), zone: text(raw.zone),
    pending: raw.pending === true,
  };
}

type State = { card: ProfileCard | null; status: 'loading' | 'ready' | 'signed-out' | 'error' };
const initial: State = { card: null, status: 'loading' };
let state = initial;
const listeners = new Set<() => void>();
let request: AbortController | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
export const profileSnapshot = () => state;
function publish(next: State) {
  state = next;
  listeners.forEach(fn => fn());
}

function reset() {
  clearTimeout(timer);
  request?.abort();
  request = undefined;
  publish(initial);
}

// The first reply can arrive before the portal has returned its card or fetched the photo.
async function readProfile(attempt = 0, fresh = false) {
  if (!externalProfile || !listeners.size) return;
  clearTimeout(timer);
  request?.abort();
  const current = request = new AbortController();
  const timeout = setTimeout(() => current.abort(), 15000);
  let next: State;
  try {
    const res = await fetch(fresh ? '/whoami?fresh=1' : '/whoami', {
      credentials: 'same-origin', headers: { Accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: current.signal,
    });
    if (res.status === 401 || res.status === 403) next = { card: null, status: 'signed-out' };
    else {
      if (!res.ok) throw Error();
      const card = parseProfile(await res.json());
      next = { card, status: card ? 'ready' : 'error' };
    }
  } catch {
    next = { card: null, status: 'error' };
  } finally {
    clearTimeout(timeout);
  }
  if (request !== current) return;
  request = undefined;
  const pending = next.card?.pending && attempt < 20;
  timer = setTimeout(() => void readProfile(pending ? attempt + 1 : 0),
    pending ? Math.min(1000 * 2 ** attempt, 15000) : 60000);
  publish(next);
}

export function refreshProfile() {
  reset();
  void readProfile(0, true);
}
function revalidate() {
  if (document.visibilityState !== 'hidden') void readProfile();
}
export function subscribeProfile(listener: () => void): () => void {
  if (!externalProfile) return () => {};
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener('focus', revalidate);
    window.addEventListener('pageshow', revalidate);
    window.addEventListener('pagehide', reset);
    void readProfile();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    window.removeEventListener('focus', revalidate);
    window.removeEventListener('pageshow', revalidate);
    window.removeEventListener('pagehide', reset);
    reset();
  };
}
