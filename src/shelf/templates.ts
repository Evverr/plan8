import * as Y from 'yjs';
import { offlineApp } from '../offline';
import { sharedShelfOn } from '../labs/labs';
import { viewForStarter } from '../labs/starterContent';
import { Board } from '../model/board';
import { addChild, childPlace, type Toward } from '../model/mind';
import { newTable } from '../model/table';
import { DEFAULTS, uid, type Item, type ItemType, type Link } from '../model/types';
import { fitHeight, mindSize } from '../canvas/text';
import { preparePictures } from '../canvas/pictures';
import { newBoardId } from '../collab/connection';
import { readJSON, readText, writeJSON, writeText } from '../storage';
import { FOLDER_PALETTE, MAX_ROOT_FOLDERS, nextCardColor, pageColor, readFolders, writeFolders, readShelf, newEntry, writeShelf, placeOf, type FolderEntry } from './boards';
import { previewOf } from './preview';
import type { Theme } from '../canvas/renderer';

/** Unopened boards are pending copies. The editor consumes one on its first opening. */
export interface Template { title: string; items: Item[]; links: Link[] }

const DONE_KEY = 'planx-templates';
export const OBJECTS_FOLDER_KEY = 'planx-objects-in-about-v1';
export const STARTER_VERSION = '13-';
const COPY_KEY = 'planx-copy:';
export const TEMPLATES_FOLDER = 'Шаблоны';
const TEMPLATE_TITLES = ['Канбан-доска', 'Ретроспектива', 'План проекта'];
const DEFAULT_FOLDERS_KEY = 'planx-default-folders-v1';
const DEFAULT_FOLDERS = [
  { title: 'Проекты', color: FOLDER_PALETTE.blue.color },
  { title: TEMPLATES_FOLDER, color: FOLDER_PALETTE.yellow.color },
  { title: 'Новое', color: FOLDER_PALETTE.pink.color },
  { title: 'Временное', color: FOLDER_PALETTE.green.color },
];

/** Seed once, preserving existing folders, their contents and the home folder limit. */
function addDefaultFolders(now: number): void {
  if (readText(DEFAULT_FOLDERS_KEY)) return;
  const folders = readFolders();
  const roots = folders.filter((f) => placeOf(f.parent, folders) === null);
  const defaults: FolderEntry[] = [];
  let rootCount = roots.length;
  const initial = offlineApp
    ? [DEFAULT_FOLDERS[0], DEFAULT_FOLDERS[1], { title: 'Новое', color: FOLDER_PALETTE.gray.color }]
    : DEFAULT_FOLDERS;
  for (const item of initial) {
    const existing = roots.find((f) => f.title === item.title);
    if (existing) defaults.push({ ...existing, color: item.color });
    else if (rootCount < MAX_ROOT_FOLDERS) {
      defaults.push({ id: newBoardId(), ...item, defaultTitle: item.title, parent: null, created: now, opened: now });
      rootCount++;
    }
  }
  const ids = new Set(defaults.map((f) => f.id));
  writeText(DEFAULT_FOLDERS_KEY, '1');
  writeFolders([...defaults, ...folders.filter((f) => !ids.has(f.id))]);
}

/** Makes items one above another, in the order they're made. */
function maker() {
  let z = 0;
  const make = (type: ItemType, x: number, y: number, patch: Partial<Item> = {}): Item => {
    const it = { ...DEFAULTS[type], id: uid(), type, x, y, z: ++z, ...patch } as Item;
    const h = fitHeight(it);
    return h === null || patch.h !== undefined ? it : { ...it, h };
  };
  const title = (x: number, y: number, text: string, w = 1000) => make('text', x, y, { text, w, fs: 34, fw: 700 });
  const note = (x: number, y: number, text: string, w = 1000) => make('text', x, y, { text, w, fs: 17, tc: 'gray' });
  /** A frame and what's in it, which it then holds. */
  const frame = (x: number, y: number, w: number, h: number, text: string, inside: Item[]) =>
    make('frame', x, y, { w, h, text, members: inside.map((i) => i.id) });
  return { make, title, note, frame };
}

