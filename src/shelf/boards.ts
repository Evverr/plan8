import { offlineApp } from '../offline';
import { darkThemeOn } from '../labs/theme';
import { currentLocale, interfaceText } from '../i18n/english';
import { readJSON, readText, writeJSON, writeText } from '../storage';
import { LIGHT_COLORS, LIGHT_SWATCHES } from '../model/types';

/**
 * Boards and folders are always readable locally. The development server on 5191
 * can additionally sync the catalogue between browsers (labs/sharedShelf.ts).
 */

export interface BoardEntry {
  /** Bundled example, including after its pending copy becomes a live document. */
  starter?: { key: string; language: 'ru' | 'en' };
  trashedAt?: number;
  id: string;
  title: string;
  defaultTitle?: string;
  /** The folder it's in; none (or a folder since deleted) is the top of the shelf. */
  folder?: string | null;
  created: number;
  /** When it was last opened here, and last changed (by anyone, seen here). */
  opened: number;
  edited: number;
  /** How many things are on it, as last seen. */
  items: number;
  pinned?: boolean;
  /** The home card corner, from the sticker fill palette. */
  color?: string;
}

export interface FolderEntry {
  trashedAt?: number;
  id: string;
  title: string;
  defaultTitle?: string;
  color: string;
  /** The folder it's in, or none at the top. */
  parent?: string | null;
  created: number;
  opened: number;
}

export type SortBy = 'opened' | 'edited' | 'created' | 'title';

export const SORTS: { id: SortBy; label: string }[] = [
  { id: 'opened', label: 'Недавнее' },
  { id: 'edited', label: 'Недавно изменённые' },
  { id: 'created', label: 'Новые' },
  { id: 'title', label: 'По названию' },
];

export const FOLDER_PALETTE = {
  blue: { color: '#3985E4', name: 'Синяя' },
  yellow: { color: '#EEAD30', name: 'Жёлтая' },
  pink: { color: '#E95581', name: 'Розовая' },
  purple: { color: '#8C65CF', name: 'Фиолетовая' },
  green: { color: '#4AAE83', name: 'Зелёная' },
  gray: { color: '#6E788E', name: 'Серая' },
  brown: { color: '#C68E4D', name: 'Крафт' },
  red: { color: '#F05A5A', name: 'Красная' },
};
export const FOLDER_COLORS = Object.values(FOLDER_PALETTE);

