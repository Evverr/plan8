/**
 * Правила цвета холста. Значения умножают каналы RGB, 1 = исходный цвет.
 * Применяются только при отображении. Цвет и непрозрачность на доске не меняются.
 * Панели используют собственную палитру в styles/theme.css.
 */
const dark = {
  objects: 0.84,     // Стикеры, стопки, фигуры и заливка объекта «Карточка».
  backgrounds: 0.54, // Фреймы, списки дел, канбан и ячейки таблиц.
  accents: 0.54,     // Обводки, линии, майнд-карты, рисунки и иконки.
  text: 0.76,        // Цвет текста, заданный вручную.
} as const;

export type BoardTones = Readonly<Record<keyof typeof dark, number>>;
const light: BoardTones = { objects: 1, backgrounds: 1, accents: 1, text: 1 };
export const boardTones = (darkBoard: boolean): BoardTones => darkBoard ? dark : light;

// Ссылки на тёмном холсте светлее. Повторно затемнять их как акценты не нужно.
export const linkInk = (darkBoard: boolean) => darkBoard ? '#59B1FF' : '#007CEB';

// У фоновых объектов свой способ смешивания цвета с основой.
export const darkFrame = {
  base: [21, 24, 29],
  scale: 0.68,
  tint: 0.14,
  contrastTint: 0.29,
  gray: '#1C2027',
  graphite: '#181C22',
  titleAccent: 0.12,
  outline: 0.31,
  titleLift: 8,
} as const;

// Задачи канбана и голосования используют оттенок статуса поверх тёмной подложки.
export const darkTask = { surface: '#26272C', tint: 0.15, edge: 0.34, arrow: 0.19 } as const;
export const mindBranchMix = (dark: boolean) => dark ? 0.67 : 0.5;
export const darkArtwork = 0.84;
export const darkStickyAuthor = 0.27;

export const darkTodo = {
  complete: 0.55, strike: 0.15, ring: 0.24, joint: 0.14, row: 0.03, stripe: 0.54,
} as const;

// Общий порог текста на заливке включает бирюзовый цвет палитры (55,87%).
// У списка дел отдельный порог переключает всю тему его элементов.
export const textContrast = { object: 0.56, todo: 0.2 } as const;