/** Columns of task cards, from planned to done. */
export function kanban(): Template {
  const { make, title, note, frame } = maker();
  const cols: Array<[string, string, Array<[string, boolean?]>]> = [
    ['Бэклог', 'yellow', [['Собрать требования к проекту'], ['Нарисовать макет главной страницы'], ['Подобрать подрядчика на рекламу'], ['Настроить рассылку']]],
    ['В работе', 'blue', [['Написать тексты для сайта'], ['Подготовить презентацию для инвесторов']]],
    ['На проверке', 'purple', [['Согласовать договор с подрядчиком']]],
    ['Готово', 'green', [['Придумать название', true], ['Собрать команду', true]]],
  ];
  const W = 300, GAP = 36, CARD = 260, items: Item[] = [
    make('icon', 0, -112, { icon: 'kanban', w: 44, h: 44, color: 'blue' }),
    title(60, -112, 'Канбан-доска'),
    note(0, -52, 'Перетаскивайте карточки из колонки в колонку. Сделанное отмечайте галочкой. Двойной клик по колонке сворачивает её.', 4 * W + 3 * GAP),
  ];
  cols.forEach(([name, color, cards], i) => {
    const x = i * (W + GAP), y = 20;
    const inside = cards.map(([text, done], k) => make('task', x + (W - CARD) / 2, y + 20 + k * 126, { w: CARD, text, color, done: done || undefined }));
    items.push(frame(x, y, W, 540, name, inside), ...inside);
  });
  return { title: TEMPLATE_TITLES[0], items, links: [] };
}

/** What went well, what got in the way, what to try, and what was agreed. */
export function retro(): Template {
  const { make, title, note, frame } = maker();
  const W = 400, GAP = 40;
  const items: Item[] = [
    make('icon', 0, -168, { icon: 'refresh-l', w: 44, h: 44, color: 'purple' }),
    title(60, -168, 'Ретроспектива'),
    note(0, -108, '1. Запустите общий таймер на 5 минут, и пусть каждый молча пишет стикеры.\n2. Поставьте реакции на самые важные стикеры.\n3. Запишите, что делаете дальше, в «Договорились».', 3 * W + 2 * GAP),
  ];
  const cols: Array<[string, string, string, string, string[]]> = [
    ['Что было хорошо', 'green', 'like', 'green', ['Быстро запустили сайт', 'Дизайнер был всегда на связи']],
    ['Что мешало', 'pink', 'dislike', 'red', ['Задачи менялись по ходу дела', 'Долгие созвоны']],
    ['Что попробуем', 'blue', 'idea-lamp', 'orange', ['Планировать на неделю вперёд', 'Созвоны не дольше 15 минут']],
  ];
  cols.forEach(([name, color, icon, iconColor, notes], i) => {
    const x = i * (W + GAP), y = 20;
    const inside = [
      make('icon', x + W - 56, y + 16, { icon, w: 40, h: 40, color: iconColor }),
      ...notes.map((text, k) => make('sticky', x + 24 + k * 180, y + 72, { text, color })),
    ];
    items.push(frame(x, y, W, 460, name, inside), ...inside);
  });
  const y = 540, done = ['Созвон по понедельникам, 15 минут', 'План на неделю — в пятницу', 'Новые задачи — только через бэклог'];
  const tasks = done.map((text, k) => make('task', 24 + k * 300, y + 24, { w: 270, text, color: 'yellow' }));
  items.push(frame(0, y, 3 * W + 2 * GAP, 160, 'Договорились', tasks), ...tasks);
  return { title: TEMPLATE_TITLES[1], items, links: [] };
}

