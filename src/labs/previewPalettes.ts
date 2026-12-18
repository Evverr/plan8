import type { Theme } from '../canvas/renderer';
import { taskPaint } from '../canvas/task';
import { darkSwatch, darkTones, type PaletteRole, type PreviewColor } from '../model/boardColors';
import { shade } from '../model/color';
import { frameFillColor, frameStrokeColor, frameTitlePaint } from '../model/frame';
import { branchLineColor, displayedMindFill, MIND_FILLS, MIND_STROKES } from '../model/mind';
import { taskColorSwatches } from '../model/task';
import { CARD_SWATCHES, FILLS, INK_EXTRA_SWATCH, isOrdinaryFrame, isShape, LIGHT_SWATCHES, STICKY_SWATCHES,
  STRONG_SWATCHES, todoSwatches } from '../model/types';
import type { Draft, Label } from './boardPreview';

type Kind = 'frame' | 'frameStrong' | 'shape' | 'sticky' | PaletteRole;
type Sample = (hex: string, key: string, theme: Theme) => string;
const accent: Sample = hex => shade(hex, darkTones.accents);
const object: Sample = hex => shade(hex, darkTones.objects);
const background: Sample = hex => shade(hex, darkTones.backgrounds);
const text: Sample = hex => shade(hex, darkTones.text);
const unchanged: Sample = hex => hex;
const task: Sample = (_, key) => taskPaint(key, 'todo', true).tint;
const light = LIGHT_SWATCHES, strong = STRONG_SWATCHES;

function palette(kind: Kind, label: Label, colours: [string, string][], sample: Sample = accent) {
  const swatches = colours.map(([key, hex]) => {
    const source = hex.toUpperCase();
    const frame = kind === 'frame' || kind === 'frameStrong';
    const id = 'fill-' + kind + '-' + (frame ? key : source.slice(1));
    const preset = darkSwatch(kind, source);
    const auto = (theme: Theme) => {
      if (preset && !(kind === 'link' && key === 'gray')) return preset;
      const css = sample(source, key, theme);
      if (css.startsWith('#')) return css.toUpperCase();
      return '#' + css.match(/\d+/g)!.slice(0, 3).map(c => Math.min(255, Number(c)).toString(16).padStart(2, '0')).join('').toUpperCase();
    };
    return { id, source, preset, auto };
  });
  return { label, swatches };
}

