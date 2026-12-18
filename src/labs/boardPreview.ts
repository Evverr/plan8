import type { Theme } from '../canvas/renderer';
import { darkCanvas, darkFrame, darkTask, darkTodo, darkTones, textContrast } from '../model/boardColors';
import { details, fills, lines, lists, minds, palettes, swatches } from './previewPalettes';

export type Label = [ru: string, en: string];
export type Draft = Record<string, string | number>;
interface Field {
  id: string;
  label: Label;
  initial: number | string;
  max?: number;
  unit: string;
  apply: (value: number | string) => void;
}
export interface Group { label: Label; fields: Field[]; palettes?: typeof palettes }

export function slider(id: string, label: Label, initial: number, set: (value: number) => void, max = 100, unit = '%'): Field {
  const scale = unit === '%' ? 100 : 1;
  return { id, label, initial: Math.round(initial * scale), unit, max, apply: value => set(Number(value) / scale) };
}

export function colour(id: string, label: Label, initial: string, set: (value: string) => void): Field {
  return { id, label, initial: initial.toUpperCase(), unit: '', apply: value => set(String(value)) };
}

// Capture the actual board palette when the popup opens. The stand never reads or writes board data.
export function boardControls(theme: Theme): Group[] {
  const base = '#' + darkFrame.base.map(n => n.toString(16).padStart(2, '0')).join('');
  return [
    { label: ['Цветные объекты', 'Coloured objects'], fields: [
      slider('objects', ['Яркость заливки', 'Fill brightness'], darkTones.objects, v => darkTones.objects = v),
      slider('fade', ['Белый в градиенте стикера', 'White in sticky note gradient'], darkCanvas.stickerWhite, v => darkCanvas.stickerWhite = v),
      slider('author', ['Видимость автора', 'Author visibility'], darkCanvas.author, v => darkCanvas.author = v),
    ] },
    { label: ['Эмодзи и рисунки', 'Emoji and illustrations'], fields: [
      slider('art', ['Яркость иллюстраций', 'Illustration brightness'], darkCanvas.artwork, v => darkCanvas.artwork = v),
    ] },
    { label: ['Холст и сетка', 'Canvas and grid'], fields: [
      colour('bg', ['Фон доски', 'Canvas background'], theme.bg, v => { theme.bg = v; theme.grad = [v, v, v]; }),
      slider('gridScale', ['Яркость сетки и точек', 'Grid and dot intensity'], darkCanvas.grid, v => darkCanvas.grid = v, 300),
      colour('surface', ['Фон объектов', 'Object background'], theme.surface, v => theme.surface = v),
    ] },
    { label: ['Палитры заливок', 'Fill palettes'], fields: [], palettes: fills },
    { label: ['Линии, обводки и рисунки', 'Lines, outlines and drawings'], fields: [], palettes: lines },
    { label: ['Палитры майнд-карт', 'Mind map palettes'], fields: [], palettes: minds },
    { label: ['Списки, канбан и мнение', 'Lists, kanban and opinion'], fields: [], palettes: lists },
    { label: ['Таблицы, иконки и текст', 'Tables, icons and text'], fields: [], palettes: details },
    { label: ['Фреймы и списки', 'Frames and lists'], fields: [
      slider('scale', ['Яркость фона', 'Background brightness'], darkFrame.scale, v => darkFrame.scale = v),
      slider('backgrounds', ['Яркость цвета фонов', 'Background colour brightness'], darkTones.backgrounds, v => darkTones.backgrounds = v),
      slider('tint', ['Цвет в обычном фрейме', 'Standard frame tint'], darkFrame.tint, v => darkFrame.tint = v),
      slider('contrast', ['Цвет в контрастном фрейме', 'High-contrast frame tint'], darkFrame.contrastTint, v => darkFrame.contrastTint = v),
      slider('title', ['Цвет в заголовке', 'Title tint'], darkFrame.titleAccent, v => darkFrame.titleAccent = v),
      slider('lift', ['Осветление заголовка', 'Title lightening'], darkFrame.titleLift, v => darkFrame.titleLift = v, 40, ''),
      slider('outline', ['Видимость обводки', 'Outline visibility'], darkFrame.outline, v => darkFrame.outline = v),
      colour('base', ['Тёмная основа', 'Dark base'], base, v => darkFrame.base = [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16))),
    ] },
    { label: ['Линии и майнд-карты', 'Lines and mind maps'], fields: [
      slider('accents', ['Яркость акцентов', 'Accent brightness'], darkTones.accents, v => darkTones.accents = v),
      slider('branch', ['Фон в ветках майнда', 'Background in branches'], darkCanvas.branch, v => darkCanvas.branch = v),
      colour('link', ['Линии по умолчанию', 'Default lines'], theme.link, v => theme.link = v),
    ] },
    { label: ['Текст и контраст', 'Text and contrast'], fields: [
      slider('text', ['Яркость цветного текста', 'Coloured text brightness'], darkTones.text, v => darkTones.text = v),
      slider('threshold', ['Порог смены цвета текста', 'Text contrast threshold'], textContrast.object, v => textContrast.object = v),
      colour('ink', ['Основной текст', 'Primary text'], theme.ink, v => theme.ink = v),
      colour('stickyInk', ['Текст стикеров', 'Sticky note text'], theme.stickyInk, v => theme.stickyInk = v),
    ] },
    { label: ['Список дел', 'To-do list'], fields: [
      slider('limit', ['Порог светлоты списка', 'List brightness threshold'], textContrast.todo, v => textContrast.todo = v),
      slider('complete', ['Видимость выполненного', 'Completed tasks'], darkTodo.complete, v => darkTodo.complete = v),
      slider('strike', ['Зачёркивание', 'Strikethrough'], darkTodo.strike, v => darkTodo.strike = v),
      slider('ring', ['Кружки', 'Circles'], darkTodo.ring, v => darkTodo.ring = v, 60),
      slider('joint', ['Линии подпунктов', 'Subtask lines'], darkTodo.joint, v => darkTodo.joint = v),
      slider('row', ['Подсветка строки', 'Row highlight'], darkTodo.row, v => darkTodo.row = v),
      slider('todoEdge', ['Линия слева', 'Left edge'], darkTodo.stripe, v => darkTodo.stripe = v),
    ] },
    { label: ['Канбан и голосование', 'Kanban and voting'], fields: [
      colour('taskSurface', ['Подложка задачи', 'Task background'], darkTask.surface, v => darkTask.surface = v),
      slider('taskTint', ['Цвет в заголовке', 'Title tint'], darkTask.tint, v => darkTask.tint = v),
      slider('taskEdge', ['Видимость края', 'Edge visibility'], darkTask.edge, v => darkTask.edge = v),
      slider('taskArrow', ['Стрелки', 'Arrows'], darkTask.arrow, v => darkTask.arrow = v),
    ] },
    { label: ['Таблицы и документы', 'Tables and documents'], fields: [
      colour('docHead', ['Заголовок таблицы', 'Table header'], theme.docHead ?? '#282D38', v => theme.docHead = v),
      colour('line', ['Разделители', 'Dividers'], theme.line, v => theme.line = v),
      colour('muted', ['Вторичный текст', 'Secondary text'], theme.muted, v => theme.muted = v),
    ] },
  ];
}