/** A mind map of the project, and its stages in a table. */
export function projectPlan(): Template {
  const { make, title, note, frame } = maker();
  const items: Item[] = [];
  const get = (id: string) => items.find((i) => i.id === id);
  const root = make('mind', 0, 0, { text: 'Новый проект', fs: 18 });
  Object.assign(root, mindSize(root));
  items.push(root);
  /** A node growing from `parent` (the way of `toward` from the central topic), laid out as a "+" does. */
  const node = (parent: Item, text: string, toward?: Toward): Item => {
    const fs = parent === root ? 14 : 12, size = mindSize({ ...DEFAULTS.mind, type: 'mind', fs, parent: parent.id } as Item, text);
    const at = childPlace(parent, items, get, size.w, size.h, toward);
    const it = make('mind', at.x, at.y, { ...size, text, fs, parent: parent.id });
    items.push(it);
    for (const [id, pt] of addChild(it.id, items)) Object.assign(get(id)!, pt);
    return it;
  };
  const branches: Array<[string, Toward, string[]]> = [
    ['Цели', 1, ['Запуститься к весне', '1000 первых клиентов']],
    ['Задачи', 1, ['Сайт', 'Реклама', 'Поддержка клиентов']],
    ['Команда', -1, ['Руководитель', 'Дизайнер', 'Разработчик']],
    ['Риски', -1, ['Не хватит бюджета', 'Сдвинутся сроки']],
  ];
  for (const [text, toward, kids] of branches) {
    const b = node(root, text, toward);
    kids.forEach((k) => node(b, k));
  }
  const left = Math.min(...items.map((i) => i.x)), right = Math.max(...items.map((i) => i.x + i.w));
  const top = Math.min(...items.map((i) => i.y)), bottom = Math.max(...items.map((i) => i.y + i.h));

  const rows = [['Этап', 'Срок', 'Ответственный'], ['Подготовка', '1–15 ноября', ''], ['Запуск', '1 декабря', ''], ['Итоги', '20 декабря', '']];
  const t = newTable(3, rows.length);
  const cols = [200, 160, 200], tw = cols.reduce((s, v) => s + v, 0), th = t.h!;
  const fx = Math.round((left + right) / 2 - (tw + 48) / 2), fy = bottom + 80;
  const table = make('table', fx + 24, fy + 24, {
    ...t, cols, w: tw, cells: rows.flat(), cellFmt: rows.flat().map((_, i) => (i < 3 ? { fw: 700, bg: 'blue' } : null)),
  });
  const stages = frame(fx, fy, tw + 48, th + 48, 'Этапы', [table]);

  return {
    title: TEMPLATE_TITLES[2],
    items: [
      make('icon', left, top - 152, { icon: 'planning', w: 44, h: 44, color: 'green' }),
      title(left + 60, top - 152, 'План проекта'),
      note(left, top - 92, 'Добавляйте ветки кнопкой «+» у узла карты. Сроки и ответственных ведите в таблице.', Math.max(right - left, 600)),
      ...items, stages, table,
    ],
    links: [],
  };
}

export const TEMPLATES = [kanban, retro, projectPlan];

/** Unopened templates and copies don't have an IndexedDB document yet. */
export async function pendingPreview(id: string, theme: Theme): Promise<string | null> {
  const copy = readJSON<Template>(COPY_KEY + id);
  if (!copy) return null;
  const doc = new Y.Doc();
  try {
    const board = new Board(doc);
    board.replaceAll(copy.items, copy.links, copy.title);
    board.setPresentation(await viewForStarter(board));
    await preparePictures(board.list());
    return previewOf(board, theme);
  } catch {
    return null;
  } finally {
    doc.destroy();
  }
}

/** Older shelves used random IDs and no origin flag. Match the creation batch that
 * addDefaultFolders and addTemplates wrote, so a later user-created namesake stays literal. */
export function upgradeDefaultTitles(): void {
  if (readText(DONE_KEY) !== '1') return;
  const folders = readFolders(), boards = readShelf() ?? [];
  const folderTitles = new Set(DEFAULT_FOLDERS.map(f => f.title));
  const batches = new Map<number, Set<string>>();
  function record(time: number, title: string) {
    const names = batches.get(time) ?? new Set<string>();
    names.add(title);
    batches.set(time, names);
  }
  for (const f of folders) if (folderTitles.has(f.title)) record(f.created, f.title);
  function seedTime(b: { title: string; created: number }) {
    const index = TEMPLATE_TITLES.indexOf(b.title);
    return index < 0 ? undefined : b.created - (TEMPLATE_TITLES.length - index);
  }
  for (const b of boards) {
    const time = seedTime(b);
    if (time !== undefined) record(time, b.title);
  }
  // There was only one initial shelf. A later set of same-named copies cannot also be the seed.
  const seed = [...batches].filter(([, names]) => names.size > 1)
    .sort(([a, left], [b, right]) => right.size - left.size || a - b)[0]?.[0];
  const isDemo = (b: typeof boards[number]) => {
    const time = seedTime(b);
    if (time === undefined) return false;
    return time === seed || readJSON<{ title?: string }>(COPY_KEY + b.id)?.title === b.title;
  };
  if (folders.some(f => folderTitles.has(f.title) && f.created === seed))
    writeFolders(folders.map(f => folderTitles.has(f.title) && f.created === seed ? { ...f, defaultTitle: f.title } : f));
  const marked = boards.map(b => isDemo(b) ? { ...b, defaultTitle: b.title } : b);
  if (marked.some((b, i) => b !== boards[i])) writeShelf(marked);
  writeText(DONE_KEY, '2');
}

