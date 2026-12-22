import type { Editor } from '../editor/editor';
import { fileName, saveFile } from '../files';
import { currentLocale, interfaceText as tr } from '../i18n/english';
import { calendarLabels } from '../model/calendar';
import { cellText, colsOf, rowsOf } from '../model/table';
import type { Item } from '../model/types';
import { exportItems, type ExportOptions } from './exportPng';
import { headerDescription, headerTitle } from './header';
import { stageName } from './kanban';

// Quoting alone doesn't prevent a spreadsheet from evaluating a pasted formula.
// Keep ordinary signed numbers numeric. All other cells are literal board text.
function field(value: string): string {
  const formula = /^[\t\r\n]|^\s*[=+@\-＝＋＠－]/u.test(value) && !/^[+-]\d+(?:[.,]\d+)?$/.test(value);
  return '"' + (formula ? "'" : '') + value.replaceAll('"', '""') + '"';
}

export function encodeCsv(rows: string[][], locale = currentLocale()): string {
  const separator = locale === 'ru' ? ';' : ',';
  return '\uFEFF' + rows.map(row => row.map(field).join(separator)).join('\r\n') + '\r\n';
}

/** Cell positions, including blank cells and trailing empty rows, are significant. */
export function tableRows(table: Item): string[][] {
  const cols = colsOf(table);
  const labels = table.calendar ? calendarLabels(table.calendar, currentLocale()) : [];
  return rowsOf(table).map((_, r) => cols.map((_, c) => {
    const i = r * cols.length + c, text = cellText(table, i);
    return labels[i] ? [labels[i], text].filter(Boolean).join(' ') : text;
  }));
}

const kinds: Record<Item['type'], string> = {
  sticky: 'Стикер', text: 'Текст', rect: 'Прямоугольник', ellipse: 'Эллипс', polygon: 'Фигура',
  frame: 'Фрейм', icon: 'Иконка', emoji: 'Эмодзи', ink: 'Рисунок', image: 'Картинка',
  task: 'Задача', table: 'Таблица', audio: 'Аудиозаметка', mind: 'Узел майнд-карты',
  page: 'Документ', formula: 'Формула', chart: 'График',
};

function kind(it: Item): string {
  if (it.calendar) return 'Календарь';
  if (it.kb) return 'Канбан';
  if (it.tl) return 'Таймлайн';
  if (it.todo) return 'Список дел';
  if (it.code) return 'Код';
  if (it.hd) return 'Титул';
  if (it.poll) return 'Голосование';
  if (it.opinion) return 'Мнение';
  if (it.form) return 'Форма';
  if (it.pad) return 'Стопка стикеров';
  if (it.doodle) return 'Дудл';
  if (it.comp) return 'Компонент';
  if (it.inst) return 'Экземпляр';
  if (it.type === 'ink' && it.sharp) return 'Линия';
  return kinds[it.type];
}

function content(it: Item): string {
  if (it.hd) return headerTitle(it);
  if (it.poll) return it.pq ?? '';
  if (it.opinion) return it.opinionQuestion ?? '';
  if (it.form) return it.fv?.join('\n') ?? '';
  return it.text || it.formula?.latex || it.dn || it.doodle || it.emoji || it.icon || '';
}

function description(it: Item): string {
  if (it.hd) return headerDescription(it);
  if (it.type === 'table') return tableRows(it).map(row => row.join('\t')).join('\n');
  if (it.kb) return it.kb.map(stageName).join('\n');
  if (it.poll) return it.po?.join('\n') ?? '';
  if (it.todo) return [it.todo, ...(it.todoPages ?? [])].flat().flatMap(row =>
    [row.heading, row.text && '  '.repeat(row.depth ?? 0) + (row.done ? '☑ ' : '☐ ') + row.text]
  ).filter(Boolean).join('\n');
  const subtasks = it.subs?.map(sub => (sub.done ? '☑ ' : '☐ ') + sub.t) ?? [];
  return [it.desc, ...subtasks].filter(Boolean).join('\n');
}

function urls(...items: (Item | undefined)[]): string {
  const values = items.flatMap(it => [it?.url, ...(it?.links?.map(l => l.url) ?? [])]);
  return [...new Set(values.filter(Boolean))].join('\n');
}

/** Export one row per logical object. Card parts, attached titles and line endpoints
 * are implementation details. Only read display fields, never image/audio payloads. */
export function boardRows(editor: Editor, what: ExportOptions['what']): string[][] {
  const { items, links } = exportItems(editor, what);
  const lines = what === 'selection' ? editor.selectedLinks() : links;
  const headers = new Map(editor.shown().filter(it => it.hd && it.tie).map(it => [it.tie, it]));
  const cards = new Map<string, Item>();
  for (const it of items) {
    const parts = editor.cardParts(it);
    if (parts) cards.set(it.id, parts.text);
  }
  const result: string[][] = [];
  for (const it of items.sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (it.pt || it.tie || (it.host && cards.has(it.host))) continue;
    const card = cards.get(it.id), title = headers.get(it.id);
    const text = content(card ?? it), name = title && headerTitle(title);
    const body = name && (it.code || it.type === 'page') ? [name, text].filter(Boolean).join('\n') : name || text;
    result.push([tr(card ? 'Карточка' : kind(it)), body, description(it), urls(it, card, title), it.csvCreatedAt ?? '']);
  }
  for (const line of lines) {
    if (line.mind && what === 'all') continue;
    result.push([tr('Линия'), '', '', '', lineDate(line.born)]);
  }
  if (result.length) result.unshift([tr('Тип объекта'), tr('Текст'), tr('Описание'), tr('Ссылка'), tr('Дата создания')]);
  return result;
}

// Older connectors have only an ordering number, not a timestamp.
function lineDate(born?: number): string {
  return born && born >= 1e12 && born <= 8.64e15 ? new Date(born).toISOString() : '';
}

export function downloadCsv(editor: Editor, what: ExportOptions['what'] | Item): boolean {
  const rows = typeof what === 'string' ? boardRows(editor, what) : tableRows(what);
  if (!rows.length) return false;
  const title = typeof what !== 'string' && editor.shown().find(it => it.hd && it.tie === what.id);
  const name = title ? headerTitle(title) : editor.board.title || tr('Доска');
  saveFile(new Blob([encodeCsv(rows)], { type: 'text/csv;charset=utf-8' }), fileName(editor, 'csv', name));
  return true;
}
