/**
 * Правила цвета холста. Значения умножают каналы RGB, 1 = исходный цвет.
 * Применяются только при отображении. Цвет и непрозрачность на доске не меняются.
 * Панели используют собственную палитру в styles/theme.css.
 */
const dark = {
  objects: 0.77,     // Стикеры, стопки, фигуры и заливка объекта «Карточка».
  backgrounds: 0.75, // Фреймы, списки дел, канбан и ячейки таблиц.
  accents: 0.75,     // Обводки, линии, майнд-карты, рисунки и иконки.
  text: 0.75,        // Цвет текста, заданный вручную.
} as const;

export type BoardTones = Readonly<Record<keyof typeof dark, number>>;
const light: BoardTones = { objects: 1, backgrounds: 1, accents: 1, text: 1 };
export const boardTones = (darkBoard: boolean): BoardTones => darkBoard ? dark : light;

// Ссылки на тёмном холсте светлее. Повторно затемнять их как акценты не нужно.
export const linkInk = (darkBoard: boolean) => darkBoard ? '#59B1FF' : '#007CEB';

// У фоновых объектов свой способ смешивания цвета с основой.
export const darkFrame = {
  base: [21, 24, 29],
  scale: 0.6,
  tint: 0.12,
  contrastTint: 0.3,
  gray: '#1C2027',
  graphite: '#181C22',
  titleAccent: 0.18,
  titleLift: 8,
} as const;

// Задачи канбана и голосования используют оттенок статуса поверх тёмной подложки.
export const darkTask = { surface: '#26272C', tint: 0.16, edge: 0.35 } as const;
export const mindBranchMix = 0.5;

// Общий порог текста на заливке включает бирюзовый цвет палитры (55,87%).
// У списка дел отдельный порог переключает всю тему его элементов.
export const textContrast = { object: 0.56, todo: 0.2 } as const;
