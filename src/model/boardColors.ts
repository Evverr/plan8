/**
 * Правила цвета холста. Значения умножают каналы RGB, 1 = исходный цвет.
 * Применяются только при отображении. Цвет и непрозрачность на доске не меняются.
 * Панели используют собственную палитру в styles/theme.css.
 */
export const darkTones = {
  objects: 0.83,     // Стикеры, стопки, фигуры и заливка объекта «Карточка».
  backgrounds: 0.54, // Фреймы, списки дел, канбан и ячейки таблиц.
  accents: 0.54,     // Обводки, линии, майнд-карты, рисунки и иконки.
  text: 0.72,        // Цвет текста, заданный вручную.
};

export type BoardTones = Readonly<Record<keyof typeof darkTones, number>>;
const light: BoardTones = { objects: 1, backgrounds: 1, accents: 1, text: 1 };
export const boardTones = (darkBoard: boolean): BoardTones => darkBoard ? darkTones : light;

// Ссылки на тёмном холсте светлее. Повторно затемнять их как акценты не нужно.
export const linkInk = (darkBoard: boolean) => darkBoard ? '#59B1FF' : '#007CEB';

// У фоновых объектов свой способ смешивания цвета с основой.
export const darkFrame = {
  base: [21, 24, 29],
  scale: 0.73,
  tint: 0.14,
  contrastTint: 0.29,
  gray: '#16191D',
  graphite: '#181C22',
  titleAccent: 0.12,
  outline: 0.31,
  titleLift: 8,
};

// Задачи канбана и голосования используют оттенок статуса поверх тёмной подложки.
export const darkTask = { surface: '#1D1E22', tint: 0.15, edge: 0.34, arrow: 0.19 };
export const darkCanvas = {
  bg: '#15161A', surface: '#181A1F', link: '#414853',
  branch: 0.67, artwork: 0.89, author: 0.25, stickerWhite: 0.47, grid: 0.34,
};
export const mindBranchMix = (dark: boolean) => dark ? darkCanvas.branch : 0.5;

export const darkTodo = {
  complete: 0.55, strike: 0.15, ring: 0.24, joint: 0.14, row: 0.03, stripe: 0.54,
};

// На светлом холсте порог по-прежнему включает бирюзовый цвет палитры (55,87%).
// У списка дел отдельный порог переключает всю тему его элементов.
export const textContrast = { lightObject: 0.56, object: 0.55, todo: 0.2 };

// Подобранные вручную цвета уже итоговые. У остальных остаётся расчёт по яркости.
const palette: Record<string, Record<string, string>> = {
  frame: {
    '#DBDBDB': '#1B1E21', '#FACCC4': '#1C1C20', '#FCE2C6': '#1C1D20',
    '#FFEEC3': '#1A1E20', '#D6F5D7': '#171E21', '#C5F5F3': '#131C23',
    '#C6E4FE': '#181D23', '#D6CAFD': '#1A1C23', '#FAC8EE': '#1C1C22',
  },
  frameStrong: { '#787878': darkFrame.gray },
  link: { '#787878': darkCanvas.link, '#E0572E': '#975C4B' },
  mindFill: {
    '#DBDBDB': '#515151', '#FACCC4': '#5A3E39', '#FCE2C6': '#6F4E2A',
    '#FFEEC3': '#786538', '#D6F5D7': '#385038', '#C5F5F3': '#516766',
    '#C6E4FE': '#374F62', '#D6CAFD': '#5A5667', '#FAC8EE': '#6F576A',
  },
  todo: { '#FFFFFF': '#1B1C1F' },
};
export function darkSwatch(role: string, source: string): string | undefined {
  return palette[role]?.[source.toUpperCase()];
}

// Optional, scoped to one live preview scene. Keys are original palette colours.
export type PaletteRole = 'stroke' | 'frameEdge' | 'frameTitle' | 'link' | 'mindFill' | 'mindEdge' | 'branch' | 'mindLine'
  | 'todo' | 'stripe' | 'card' | 'kanban' | 'task' | 'stage' | 'cells' | 'grid' | 'pen' | 'icon' | 'formula'
  | 'text' | 'mark' | 'opinion';
export type PreviewColor = (role: PaletteRole, source: string) => string | undefined;