const KEY = 'planx-boards', FOLDERS = 'planx-folders', THUMB = 'planx-thumb-';
// Freeze the appearance of legacy cards even if the palette for new boards changes.
const LEGACY_PAGE_COLORS: Record<string, string> = {
  '#E2E4E9': '#DBDBDB', '#C4C8D0': '#DBDBDB', '#B5B5B5': '#DBDBDB',
  '#D1FAF8': LIGHT_COLORS.teal,
  '#FFE27A': '#FFEEC3', '#FFBC78': '#FCE2C6',
  '#FFA8C8': '#FAC8EE', '#CDBBFF': '#D6CAFD',
  '#A6D4FF': '#C6E4FE', '#B0E6A6': '#D6F5D7',
};
export const pageColor = (color?: string): string => {
  if (!color) return LIGHT_COLORS.gray;
  const hex = LIGHT_COLORS[color] ?? color.toUpperCase();
  return LEGACY_PAGE_COLORS[hex] ?? (/^#[\da-f]{6}$/i.test(hex) ? hex : LIGHT_COLORS.gray);
};

const CARD_COLOR_INDEX = 'planx-card-color-index';
export const PAGE_COLORS = LIGHT_SWATCHES.filter(([key]) => !['graphite', 'purple', 'pink'].includes(key));
const CARD_COLOR_KEYS = ['blue', 'green', 'orange', 'gray', 'pink', 'yellow', 'purple', 'teal', 'red'] as const;
export const CARD_COLORS = CARD_COLOR_KEYS.map((key) => LIGHT_COLORS[key]);

/** Pick the next shelf card colour in the fixed sequence. Existing cards keep their saved colour. */
export function nextCardColor(): string {
  const raw = Number.parseInt(readText(CARD_COLOR_INDEX) ?? '', 10);
  const index = Number.isInteger(raw) && raw >= 0 ? raw % CARD_COLORS.length : 0;
  const color = CARD_COLORS[index];
  writeText(CARD_COLOR_INDEX, String((index + 1) % CARD_COLORS.length));
  return color;
}

export const randomColor = () => FOLDER_COLORS[Math.floor(Math.random() * FOLDER_COLORS.length)].color;

/** The boards as kept, or null before this browser has ever had a shelf. */
export function readShelf(): BoardEntry[] | null {
  const list = readJSON<BoardEntry[]>(KEY);
  return Array.isArray(list) ? list : null;
}

export function writeShelf(list: BoardEntry[]): void {
  writeJSON(KEY, list);
  window.dispatchEvent(new Event('planx:shelf'));
}

export function readFolders(): FolderEntry[] {
  const list = readJSON<FolderEntry[]>(FOLDERS);
  return Array.isArray(list) ? list : [];
}

export function writeFolders(list: FolderEntry[]): void {
  writeJSON(FOLDERS, list);
  window.dispatchEvent(new Event('planx:shelf'));
}

export function newEntry(id: string, patch: Partial<BoardEntry> = {}, now = Date.now()): BoardEntry {
  return { id, title: '', created: now, opened: now, edited: now, items: 0, ...patch };
}

/** Changes one board on the shelf, putting it there first if it isn't. */
export function updateEntry(id: string, patch: Partial<BoardEntry>): BoardEntry {
  // An already open tab must not re-add a board permanently removed from this browser.
  if ((readJSON<string[]>('planx-deleted-boards') ?? []).includes(id)) return newEntry(id, patch);
  const list = readShelf() ?? [];
  const at = list.findIndex((b) => b.id === id);
  // Only an explicit colour choice can replace a saved corner.
  const color = patch.color || list[at]?.color || nextCardColor();
  const next = at < 0 ? newEntry(id, { ...patch, color }) : { ...list[at], ...patch, color };
  if (at < 0) list.push(next);
  else list[at] = next;
  writeShelf(list);
  return next;
}

export function removeEntry(id: string): void {
  writeShelf((readShelf() ?? []).filter((b) => b.id !== id));
}

/** The shelf mirrors the document title. Preserve localisation until a demo is actually renamed. */
export function syncShelfTitle(id: string, title: string, explicit = false): void {
  const entry = readShelf()?.find(b => b.id === id);
  if (!entry || (entry.title === title && !(explicit && entry.defaultTitle))) return;
  updateEntry(id, { title, defaultTitle: undefined });
}

export function addFolder(id: string, patch: Partial<FolderEntry>, now = Date.now()): FolderEntry {
  const f: FolderEntry = { id, title: '', color: randomColor(), parent: null, created: now, opened: now, ...patch };
  writeFolders([...readFolders(), f]);
  return f;
}

export function updateFolder(id: string, patch: Partial<FolderEntry>): void {
  writeFolders(readFolders().map((f) => (f.id === id ? { ...f, ...patch } : f)));
}

/** Deletes a folder; what was in it moves up into the folder it was in. */
export function removeFolder(id: string): void {
  const folders = readFolders(), gone = folders.find((f) => f.id === id);
  if (!gone) return;
  const up = gone.parent ?? null;
  writeFolders(folders.filter((f) => f.id !== id).map((f) => (f.parent === id ? { ...f, parent: up } : f)));
  writeShelf((readShelf() ?? []).map((b) => (b.folder === id ? { ...b, folder: up } : b)));
}

/** The folder a board or folder is really in: none when it names a folder that's gone. */
export function placeOf(parent: string | null | undefined, folders: FolderEntry[]): string | null {
  return parent && folders.some((f) => f.id === parent) ? parent : null;
}

export const MAX_ROOT_FOLDERS = offlineApp ? 4 : 5;

/** Missing or trashed parents put a folder back on the home shelf. */
export function rootFolderCount(folders: FolderEntry[]): number {
  const active = folders.filter(f => !f.trashedAt);
  const ids = new Set(active.map(f => f.id));
  return active.filter(f => !f.parent || !ids.has(f.parent)).length;
}

/** The folders from the top down to this one, itself included. */
export function pathTo(id: string | null, folders: FolderEntry[]): FolderEntry[] {
  const out: FolderEntry[] = [];
  const seen = new Set<string>();
  for (let f = folders.find((x) => x.id === id); f && !seen.has(f.id); f = folders.find((x) => x.id === f!.parent)) {
    seen.add(f.id);
    out.unshift(f);
  }
  return out;
}

/** This folder and every folder inside it, however deep: where it can't be moved into. */
export function withInside(id: string, folders: FolderEntry[]): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of folders) if (f.parent && out.has(f.parent) && !out.has(f.id)) { out.add(f.id); grew = true; }
  }
  return out;
}