export function validDraft(groups: Group[], saved: Draft | null): Draft {
  const result: Draft = {};
  for (const { fields } of groups) for (const f of fields) {
    const value = saved?.[f.id];
    if (value === f.initial) continue;
    if (typeof f.initial === 'number') {
      if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= f.max!) result[f.id] = value;
    } else if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) && value.toUpperCase() !== f.initial) {
      result[f.id] = value.toUpperCase();
    }
  }
  for (const { id, preset } of swatches) {
    const value = saved?.[id];
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) && value.toUpperCase() !== preset) result[id] = value.toUpperCase();
  }
  return result;
}

export function previewText(groups: Group[], draft: Draft, lang: 0 | 1): string {
  const lines = [lang ? 'Plan dark theme' : 'Тёмная тема Plan'];
  for (const { label, fields } of groups) for (const f of fields) {
    if (draft[f.id] === undefined) continue;
    lines.push(label[lang] + ' · ' + f.label[lang] + ' — ' + f.initial + f.unit + ' → ' + draft[f.id] + f.unit);
  }
  for (const row of palettes) for (const { id, source } of row.swatches) {
    if (draft[id] !== undefined) lines.push(row.label[lang] + ' · ' + source + ' → ' + draft[id]);
  }
  return lines.join('\n');
}

// Only the synchronous canvas draw sees trial values. Exports, thumbnails and other boards keep the originals.
export function previewPaint(groups: Group[], draft: Draft) {
  const changed = groups.flatMap(group => group.fields).filter(f => draft[f.id] !== undefined);
  return (paint: () => void) => {
    try {
      for (const f of changed) f.apply(draft[f.id]);
      paint();
    } finally {
      for (const f of changed) f.apply(f.initial);
    }
  };
}
