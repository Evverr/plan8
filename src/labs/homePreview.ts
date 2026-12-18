import { colour, slider, type Group, type Label } from './boardPreview';

// Dark defaults come from shelf.css. Overrides live on this shelf alone until the popup closes.
export function homeControls(style: Pick<CSSStyleDeclaration, 'getPropertyValue'>, shelf?: HTMLElement | null): Group[] {
  function field(id: string, label: Label) {
    const name = 'home-' + id, prop = '--' + name;
    const value = style.getPropertyValue(prop).trim();
    const set = (next: string) => {
      if (next.toUpperCase() === value.toUpperCase()) shelf?.style.removeProperty(prop);
      else shelf?.style.setProperty(prop, next);
    };
    return value.endsWith('%')
      ? slider(name, label, parseFloat(value) / 100, n => set(Math.round(n * 100) + '%'))
      : colour(name, label, value, set);
  }

  return [
    { label: ['Мои доски', 'My boards'], fields: [
      field('shelf', ['Фон главной', 'Home background']),
      field('paper', ['Бумага', 'Paper']),
      field('plank', ['Яркость полки', 'Shelf brightness']),
      field('empty', ['Пустая доска', 'Blank board']),
      field('titles', ['Подписи досок', 'Board titles']),
      field('muted', ['Вторичные подписи', 'Secondary labels']),
    ] },
    { label: ['Шапка и поиск', 'Header and search'], fields: [
      field('head', ['Цвет шапки', 'Header colour']),
      field('head-alpha', ['Плотность шапки', 'Header opacity']),
      field('search', ['Фон поиска', 'Search background']),
      field('search-border', ['Граница поиска', 'Search border']),
      field('menu', ['Иконка меню', 'Menu icon']),
      field('menu-hover', ['Иконка меню при наведении', 'Menu icon on hover']),
      field('language', ['Выбор языка', 'Language icon']),
      field('language-hover', ['Выбор языка при наведении', 'Language icon on hover']),
    ] },
    { label: ['Обложки', 'Covers'], fields: [
      field('cover', ['Примесь своего цвета', 'Custom colour mix']),
      field('thumbnail', ['Затемнение миниатюры', 'Thumbnail shading']),
      field('cover-blue', ['Голубая доска', 'Blue board']),
      field('cover-yellow', ['Жёлтая доска', 'Yellow board']),
      field('cover-purple', ['Фиолетовая доска', 'Purple board']),
      field('cover-gray', ['Серая доска', 'Grey board']),
      field('cover-red', ['Красная доска', 'Red board']),
      field('cover-orange', ['Оранжевая доска', 'Orange board']),
      field('cover-green', ['Зелёная доска', 'Green board']),
      field('cover-teal', ['Бирюзовая доска', 'Teal board']),
      field('cover-pink', ['Розовая доска', 'Pink board']),
    ] },
  ];
}
