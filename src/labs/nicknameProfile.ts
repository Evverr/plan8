import { currentLocale } from '../i18n/english';
import { STRONG_SWATCHES } from '../model/types';
import { offlineApp } from '../offline';
import { readJSON, readText, writeText } from '../storage';

// The build flag also covers Render deployments with a custom domain.
export const nicknameOnly = !offlineApp && (import.meta.env?.PLAN_RENDER === true ||
  (typeof location !== 'undefined' && location.hostname?.endsWith('.onrender.com') === true));

const KEY = 'planx-nickname';
const names = {
  ru: ['Киви', 'Манго', 'Океан', 'Кедр', 'Маяк', 'Лотос', 'Комета', 'Панда', 'Лайм', 'Тукан', 'Клён', 'Лимон'],
  en: ['Kiwi', 'Mango', 'Ocean', 'Cedar', 'Beacon', 'Lotus', 'Comet', 'Panda', 'Lime', 'Toucan', 'Maple', 'Lemon'],
};
export const PEER_COLORS = STRONG_SWATCHES.filter(([key]) => key !== 'gray' && key !== 'graphite').map(([, color]) => color);
let sessionName: string | undefined;

export function saveNickname(value: string) {
  const name = value.trim().slice(0, 24);
  if (!name) return;
  sessionName = name;
  writeText(KEY, name);
}

export function nickname(): string {
  const saved = readText(KEY)?.trim();
  if (saved) return saved;
  if (sessionName) return sessionName;
  const words = names[currentLocale()];
  const name = words[Math.floor(Math.random() * words.length)] + ' ' + (10 + Math.floor(Math.random() * 90));
  saveNickname(name);
  return name;
}

export function authorName() {
  return nicknameOnly ? nickname() : readJSON<{ name?: string }>('planx-me')?.name;
}

// Derive the badge and cursor colour from the nickname without storing extra profile fields.
export function nicknameColor(name: string) {
  const hash = Array.from(name).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return PEER_COLORS[hash % PEER_COLORS.length];
}

export const nicknameInitial = (name: string) => (Array.from(name.trim())[0] || '?').toUpperCase();
