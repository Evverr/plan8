import type { Item } from './types';
import type { Rect } from '../canvas/geometry';

export const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const weekdays = { ru: ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'], en: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'] };

// Board units, relative to the top left of the December reference table.
const CALENDAR_STICKERS = [
  { x: 330, y: 102, color: '#fff2b0' },
  { x: 421, y: 132, color: 'blue' },
  { x: 154, y: 571, color: 'green' },
] as const;

export function calendarStickers(calendar: Item): Item[] {
  return CALENDAR_STICKERS.map(({ x, y, color }, i) => ({
    type: 'sticky', id: calendar.id + '-note-' + i, calendarOwner: calendar.id,
    x: calendar.x + x, y: calendar.y + y, z: calendar.z + i + 1,
    w: 115, h: 115, color, fs: 24, text: '', va: 'top',
  }));
}

function calendarMonth(year: number, month: number) {
  const first = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weeks = Math.ceil((first + days) / 7);
  const key = year + '-' + String(month + 1).padStart(2, '0');
  return { key, year, month, first, days, weeks };
}

export function readMonth(key: string) {
  const [year, month] = key.split('-').map(Number);
  return calendarMonth(year, month - 1);
}

export function calendarLabels(key: string, locale: 'ru' | 'en'): string[] {
  const { first, days, weeks } = readMonth(key);
  return [...weekdays[locale], ...Array.from({ length: weeks * 7 }, (_, i) =>
    i >= first && i < first + days ? String(i - first + 1) : '')];
}

function emptyMonth(weeks: number) {
  return {
    cells: Array<string>((weeks + 1) * 7).fill(''),
    cellFmt: Array.from({ length: (weeks + 1) * 7 }, (_, i) => i < 7 ? { bg: 'gray', bgo: 0.18 } : null),
  };
}

export function newCalendar(now = new Date()) {
  const { key, weeks } = calendarMonth(now.getFullYear(), now.getMonth());
  return {
    calendar: key, w: 2016, h: 63.6 + weeks * 239.7, fs: 24, va: 'top',
    cols: Array<number>(7).fill(288), rows: [63.6, ...Array<number>(weeks).fill(239.7)],
    sc: 'ink', so: 0.08, vc: 'ink', vo: 0.08, ...emptyMonth(weeks),
  } satisfies Partial<Item>;
}

/** Keep each month's editable cells and overrides together. The labels are never cell text. */
export function switchMonth(it: Item, year: number, month: number): Partial<Item> {
  if (!it.calendar || !it.rows || !it.cells || year < 1000 || year > 9999 || month < 0 || month > 11) return {};
  const { key, weeks } = calendarMonth(year, month);
  if (key === it.calendar) return {};
  const saved = { ...it.calendarMonths };
  const next = saved[key] ?? emptyMonth(weeks);
  delete saved[key];
  // Browsing through untouched months should not grow the board.
  const plain = it.cellFmt?.length === it.cells.length && it.cellFmt.every((f, i) =>
    i < 7 ? f?.bg === 'gray' && f.bgo === 0.18 && Object.keys(f).length === 2 : !f);
  if (!plain || it.cells.some(Boolean)) saved[it.calendar] = { cells: it.cells, cellFmt: it.cellFmt ?? [] };
  const header = it.rows[0];
  const rows = weeks === it.rows.length - 1 ? it.rows : [header, ...Array<number>(weeks).fill((it.h - header) / weeks)];
  return { calendar: key, rows, calendarMonths: Object.keys(saved).length ? saved : undefined, cells: next.cells, cellFmt: next.cellFmt };
}

/** Shared by the canvas and the live text editor, including after a resize. */
export function calendarCell(box: Rect, i: number) {
  const header = i < 7;
  const fs = Math.min(24, box.w / (header ? 6 : 4), box.h / (header ? 2 : 4));
  const dx = header ? Math.min(box.w / 2, 2.7 * fs) : 0;
  const dy = header ? 0 : Math.min(box.h / 2, fs * 1.5);
  return { fs, note: { x: box.x + dx, y: box.y + dy, w: box.w - dx, h: box.h - dy } };
}
