import { itemTextHeight } from '../canvas/text';
import { DEFAULTS, uid, type Item, type ItemType } from '../model/types';

/** Board exports have no coordinates. Preserve record order, including repeated labels. */
export type CsvEntry = { type: string; text: string; url?: string; created?: string };
export const CSV_LIMIT = 8 * 1024 * 1024;
const MAX_ROWS = 10000;

function separator(first: string): string {
  let quoted = false;
  for (const ch of first) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ',;\t'.includes(ch)) return ch;
  }
  return ',';
}

// A quoted field can contain separators, doubled quotes and whole paragraphs.
function* records(source: string) {
  let text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^\n+/, '');
  const sep = /^sep=([,;\t])\n/i.exec(text);
  if (sep) text = text.slice(sep[0].length);
  const delimiter = sep?.[1] ?? separator(text.split('\n', 1)[0]);
  let row: string[] = [], value = '', quoted = false, closed = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === delimiter || c === '\n') {
      row.push(value);
      if (row.length > 128) throw new Error('Слишком много столбцов в CSV');
      value = '';
      closed = false;
      if (c === '\n') {
        if (row.some(s => s.trim())) yield row;
        row = [];
      }
    } else if (closed) {
      if (c !== ' ') throw new Error('Проверьте кавычки в CSV');
    } else if (c === '"' && !value) quoted = true;
    else value += c;
  }
  if (quoted) throw new Error('Проверьте кавычки в CSV');
}

export function parseBoardCsv(source: string): CsvEntry[] {
  if (source.includes('\0')) throw new Error('Выберите текстовый файл CSV');
  const rows = records(source);
  const first = rows.next().value;
  if (!first) throw new Error('В CSV нет объектов с текстом');
  const names = first.map(s => s.trim().toLowerCase().replace(/[_\s]+/g, ' ').replace(/ *\/ */g, '/'));
  const column = (...keys: string[]) => names.findIndex(name => keys.includes(name));
  const type = column('type', 'object type', 'item type', 'тип', 'тип объекта');
  const text = column('text', 'content', 'title', 'текст', 'содержание', 'название');
  const created = column('created at', 'creation date', 'дата создания', 'создано');
  const desc = column('description', 'card description', 'description/url', 'card description/url', 'описание', 'описание карточки');
  const tags = column('tags', 'tag', 'sticky note/card tags', 'теги', 'метки');
  const link = column('url', 'link', 'ссылка');
  const entries: CsvEntry[] = [];
  const header = text >= 0;
  if (!header && (type >= 0 || created >= 0 || first.length > 3))
    throw new Error('Не найден столбец с текстом объектов');
  function read(row: string[]) {
    const value = row[header ? text : 0] ?? '';
    const description = row[header ? desc : 1] ?? '';
    const tag = row[header ? tags : 2] ?? '';
    const address = header ? row[link] ?? '' : '';
    const parts = [value, description, address, tag].filter(s => s.trim());
    if (!parts.length) return;
    const body = parts.join('\n');
    const url = [address, description, value].map(s => s.trim()).find(s => /^https?:\/\/[^\s]+$/i.test(s));
    const kind = header ? row[type]?.trim().toUpperCase() : '';
    if (entries.length >= MAX_ROWS) throw new Error('Разделите CSV на файлы до 10 000 объектов');
    entries.push({ type: kind || 'STICKER', text: body, url, created: header ? row[created]?.trim() : undefined });
  }
  // Some spreadsheet exports omit column names and start directly with the first note.
  if (!header) read(first);
  for (const row of rows) {
    if (row.length > (header ? first.length : 3)) throw new Error('Проверьте разделители и кавычки в CSV');
    read(row);
  }
  if (!entries.length) throw new Error('В CSV нет объектов с текстом');
  return entries;
}

export async function readBoardCsv(file: File): Promise<CsvEntry[]> {
  if (!/\.csv$/i.test(file.name)) throw new Error('Выберите текстовый файл CSV');
  if (file.size > CSV_LIMIT) throw new Error('Выберите CSV размером до 8 МБ');
  const bytes = await file.arrayBuffer();
  let source: string;
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { source = new TextDecoder('windows-1251').decode(bytes); }
  return parseBoardCsv(source);
}

const WIDTH = 280, GAP = 36;

function itemType(type: string): ItemType {
  switch (type) {
    case 'STICKER': case 'STICKY': case 'STICKY NOTE': case 'STICKY_NOTE': case 'CARD': return 'sticky';
    case 'FRAME': return 'frame';
    case 'RECTANGLE': case 'SHAPE': case 'CODE_BLOCK': return 'rect';
    case 'CIRCLE': case 'ELLIPSE': return 'ellipse';
    case 'DIAMOND': return 'polygon';
    default: return 'text'; // A CSV image, for example, contains only a caption or filename.
  }
}

/** Plan the full batch before changing the board. Never guess frame membership from creation order. */
export function layoutCsv(rows: CsvEntry[]): Item[] {
  const columns = Math.ceil(Math.sqrt(rows.length));
  let y = 0, height = 0;
  return rows.map((row, index) => {
    const col = index % columns;
    if (!col && index) { y += height + GAP; height = 0; }
    const type = itemType(row.type);
    const item: Item = {
      ...DEFAULTS[type], type, id: uid(), x: col * (WIDTH + GAP), y, z: index + 1,
      w: WIDTH, text: row.text, ...(row.url && { url: row.url }),
      ...(row.created && { csvCreatedAt: row.created }),
    };
    if (row.type === 'CODE_BLOCK') {
      Object.assign(item, { code: 'plain', ff: 'mono', fs: 14, rad: 16, h: 220 });
    } else if (type === 'frame') {
      item.h = 180;
    } else {
      if (type === 'polygon') item.shape = 'rhombus';
      if (type === 'sticky') item.fs = 18;
      const narrow = type === 'ellipse' || type === 'polygon';
      const h = itemTextHeight(item, row.text, narrow ? WIDTH / 2 : WIDTH - 40);
      item.h = type === 'text' ? h : Math.max(type === 'sticky' || narrow ? WIDTH : 140, h + 40);
    }
    height = Math.max(height, item.h);
    return item;
  });
}