/** Only upgrade a local shelf still containing the old sample set. An unrelated
 * board, a renamed folder or an edited example must never be moved automatically. */
export function legacyExamples() {
  if (sharedShelfOn() || readText(DONE_KEY) !== '2') return false;
  const roots = readFolders().filter(f => !f.trashedAt);
  if (roots.length !== DEFAULT_FOLDERS.length || !DEFAULT_FOLDERS.every(d =>
    roots.some(f => !f.parent && f.defaultTitle === d.title && f.title === d.title && f.color === d.color))) return false;
  const boards = readShelf() ?? [];
  return TEMPLATE_TITLES.every(t => boards.some(b => b.defaultTitle === t)) &&
    boards.every(b => b.trashedAt || (b.title === b.defaultTitle && TEMPLATE_TITLES.includes(b.title) &&
      !b.pinned && b.opened === b.created && b.edited === b.created && !!readText(COPY_KEY + b.id)));
}

/** Puts the default folders and ready-made boards on the shelf, once per browser. */
export async function addTemplates(now = Date.now()): Promise<void> {
  const version = readText(DONE_KEY);
  const legacy = !offlineApp && version === '2' && legacyExamples();
  if (!offlineApp && (!version || legacy)) {
    const { installStarters } = await import('../labs/starterBoards');
    installStarters(now, legacy ? 'upgrade' : 'initial');
    return;
  }
  const moveSwot = version === '3-en' || version === '3-ru';
  const refreshStarters = /^(?:[3-9]|10|11)-(en|ru)$/.test(version ?? '');
  const refreshWelcome = version?.startsWith('12-');
  if (!version?.startsWith(STARTER_VERSION) && !refreshStarters && !refreshWelcome) addDefaultFolders(now);
  const folders = readFolders();
  const folder = folders.find((f) => f.title === TEMPLATES_FOLDER && placeOf(f.parent, folders) === null);
  const temporary = folders.find(f => f.defaultTitle === 'Временное' && !f.parent && !f.trashedAt);
  const moveObjects = !offlineApp && !!version && !readText(OBJECTS_FOLDER_KEY);
  const about = folders.find(f => f.defaultTitle === 'О приложении' && !f.parent && !f.trashedAt);
  const saved = readShelf() ?? [];
  const boards = saved.map((b) => {
    // Move only the original demos from the root, once. Never infer identity from a board title.
    if ((refreshStarters || moveObjects) && !b.folder && !b.trashedAt) {
      const meta = b.starter ?? readJSON<{ starter?: { key: string } }>(COPY_KEY + b.id)?.starter;
      if (moveObjects && meta?.key === 'objects' && about) return { ...b, folder: about.id };
      if (refreshStarters && meta?.key === 'welcome' && temporary) return { ...b, folder: temporary.id };
      if (moveSwot && meta?.key === 'swot' && folder && !folder.trashedAt) return { ...b, folder: folder.id };
    }
    // Store named legacy colours as the exact shade already shown on this card.
    if (b.color?.startsWith('#')) return b;
    return { ...b, color: b.color ? pageColor(b.color) : nextCardColor() };
  });
  if (version) {
    if (boards.some((b, i) => b !== saved[i])) writeShelf(boards);
    if (moveObjects) writeText(OBJECTS_FOLDER_KEY,'1');
    if (refreshStarters || refreshWelcome) {
      const { localizeStarters } = await import('../labs/starterBoards');
      localizeStarters(version.endsWith('-en') ? 'en' : 'ru', refreshStarters);
    }
    return;
  }
  writeText(DONE_KEY, '2');
  const made = TEMPLATE_TITLES.map((title, index) => {
    const id = newBoardId();
    writeJSON(COPY_KEY + id, { items: [], links: [], title });
    return newEntry(id, { title, defaultTitle: title, folder: folder?.id, color: nextCardColor() }, now + TEMPLATE_TITLES.length - index);
  });
  writeShelf([...boards, ...made]);
}
