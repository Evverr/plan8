import { currentLocale } from '../i18n/english';
import { STRONG_SWATCHES } from '../model/types';
import { externalProfile, nicknameOnly, profileSnapshot } from './profileSource';
import { readJSON, readText, writeText } from '../storage';
import { freeNickname } from './nicknameWords';

export { nicknameOnly };

const KEY = 'planx-nickname';
const AUTO = 'planx-nickname-auto';
export const PEER_COLORS = STRONG_SWATCHES.filter(([key]) => key !== 'gray' && key !== 'graphite').map(([, color]) => color);
let sessionName: string | undefined;
let automatic: string | undefined;
let offlineName: string | undefined;
const assigned = new Set<()=>void>();

// Legacy saves do not distinguish generated names from edits. Preserve both verbatim.
export function nicknameRequest() {
  const name = readText(KEY)?.trim() || sessionName;
  const generated = readText(AUTO) || automatic;
  return name && name !== generated ? {name} : {preferred:name};
}

export function acceptNickname(name:string) {
  const saved = nicknameRequest();
  if (saved.name || saved.preferred===name) return;
  sessionName = automatic = name;
  writeText(AUTO,name);
  writeText(KEY,name);
  assigned.forEach(fn=>fn());
}

export function subscribeNickname(fn:()=>void) {
  assigned.add(fn);
  return ()=>{ assigned.delete(fn); };
}

export function saveNickname(value: string) {
  const name = value.trim().slice(0, 24);
  if (!name) return;
  sessionName = name;
  automatic = undefined;
  writeText(AUTO,null);
  writeText(KEY, name);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('planx:nickname-edited'));
}

export function nickname(): string {
  const saved = readText(KEY)?.trim();
  if (saved) return saved;
  if (sessionName) return sessionName;
  // A disconnected first visit must not turn its temporary name into a manual choice.
  return offlineName ??= freeNickname(currentLocale(),[]);
}

export function authorName() {
  if (externalProfile) return profileSnapshot().card?.name;
  return nicknameOnly ? nickname() : readJSON<{ name?: string }>('planx-me')?.name;
}

// Derive the badge and cursor colour from the nickname without storing extra profile fields.
export function nicknameColor(name: string) {
  const hash = Array.from(name).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return PEER_COLORS[hash % PEER_COLORS.length];
}

export const nicknameInitial = (name: string) => (Array.from(name.trim())[0] || '?').toUpperCase();