/** The boards in a folder or any folder inside it. */
export function boardsInside(id: string, boards: BoardEntry[], folders: FolderEntry[]): BoardEntry[] {
  const all = withInside(id, folders);
  return boards.filter((b) => b.folder && all.has(b.folder));
}

/** Show older square pictures until the visible tile gets its rectangular replacement. */
const squareKey = (id: string, dark: boolean) => `${THUMB}${dark ? 'dark' : 'light'}:${id}`;
const thumbKey = (id: string, dark: boolean) => `${squareKey(id, dark)}:v2`;
export const currentThumb = (id: string, dark: boolean) => readText(thumbKey(id, dark));
export const readThumb = (id: string, dark = darkThemeOn()) => currentThumb(id, dark) ?? readText(squareKey(id, dark));
export const tileThumb = (id: string, dark: boolean) => readThumb(id, dark) ?? readThumb(id, !dark) ?? readText(THUMB + id);

/** A second rendering of the same board keeps both themes. Invalidate stale pictures on edits. */
export function writeThumb(id: string, url: string | null, { dark = darkThemeOn(), alternate = false } = {}): void {
  if (!url || (!alternate && currentThumb(id, dark) !== url)) {
    writeText(thumbKey(id, !dark), null);
    writeText(squareKey(id, !dark), null);
  }
  writeText(thumbKey(id, dark), url);
  if (!url || currentThumb(id, dark) === url) {
    writeText(squareKey(id, dark), null);
    writeText(THUMB + id, null);
  }
}

/** Lower case, ё as е: what's looked for and where. */
export const fold = (s: string) => s.toLocaleLowerCase('ru').replace(/ё/g, 'е');

export function nameOf(x: { title: string; defaultTitle?: string }, untitled = 'Без названия'): string {
  if (!x.title) return interfaceText(untitled);
  return x.title === x.defaultTitle ? interfaceText(x.title) : x.title;
}

/** Those matching the search, in the chosen order. `when` gives the time each is sorted by. */
export function arrange<T extends { title: string }>(list: T[], query: string, sort: SortBy, when: (x: T, by: Exclude<SortBy, 'title'>) => number): T[] {
  const q = fold(query.trim());
  const found = q ? list.filter((x) => fold(nameOf(x)).includes(q)) : list.slice();
  const byTitle = (a: T, b: T) => nameOf(a).localeCompare(nameOf(b), currentLocale(), { numeric: true });
  return found.sort(sort === 'title' ? byTitle : (a, b) => when(b, sort) - when(a, sort) || byTitle(a, b));
}

/** "только что", "5 мин назад", "вчера", "3 дня назад", "12 марта". */
export function ago(t: number, now = Date.now()): string {
  const min = Math.floor((now - t) / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ч назад`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'вчера';
  if (d < 7) return `${d} ${plural(d, 'день', 'дня', 'дней')} назад`;
  const date = new Date(t), sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString('ru', sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

export function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}

/** A board's id from a link to it, or from the id itself. */
export function idFromLink(text: string): string | null {
  const s = text.trim();
  let id: string | null = s;
  try { id = new URL(s).searchParams.get('board'); } catch { /* not a link: maybe the id */ }
  return id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

export const boardUrl = (id: string) => `${location.pathname}?board=${id}`;
export const folderUrl = (id: string | null) => (id ? `${location.pathname}?folder=${id}` : location.pathname);