export const fills = [
  palette('frame', ['Фреймы', 'Frames'], light, (_, key) => frameFillColor(key, true)),
  palette('frameStrong', ['Контрастные фреймы', 'High-contrast frames'], strong, (_, key) => frameFillColor(key, true, true)),
  palette('shape', ['Фигуры', 'Shapes'], light, object),
  palette('shape', ['Контрастные фигуры', 'High-contrast shapes'], strong, object),
  palette('sticky', ['Стикеры', 'Sticky notes'], STICKY_SWATCHES, object),
  palette('card', ['Карточки', 'Cards'], CARD_SWATCHES, object),
];
export const lines = [
  palette('link', ['Линии', 'Lines'], strong, (hex, key, theme) => key === 'gray' ? theme.link : shade(hex, darkTones.accents)),
  palette('stroke', ['Светлые обводки', 'Light outlines'], light),
  palette('stroke', ['Обводки фигур и картинок', 'Shape and image outlines'], strong.filter(([key]) => key !== 'gray')),
  palette('frameEdge', ['Светлые обводки фреймов', 'Light frame outlines'], light, hex => frameStrokeColor(hex, true)),
  palette('frameEdge', ['Обводки фреймов', 'Frame outlines'], strong, (_, key) => frameStrokeColor(key, true)),
  palette('frameTitle', ['Плашки фреймов', 'Frame titles'], light,
    (_, color, theme) => frameTitlePaint({ color }, theme).background),
  palette('frameTitle', ['Плашки контрастных фреймов', 'High-contrast frame titles'], strong,
    (_, color, theme) => frameTitlePaint({ color, frameContrast: true }, theme).background),
  palette('pen', ['Рисунки · светлые', 'Drawings · light'], [...light, INK_EXTRA_SWATCH]),
  palette('pen', ['Рисунки · контрастные', 'Drawings · high contrast'], strong),
];
export const minds = [
  palette('mindFill', ['Заливка узлов', 'Node fills'], MIND_FILLS),
  palette('mindFill', ['Контрастная заливка узлов', 'High-contrast node fills'], MIND_STROKES),
  palette('mindEdge', ['Светлые обводки узлов', 'Light node outlines'], MIND_FILLS),
  palette('mindEdge', ['Обводки и полоски узлов', 'Node outlines and stripes'], MIND_STROKES),
  palette('branch', ['Автоматические ветки', 'Automatic branches'], MIND_STROKES, (hex, _, theme) => branchLineColor(hex, theme)),
  palette('mindLine', ['Ветки с заданным цветом', 'Manually coloured branches'], strong),
];
export const lists = [
  palette('todo', ['Список дел · фон', 'To-do list · background'], todoSwatches(light),
    (_, key, theme) => key === '#ffffff' ? theme.surface : frameFillColor(key, true)),
  palette('stripe', ['Список дел · линия слева', 'To-do list · left stripe'], todoSwatches(strong),
    (hex, key, theme) => key === 'gray' ? theme.shapeStroke : shade(hex, darkTones.accents)),
  palette('kanban', ['Канбан · фон', 'Kanban · background'], light, background),
  palette('stage', ['Канбан · этапы', 'Kanban · stages'], light, task),
  palette('task', ['Заголовки задач', 'Task headers'], taskColorSwatches(), task),
  palette('opinion', ['Мнение · кружки', 'Opinion · dots'], strong.slice(2), unchanged),
];
export const details = [
  palette('cells', ['Таблицы · ячейки', 'Tables · cells'], light, background),
  palette('grid', ['Таблицы · линии', 'Tables · lines'], strong),
  palette('icon', ['Иконки и титулы', 'Icons and titles'], strong),
  palette('formula', ['Формулы', 'Formulas'], strong, text),
  palette('text', ['Светлый текст', 'Light text'], light, text),
  palette('text', ['Цветной текст', 'Coloured text'], strong, text),
  palette('mark', ['Фон текста', 'Text highlight'], light, unchanged),
];
export const palettes = [...fills, ...lines, ...minds, ...lists, ...details];
export const swatches = palettes.flatMap(row => row.swatches);

export function previewColor(draft: Draft): PreviewColor {
  return (role, source) => {
    const value = draft['fill-' + role + '-' + source.slice(1).toUpperCase()];
    return typeof value === 'string' ? value : undefined;
  };
}

// The two frame rows store the same keys. Shapes and notes can store a key or the exact hex.
export function previewFill(draft: Draft): NonNullable<Theme['previewFill']> {
  const overrides = new Map(swatches.flatMap(({ id }) => {
    const value = draft[id];
    return typeof value === 'string' ? [[id, value] as const] : [];
  }));
  return (it, get) => {
    if (!overrides.size) return;
    if (it.type === 'mind') {
      const key = displayedMindFill(it, get);
      const hex = key.startsWith('#') ? key : FILLS[key];
      return hex && hex !== 'transparent' ? overrides.get('fill-mindFill-' + hex.slice(1).toUpperCase()) : undefined;
    }
    if (it.color === 'none') return;
    if (isOrdinaryFrame(it)) {
      return overrides.get((it.frameContrast ? 'fill-frameStrong-' : 'fill-frame-') + (it.color ?? 'gray'));
    }
    const sticky = it.type === 'sticky';
    if (!sticky && !isShape(it) && it.type !== 'text') return;
    const host = it.host ? get(it.host) : undefined;
    const card = host?.cardTemplate || host?.objectLayout?.frame.cardTemplate || (host?.inst && get(host.inst)?.cardTemplate);
    if (it.type === 'text') {
      if (!card || !host) return;
      const rect = host.members?.map(get).find(part => part?.type === 'rect');
      if (!rect || (rect.fo ?? 1) < 0.5) return;
      it = rect;
    }
    const source = it.color ?? (sticky ? 'yellow' : 'blue');
    const hex = source.startsWith('#') ? source : FILLS[source];
    const role = sticky ? 'sticky' : card ? 'card' : 'shape';
    if (hex) return overrides.get('fill-' + role + '-' + hex.slice(1).toUpperCase());
  };
}
