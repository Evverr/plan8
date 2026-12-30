import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Board } from '../src/model/board';
import { carried, hiddenIn } from '../src/editor/frames';
import { frameAppearance } from '../src/model/frame';
import { normalUrl } from '../src/labs/textLink';
import { installStarters, localizeStarters, starterView } from '../src/labs/starterBoards';
import { embeddedLesson, installedGuide, resolveWelcome } from '../src/labs/welcomeRoute';
import { nextBoardTitle, welcomeButtonPosition } from '../src/labs/actionDemo/welcome';
import { DOODLES, doodle, doodlePicture } from '../src/canvas/doodles';
import { FOLDER_PALETTE, newEntry, readFolders, readShelf, readThumb, writeFolders, writeShelf, writeThumb, type BoardEntry } from '../src/shelf/boards';
import { addTemplates, type Template } from '../src/shelf/templates';
import previousRu from '../src/shelf/starter/previous-ru.json';
import previousEn from '../src/shelf/starter/previous-en.json';
import previousWelcomeLogo from '../src/shelf/starter/previous-welcome-logo.json';

let lang: 'ru' | 'en';
vi.mock('../src/i18n/english', async original => ({
  ...await original<typeof import('../src/i18n/english')>(), currentLocale: () => lang,
}));

const storage = new Map<string, string>();
const key = (entry: BoardEntry) => 'planx-copy:' + entry.id;
const copy = (entry: BoardEntry): Template => JSON.parse(storage.get(key(entry))!);
const names = {
  ru: ['Привет!', 'Базовые действия', 'Объекты', 'Панели', 'SWOT анализ', 'Логические схемы', 'Компоненты', 'Майнд-карта', 'Схема', 'Тикет'],
  en: ['Hello!', 'The basics', 'Objects', 'Toolbars', 'SWOT analysis', 'Flowcharts', 'Components', 'Mind map', 'Diagram', 'Ticket'],
};
beforeEach(() => {
  lang = 'ru';
  storage.clear();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

function checkWelcome(entries: BoardEntry[]) {
  const welcome = copy(entries[0]);
  const board = new Board();
  try {
    board.replaceAll(welcome.items, welcome.links, welcome.title);
    const items = board.list(), hidden = hiddenIn(board, items);
    const visible = items.filter(i => !hidden.has(i.id));
    const button = welcomeButtonPosition(board)!;
    const panels = board.get('welcome11~welcome29')!, basics = board.get('welcome1~welcome29')!;
    const objects = board.get('welcome19~welcome29')!, feedback = board.get('welcome23~welcome29')!;
    expect(panels.y).toBe(basics.y);
    expect(objects.y).toBe(feedback.y);
    expect(panels.x).toBe(objects.x);
    expect(basics.x).toBe(feedback.x);
    expect(basics.x - panels.x - panels.w).toBe(28);
    expect(objects.y - panels.y - panels.h).toBe(31);
    const home = board.get('welcome34')!, caption = board.get('welcome35')!;
    expect(button.x).toBe(feedback.x + feedback.w / 2 + 12);
    expect(button.y).toBe(feedback.y + feedback.h + 62.5);
    expect(home.y).toBe(618);
    expect(caption.y).toBe(648);
    for (const line of [home, caption]) {
      expect(line.x + line.w / 2).toBe(667);
      expect(line.ta).toBe('center');
    }
    expect(visible.some(i => i.text === (lang === 'en' ? 'Hello! I’m' : 'Привет! Я'))).toBe(true);
    const captions = items.filter(i => ['welcome4', 'welcome9'].includes(i.from ?? i.id));
    expect(captions).toHaveLength(10);
    expect(captions.filter(i => i.text?.endsWith('.'))).toHaveLength(0);
    expect(items.find(i => i.id === 'welcome23~welcome9')?.text).toBe(lang === 'ru'
      ? 'интересно, кто будет пользоваться \nи что захочет добавить' : 'How do you use Plan, and what\nwould you like us to add?');
    expect(items.some(i => i.id === 'welcome8')).toBe(false);
    expect(board.get('welcome16')).toMatchObject({ fs: 36, y: 71 });
    expect(board.get('welcome3')).toMatchObject({ w: 127, h: 34 });
    expect(board.get('p1lyc088677l')).toBeUndefined();
    expect(board.get('quovw8v99n0g')).toBeUndefined();
    expect(board.get('welcome2')).toMatchObject({ fs: 16, lh: 1.3, to: 0.79 });
    expect(board.get('welcome2')?.text?.split('\n')).toHaveLength(3);
    expect(board.get('welcome2')?.text).not.toMatch(/[.!]$/);
    expect(feedback).toMatchObject({ shadowY: 6, shadowBlur: 6 });
    const linked = visible.filter(i => i.links?.length);
    expect(linked).toHaveLength(5);
    for (const i of linked) {
      const link = i.links![0];
      expect(link.s).toBe(0);
      expect(link.e).toBe(i.text!.length);
      expect(normalUrl(link.url)).toBe(link.url);
      const destination = new URL(link.url, 'https://example.org/tools/plan/?board=' + entries[0].id);
      expect(destination.pathname).toBe('/tools/plan/');
      const target = entries.find(b => b.id === destination.searchParams.get('board'));
      if (target) expect(target.title).toBe(i.text);
      else expect(['?', '?wishlist']).toContain(link.url);
    }
    expect(linked.map(i => i.links![0].url).sort()).toEqual([
      '?', '?wishlist', ...entries.slice(1, 4).map(b => '?board=' + b.id),
    ].sort());
    board.update('welcome34', { x: 100, y: 300 });
    expect(welcomeButtonPosition(board)).toEqual(button);
    board.remove(['welcome34', 'welcome35']);
    expect(welcomeButtonPosition(board)).toEqual(button);
  } finally { board.doc.destroy(); }
}

describe('bundled web boards', () => {
  it('recognises a locally installed set even if a shared Hello was opened first', () => {
    lang = 'ru';
    const shared = newEntry('shared', { title: 'Привет!', starter: { key: 'welcome', language: lang } });
    writeShelf([shared]);
    expect(installedGuide([shared])).toBeUndefined();
    installStarters(100);
    const entries = readShelf()!;
    const ids = installedGuide(entries)!;
    expect(ids.welcome).toBe(entries[1].id);
    storage.delete('planx-welcome-set');
    storage.delete(key(entries[1]));
    expect(installedGuide(entries)).toEqual(ids);
    entries.forEach(b => storage.delete(key(b)));
    expect(installedGuide(entries)).toEqual(ids);
    expect(installedGuide(entries.map(b => b.id === ids.panels ? { ...b, trashedAt: 200 } : b))).toBeUndefined();
  });

  it('only redirects the three local lessons out of an embedded welcome', async () => {
    lang = 'en';
    installStarters(100);
    const ids = installedGuide(readShelf()!)!;
    vi.stubGlobal('location', { search: '?board=' + ids.welcome });
    Object.assign(window, { top: {}, self: window });
    const card = copy(readShelf()![0]).items.find(i => i.id === 'welcome11~welcome15')!;
    for (const k of ['panels', 'basics', 'objects']) {
      expect(embeddedLesson('?board=' + ids[k], card)).toBe('?welcome=' + k);
    }
    for (const url of ['?', '?wishlist', '?board=custom', 'https://example.com/?board=' + ids.panels]) {
      expect(embeddedLesson(url, card)).toBe(url);
    }
    expect(embeddedLesson('?board=' + ids.panels, { ...card, id: 'other' })).toBe('?board=' + ids.panels);
    Object.assign(window, { top: window });
    expect(embeddedLesson('?board=' + ids.panels, card)).toBe('?board=' + ids.panels);
    expect(await resolveWelcome(new URL('https://example.com/?welcome&board=shared'))).toBeUndefined();
    expect(await resolveWelcome(new URL('https://example.com/?welcome=custom'))).toBeUndefined();
  });

  it.each(['ru', 'en'] as const)('fits stock %s card links even when the saved font metrics differ', language => {
    lang = language === 'ru' ? 'en' : 'ru';
    installStarters(500);
    const t = copy(readShelf()![0]);
    lang = language;
    localizeStarters();
    const expected = copy(readShelf()![0]).items.filter(i => i.from === 'welcome15');
    expect(expected).toHaveLength(4);
    const board = new Board();
    try {
      board.replaceAll(t.items, t.links, t.title);
      // Sync can measure the instances in another browser before Inter loads.
      for (const card of expected) board.update(card.id, { w: 51 });
      const saved = board.getDataVersion();
      const view = starterView(new Set(board.items.keys()), language)!;
      board.setPresentation(view);
      for (const card of expected) {
        const shown = board.get(card.id)!;
        expect(shown.w).toBeGreaterThanOrEqual(card.w);
        expect(shown).toMatchObject({ text: card.text, links: card.links, x: card.x, y: card.y, fs: card.fs });
        expect(board.items.get(card.id)!.get('w')).toBe(51);
      }
      expect(board.getDataVersion()).toBe(saved);
      for (const edit of [{ text: 'Custom' }, { autoWidth: false }, { localGeometry: { w: 51 } }]) {
        const custom = { ...expected[0], w: 51, ...edit };
        view.item(custom);
        expect(custom.w).toBe(51);
      }
    } finally { board.doc.destroy(); }
  });

  it.each(['ru', 'en'] as const)('shows the new %s welcome logo without overwriting custom artwork or layout', language => {
    lang = language;
    installStarters(500);
    const t = copy(readShelf()![0]);
    const logo = t.items.find(i => i.id === 'welcome3')!;
    expect(logo.src).toMatch(/^data:image\/webp;base64,/);
    expect(logo.src).not.toBe(previousWelcomeLogo.src);
    const board = new Board();
    try {
      board.replaceAll(t.items, t.links, t.title);
      board.update(logo.id, { src: previousWelcomeLogo.src, x: 120, w: 180 });
      const saved = board.getDataVersion();
      board.setPresentation(starterView(new Set(board.items.keys()), language));
      expect(board.get(logo.id)).toMatchObject({ src: logo.src, x: 120, w: 180 });
      expect(board.getDataVersion()).toBe(saved);
      board.update(logo.id, { src: 'data:image/png;base64,AAAA' });
      expect(board.get(logo.id)?.src).toBe('data:image/png;base64,AAAA');
    } finally { board.doc.destroy(); }
  });

  it.each(['ru', 'en'] as const)('retires the %s welcome pair from pending copies and old previews without rewriting live boards', async language => {
    lang = language;
    installStarters(500);
    const [welcome, basics] = readShelf()!;
    const old = copy(welcome);
    const portrait = 'p1lyc088677l', caption = 'quovw8v99n0g';
    old.items.push(
      { id: portrait, type: 'image', doodle: 'p-03-red-hair', x: 848, y: 614, w: 108, h: 108, z: 191 },
      { id: caption, type: 'text', text: language === 'ru' ? 'Поехали!' : 'Let’s go!', x: 871, y: 725, w: 64, h: 18, z: 190 },
    );
    storage.set(key(welcome), JSON.stringify(old));
    storage.set('planx-templates', '12-' + language);
    for (const dark of [true, false]) writeThumb(welcome.id, 'old', { dark, alternate: true });
    writeThumb(basics.id, 'unchanged', { dark: false });
    await addTemplates(600);
    expect(copy(welcome).items).toEqual(old.items.slice(0, -2));
    expect(readThumb(welcome.id, true)).toBeNull();
    expect(readThumb(welcome.id, false)).toBeNull();
    expect(readThumb(basics.id, false)).toBe('unchanged');
    const board = new Board();
    try {
      board.replaceAll(old.items, old.links, old.title);
      const saved = board.getDataVersion();
      board.setPresentation(starterView(new Set(board.items.keys()), language));
      expect(board.list()).toHaveLength(36);
      expect(board.get(portrait)).toBeUndefined();
      expect(board.get(caption)).toBeUndefined();
      expect(board.itemsForSync()).toHaveLength(38);
      expect(board.getDataVersion()).toBe(saved);
      board.update(caption, { text: 'My note' });
      board.update(portrait, { x: 125 });
      expect(board.get(caption)?.text).toBe('My note');
      expect(board.get(portrait)?.x).toBe(125);
    } finally { board.doc.destroy(); }
  });

  it('moves an untouched legacy home link without moving a customized caption or editing the document', () => {
    installStarters(500);
    const t = copy(readShelf()![0]);
    const board = new Board();
    try {
      board.replaceAll(t.items, t.links, t.title);
      board.update('welcome34', { x: 800.5, y: 661 });
      board.update('welcome35', { x: 728, y: 750 });
      const saved = JSON.stringify(board.items.toJSON());
      board.setPresentation(starterView(new Set(board.items.keys()), 'en'));
      expect(board.get('welcome34')).toMatchObject({ x: 562, y: 630, text: 'Back home' });
      expect(board.get('welcome35')).toMatchObject({ x: 728, y: 750 });
      expect(JSON.stringify(board.items.toJSON())).toBe(saved);
    } finally { board.doc.destroy(); }
  });

  it.each(['ru', 'en'] as const)('centres the previous %s footer locally in both languages', language => {
    lang = language;
    installStarters(500);
    const t = copy(readShelf()![0]);
    const board = new Board();
    try {
      board.replaceAll(t.items, t.links, t.title);
      board.update('welcome34', { x: language === 'ru' ? 582 : 568, y: 630, ta: language === 'ru' ? undefined : 'center' });
      board.update('welcome35', { x: 495, y: 660 });
      const saved = board.getDataVersion();
      for (const target of ['ru', 'en'] as const) {
        board.setPresentation(starterView(new Set(board.items.keys()), target));
        const home = board.get('welcome34')!, caption = board.get('welcome35')!;
        expect(home.x + home.w / 2).toBe(622);
        expect(caption.x + caption.w / 2).toBe(622);
        expect(home.ta).toBe('center');
        expect(board.getDataVersion()).toBe(saved);
      }
    } finally { board.doc.destroy(); }
  });

  it('uses the same ten capybara IDs and separate artwork for both languages', () => {
    const pack = DOODLES.filter(d => d.set === 'capybara');
    expect(pack).toHaveLength(10);
    for (const { id } of pack) {
      const ru = doodle(id, 'ru')!, en = doodle(id, 'en')!;
      expect(en.id).toBe(ru.id);
      expect(en.url).toBe(ru.url.replace('/capybara/', '/capybara/en/'));
      expect(en.outlined).toBe(en.url);
      expect(en.outlined).not.toBe(ru.outlined);
    }
    expect(doodle('bright-03-rocket', 'en')).toBe(doodle('bright-03-rocket', 'ru'));
  });

  it('numbers blank boards from the current shelf without taking over similarly named boards', () => {
    for (const base of ['Новая', 'New']) {
      const boards = [{ title: base + ' board' }, { title: base + ' 20' }];
      for (const name of [base, base + ' 2', base + ' 3']) {
        expect(nextBoardTitle(boards, base)).toBe(name);
        boards.push({ title: name });
      }
    }
  });

  it.each(['ru', 'en'] as const)('keeps Projects third after creating a board from a shared Hello link (%s)', async language => {
    lang = language;
    const projects = { id: 'early', title: 'Проекты', defaultTitle: 'Проекты', parent: null,
      color: FOLDER_PALETTE.gray.color, created: 10, opened: 10 };
    const board = newEntry('mine', { title: 'New', folder: projects.id }, 11);
    writeFolders([projects]);
    writeShelf([board]);
    await addTemplates(500);
    const installed = readFolders();
    expect(installed.map(f => f.title)).toEqual(['О приложении', 'Шаблоны', 'Проекты', 'Временное']);
    expect(installed[2]).toEqual(projects);
    expect(readShelf()!.find(b => b.id === board.id)).toEqual(board);

    const manual = [projects, installed[1], installed[0], installed[3]];
    writeFolders(manual);
    await addTemplates(600);
    expect(readFolders()).toEqual(manual);
    installStarters(700, 'add');
    expect(readFolders()).toEqual(manual);
  });

  it.each(['ru', 'en'] as const)('creates the %s set once with working links and no private content', async language => {
    lang = language;
    await addTemplates(500);
    const first = readShelf()!;
    await addTemplates(600);
    expect(readShelf()).toEqual(first);
    expect(first.map(b => b.title)).toEqual(names[lang]);
    expect(copy(first[2]).items.find(i => i.id === 'objects47')).toMatchObject({
      text: lang === 'ru' ? 'Объекты и задачи' : 'Objects and tasks', to: 0.95,
    });
    expect(first.map(b => b.items)).toEqual([36, 36, 48, 104, 36, 20, 44, 40, 65, 99]);
    expect(copy(first[3]).items.find(i => i.id === 'panels28')).toMatchObject({ emoji: 'emoji-0', x: 447, y: 820 });
    expect(new Set(first.map(b => b.id)).size).toBe(names[lang].length);
    expect(first[0].opened).toBeGreaterThan(first[1].opened);
    const folders = readFolders();
    expect(folders.map(f => f.title)).toEqual(['О приложении', 'Шаблоны', 'Проекты', 'Временное']);
    expect(folders.map(f => f.color)).toEqual(['#3985E4', '#6E788E', '#EEAD30', '#E95581']);
    expect(folders.map(f => first.filter(b => b.folder === f.id).length)).toEqual([5, 4, 0, 1]);
    expect(first[2].folder).toBe(folders[0].id);
    expect(first[0].folder).toBe(folders[3].id);
    expect(first.filter(b => b.folder === folders[1].id).map(b => b.title)).toEqual([
      ...names[lang].slice(4, 6), ...names[lang].slice(8, 10),
    ]);
    expect(first.map(copy).flatMap(t => t.links)).toHaveLength(165);
    const notes = first.map(copy).flatMap(t => t.items.filter(i => i.type === 'sticky'));
    expect(notes).toHaveLength(61);
    expect(notes.every(i => i.va === undefined)).toBe(true);
    for (const entry of first) {
      const t = copy(entry);
      expect(t.title).toBe(entry.title);
      const ids = new Set(t.items.map(i => i.id));
      expect(ids.size).toBe(entry.items);
      for (const item of t.items) {
        expect(item.ly).toBeUndefined();
        if (item.type === 'sticky' && item.text) expect(item.text).not.toMatch(/\.$/);
        for (const id of [...(item.members ?? []), item.parent, item.host, item.first, item.calendarOwner]) {
          if (id) expect(ids.has(id), id).toBe(true);
        }
      }
      for (const link of t.links) {
        expect(ids.has(link.from) && ids.has(link.to)).toBe(true);
      }
      const content = JSON.stringify(t, (k, value) => k === 'doodle' ? undefined : value);
      expect(content.match(/localhost|127\.0\.0\.1|https?:\/\/|"(?:pa|pv|standsIn)":/g)).toBeNull();
      if (lang === 'en') expect(content.match(/[а-яё]+/gi)).toBeNull();
    }
    checkWelcome(first);
  });

  it.each(['ru', 'en'] as const)('keeps the %s Ticket editable inside its locked frame in Templates', language => {
    lang = language;
    installStarters(500);
    const entry = readShelf()!.find(b => b.starter?.key === 'ticket')!;
    expect(entry.folder).toBe(readFolders().find(f => f.defaultTitle === 'Шаблоны')!.id);
    const { items, links } = copy(entry);
    const board = new Board();
    try {
      board.replaceAll(items, links, entry.title);
      const frame = board.get('ticket0')!;
      expect(frame).toMatchObject({type:'frame', lock:true, hideFrameTitle:true, rad:59, w:2211, h:2055});
      expect(carried(board, [frame], board.list()).size).toBe(99);
      expect(items.some(i => i.webObject || i.csvCreatedAt || (i.id !== frame.id && i.lock))).toBe(false);
      expect(items.filter(i => i.shapeLine).map(i => i.born)).toEqual([1, 2, 3, 4]);
      expect(new Set(items.filter(i => i.sequence?.role === 'lane').map(i => i.gp?.[0])).size).toBe(6);
      const dots = items.filter(i => i.sequence?.role === 'number');
      expect(dots).toHaveLength(23);
      expect(dots.every(i => i.w === 24 && i.h === 24)).toBe(true);
      expect(links).toHaveLength(23);
      expect(links.every(l => l.inserts?.length === 1 && board.get(l.inserts[0].id)?.aboveLine)).toBe(true);
      const loop = links.find(l => l.from === l.to)!;
      expect(loop).toMatchObject({style:'elbow', elbowRadius:'max'});
      expect(loop.via).toHaveLength(2);
      expect(board.get(loop.inserts![0].id)?.text).toBe(lang === 'ru' ? 'Создать уникальный QR-код' : 'Generate a unique QR code');
    } finally { board.doc.destroy(); }
  });

  it.each(['ru', 'en'] as const)('places the editable %s museum diagram in Templates', language => {
    lang = language;
    installStarters(500);
    const entry = readShelf()!.find(b => b.starter?.key === 'diagram')!;
    expect(entry.folder).toBe(readFolders().find(f => f.defaultTitle === 'Шаблоны')!.id);
    const {items, links} = copy(entry);
    const outer = items.find(it => it.type === 'frame' && it.text === entry.title)!;
    const frames = items.filter(it => it.type === 'frame' && it !== outer);
    expect(frameAppearance(outer, false).fill).toBe('rgb(255, 255, 255)');
    expect(outer.fo ?? 1).toBe(1);
    expect(outer.hideFrameTitle).toBeFalsy();
    const board = new Board();
    try {
      board.replaceAll(items, links, entry.title);
      expect(carried(board, [outer], board.list()).size).toBe(items.length);
    } finally { board.doc.destroy(); }
    const labels = items.filter(it => it.joint);
    expect(frames).toHaveLength(6);
    expect(links).toHaveLength(50);
    expect(labels).toHaveLength(11);
    expect(outer).toMatchObject({ lock:true, rad:33, so:0, w:4185, h:1516 });
    expect(items.find(it => it.fw === 700)).toMatchObject({ fs:48, type:'text' });
    expect(items.some(it => it.webObject || it.type === 'image' || (it !== outer && it.lock))).toBe(false);
    const sizes = items.flatMap(i => [i.w, i.h, i.fs, i.sw, i.rad]);
    for (const n of [...sizes, ...links.map(l => l.lw)]) {
      if (n != null) expect(n).toBe(Number(n.toFixed(1)));
    }
    expect(items.find(it => it.text === (lang === 'ru' ? 'Выдать билеты' : 'Issue tickets')))
      .toMatchObject({ shape:'parallelogram', parallelogramSlope:.25 });
    for (const label of labels) {
      expect(links.some(l => l.inserts?.some(a => a.id === label.id))).toBe(true);
      expect(frames.some(f => f.members?.includes(label.id))).toBe(true);
    }
  });

  it('uses editable toolbar buttons, edge controls and a selection outline instead of screenshots', () => {
    installStarters(500);
    const [, basics, , panels] = readShelf()!.map(copy);
    for (const { items } of [basics, panels]) {
      expect(items.some(i => i.src || (i.type === 'image' && !i.doodle))).toBe(false);
      const icons = items.filter(i => i.type === 'icon');
      expect(icons).toHaveLength(items === basics.items ? 9 : 33);
      for (const i of icons) {
        expect(i.iconArt?.id).toBe(i.icon);
        expect(i.iconArt?.paths.length).toBeGreaterThan(0);
      }
    }
    const rails = panels.items.filter(i => i.color === 'panel-surface');
    expect(rails.map(i => Math.min(i.w, i.h))).toEqual([30, 30, 30, 30]);
    expect(panels.items.find(i => i.id === 'panels-menu-ring')).toMatchObject({
      type: 'ellipse', sc: 'blue', color: 'none', w: 42, h: 42, x: 2165, y: -261,
    });
    const frame = basics.items.find(i => i.id === 'basics3')!;
    expect(frame).toMatchObject({ type: 'frame', color: 'gray', rad: 60, fo: 0.59, hideFrameTitle: true });
    expect(new Set(frame.members)).toEqual(new Set(basics.items.filter(i => i !== frame && i.id !== 'basics11').map(i => i.id)));
    const background = basics.items.find(i => i.id === 'basics0-background')!;
    expect(background).toMatchObject({ type: 'rect', color: '#55ACFB', fo: 0.09, sc: 'none', x: 420, y: 294, w: 751, h: 349 });
    expect(background.gp).toBeUndefined();
    expect(background.z).toBeGreaterThan(frame.z);
    const figure = basics.items.filter(i => i.id.startsWith('basics0') && i !== background);
    for (const it of figure) {
      expect(it.z).toBeGreaterThan(background.z);
      expect(it.x >= background.x && it.x + it.w <= background.x + background.w).toBe(true);
      expect(it.y >= background.y && it.y + it.h <= background.y + background.h).toBe(true);
    }
    expect(figure.filter(i => i.type === 'polygon' && i.vh)).toHaveLength(3);
    expect(figure.find(i => i.id === 'basics0')).toMatchObject({ type: 'rect', color: '#55ACFB' });
    expect(figure.find(i => i.id === 'basics0-ghost')).toMatchObject({ color: '#55ACFB', fo: 0.23 });
    expect(figure.find(i => i.id === 'basics0-outline')?.sc).toBe('panel-selection');
    expect(figure.find(i => i.id === 'basics0-dot')?.type).toBe('ellipse');
    expect(basics.links).toHaveLength(6);
  });

  it.each(['ru', 'en'] as const)('upgrades the three unopened %s guides without moving boards or breaking their links', async language => {
    lang = language;
    installStarters(500);
    const entries = readShelf()!;
    const originals = entries.map(copy);
    const [welcome, basics, , panels] = entries.map(copy);
    welcome.items.find(i => i.id === 'welcome36')!.id = 'welcome8';
    basics.items.find(i => i.id === 'basics3')!.h = 1141;
    panels.items = panels.items.filter(i => i.id !== 'panels-menu-ring');
    const oldEntries = structuredClone(entries);
    oldEntries[3].items = panels.items.length;
    writeShelf(oldEntries);
    for (const [idx, data] of [[0, welcome], [1, basics], [3, panels]] as const) {
      storage.set(key(entries[idx]), JSON.stringify(data));
    }
    storage.set('planx-templates', '10-' + language);
    await addTemplates(600);
    expect(storage.get('planx-templates')).toBe('13-' + language);
    expect(readShelf()).toEqual(entries);
    expect(entries.map(copy)).toEqual(originals);
    checkWelcome(entries);
  });

  it.each(['4-ru', '5-ru', '6-ru'])('refreshes only pending %s artwork in place and preserves its address and custom title', async version => {
    installStarters(500);
    const entries = readShelf()!, basics = entries[1], panels = entries[3];
    const welcome = storage.get(key(entries[0]));
    basics.title = 'Мой пример';
    const old = copy(basics);
    const backdrop = old.items.find(i => i.id === 'basics0-background')!;
    const frame = old.items.find(i => i.id === 'basics3')!;
    frame.type = 'rect';
    delete frame.members;
    backdrop.color = '#ffffff';
    if (version === '4-ru') {
      old.items = [{ ...backdrop, id: 'basics0', type: 'image', src: 'old' }, ...old.items.filter(i => !i.id.startsWith('basics0'))];
    } else if (version === '5-ru') old.items = old.items.filter(i => i !== backdrop);
    basics.items = old.items.length;
    storage.set(key(basics), JSON.stringify(old));
    storage.delete(key(panels));
    panels.items = 61;
    writeShelf(entries);
    storage.set('planx-templates', version);
    await addTemplates();
    expect(readShelf()).toEqual(entries.map(b => b === basics ? { ...b, items: 36 } : b));
    expect(copy(basics).items.find(i => i.id === 'basics3')?.type).toBe('frame');
    expect(copy(basics).items.find(i => i.id === 'basics0-background')?.color).toBe('#55ACFB');
    expect(copy(basics).title).toBe(basics.title);
    expect(copy(basics).items.some(i => i.type === 'image')).toBe(false);
    expect(storage.has(key(panels))).toBe(false);
    expect(storage.get(key(entries[0]))).toBe(welcome);
  });

  it.each(['ru', 'en'] as const)('centers pending %s notes on upgrade without resetting opened boards or their titles', async language => {
    lang = language;
    installStarters(500);
    const entries = readShelf()!;
    const opened = entries[1];
    const pending = [entries[2], entries[3], entries[4], entries[6]];
    const originals = pending.map(copy);
    for (const entry of pending) {
      const old = copy(entry);
      for (const it of old.items) if (it.type === 'sticky') it.va = 'top';
      storage.set(key(entry), JSON.stringify(old));
    }
    storage.delete(key(opened));
    storage.set('planx-templates', '7-' + language);
    await addTemplates();
    expect(pending.map(copy)).toEqual(originals);
    expect(storage.has(key(opened))).toBe(false);
    expect(readShelf()).toEqual(entries);
  });

  it.each(['ru', 'en'] as const)('moves only the existing %s welcome from the root into Temporary once', async language => {
    lang = language;
    installStarters(500);
    const boards = readShelf()!, welcome = boards[0], temporary = readFolders()[3];
    const own = newEntry('personal', { title: welcome.title, folder: null, color: welcome.color });
    welcome.folder = null;
    storage.delete(key(welcome)); // Already opened, no pending demo copy.
    writeShelf([...boards, own]);
    storage.set('planx-templates', '11-' + language);
    await addTemplates();
    expect(readShelf()).toEqual([{ ...welcome, folder: temporary.id }, ...boards.slice(1), own]);
    writeShelf([...boards, own]);
    await addTemplates();
    expect(readShelf()).toEqual([...boards, own]);
    welcome.folder = readFolders()[2].id;
    writeShelf(boards);
    storage.set('planx-templates', '11-' + language);
    await addTemplates();
    expect(readShelf()).toEqual(boards);
  });

  it.each(['ru','en'] as const)('moves only the built-in %s Objects from the root once', async language => {
    lang = language;
    installStarters(500);
    const boards = readShelf()!, sample = boards[2], about = readFolders()[0];
    const own = newEntry('mine',{title:sample.title,folder:null,color:sample.color});
    sample.folder = null;
    storage.delete(key(sample));
    storage.delete('planx-objects-in-about-v1');
    writeShelf([...boards, own]);
    await addTemplates();
    expect(readShelf()![2]).toEqual({...sample,folder:about.id});
    expect(readShelf()!.at(-1)).toEqual(own);
    writeShelf(boards);
    await addTemplates();
    expect(readShelf()).toEqual(boards);
  });

  it('moves the existing SWOT demo into Templates once and leaves namesakes and later moves alone', async () => {
    installStarters(500);
    const boards = readShelf()!, templates = readFolders()[1];
    const sample = boards[4], own = newEntry('personal', { title: sample.title, folder: null, color: sample.color });
    sample.folder = null;
    writeShelf([...boards, own]);
    storage.set('planx-templates', '3-ru');
    await addTemplates();
    const updated = readShelf()!;
    expect(updated[4]).toEqual({ ...sample, folder: templates.id });
    expect(updated.at(-1)).toEqual(own);
    updated[4].folder = null;
    writeShelf(updated);
    await addTemplates();
    expect(readShelf()).toEqual(updated);
  });

  it('translates opened examples without restoring deleted ones or changing user titles', () => {
    installStarters(500);
    const entries = readShelf()!;
    storage.delete(key(entries[1]));
    entries[2].title = 'My example';
    entries.pop();
    writeShelf(entries);
    lang = 'en';
    localizeStarters();
    const result = readShelf()!;
    expect(result.map(b => b.id)).toEqual(entries.map(b => b.id));
    expect(result.slice(0, 4).map(b => b.title)).toEqual(['Hello!', 'The basics', 'My example', 'Toolbars']);
    expect(storage.has(key(entries[1]))).toBe(false);
    expect(copy(result[2]).title).toBe('My example');
    expect(copy(result[0]).items.some(i => i.url === '?board=' + entries[1].id)).toBe(true);
  });

  it.each(['ru', 'en'] as const)('switches every field of live %s examples without writing to shared data', language => {
    lang = language;
    installStarters(500);
    const entries = readShelf()!;
    const templates = entries.map(copy);
    lang = language === 'ru' ? 'en' : 'ru';
    localizeStarters();
    for (const [index, t] of templates.entries()) {
      const board = new Board(), expected = new Board();
      try {
        board.replaceAll(t.items, t.links, t.title);
        const saved = JSON.stringify(board.items.toJSON());
        const original = board.list();
        const revision = board.getDataVersion();
        const target = copy(entries[index]);
        expected.replaceAll(target.items, target.links, target.title);
        const ids = new Set(board.items.keys());
        board.setPresentation(starterView(ids, lang));
        expect(board.title).toBe(names[lang][index]);
        expect(board.list(), t.title).toEqual(expected.list());
        expect(board.itemsForSync(), t.title).toEqual(original);
        if (entries[index].starter?.key === 'components') {
          const stickers = board.list().filter(i => i.doodle?.startsWith('capybara-'));
          expect(stickers).toHaveLength(8);
          for (const sticker of stickers) expect(doodlePicture(sticker)).toBe(doodle(sticker.doodle, lang)?.outlined);
        }
        board.setPresentation(starterView(ids, language));
        expect(board.title).toBe(t.title);
        expect(board.list()).toEqual(original);
        expect(board.getDataVersion()).toBe(revision);
        expect(JSON.stringify(board.items.toJSON())).toBe(saved);
      } finally { board.doc.destroy(); expected.doc.destroy(); }
    }
  });

  it('translates the independent vector copy and its editable toolbar title', () => {
    const view = starterView(new Set(['panels2', 'panels3']), 'en')!;
    const item = { id: 'panels-bar-title', type: 'text' as const, text: 'Панели', x: 0, y: 0, z: 0, w: 60, h: 13 };
    view.item(item);
    expect(item.text).toBe('Toolbars');
    expect(view.title('Панели — вектор')).toBe('Toolbars — vector');
    expect(view.title('Панели')).toBe('Toolbars');
    item.text = 'Своё название';
    view.item(item);
    expect(item.text).toBe('Своё название');
  });

  it('translates earlier samples in place without taking over edited captions', () => {
    installStarters(500);
    const [welcome, , , panels] = readShelf()!.map(copy);
    welcome.items.push({ id: 'welcome8', type: 'text', text: 'Нажмите на ссылку для знакомства с приложением',
      x: 690, y: 190, z: 16, w: 313, h: 16 });
    for (const [original, variants] of Object.entries(previousEn)) {
      const { items } = panels.items.some(i => i.text === original) ? panels : welcome;
      const ids = new Set(items.map(i => i.id));
      const en = starterView(ids, 'en')!, ru = starterView(ids, 'ru')!;
      const matches = items.filter(it => it.text === original);
      expect(matches.length).toBeGreaterThan(0);
      for (const item of matches) for (const old of variants) {
        const current = { ...item }, legacy = { ...item, text: old };
        en.item(current);
        en.item(legacy);
        expect(legacy.text).not.toBe(old);
        expect(legacy.text).toBe(current.text);
        ru.item(legacy);
        expect(legacy.text).toBe(original);
        const edited = { ...item, text: old + ' (edited)' };
        ru.item(edited);
        en.item(edited);
        expect(edited.text).toBe(old + ' (edited)');
      }
    }
  });

  it('recognizes old Welcome punctuation in both languages without editing custom captions', () => {
    installStarters(500);
    const welcome = copy(readShelf()![0]);
    const ids = new Set(welcome.items.map(i => i.id));
    const en = starterView(ids, 'en')!, ru = starterView(ids, 'ru')!;
    const card = welcome.items.find(i => i.id === 'welcome11~welcome9')!;
    const basics = welcome.items.find(i => i.id === 'welcome1~welcome4')!;
    const panels = welcome.items.find(i => i.id === 'welcome11~welcome4')!;
    expect(basics.text).toContain('Основные действия с объектами');
    expect(panels.text).toContain('Интерфейс, базовая информация');
    basics.text = panels.text;
    panels.text = 'Основные действия с объектами, чтобы сразу стало понятно как работать в приложении';
    ru.item(basics);
    ru.item(panels);
    expect(basics.text).toContain('стало понятно, как работать');
    expect(panels.text).toContain('Интерфейс, базовая информация');
    en.item(basics);
    en.item(panels);
    expect(basics.text).toContain('tools and shortcuts');
    expect(panels.text).toContain('what each toolbar does');
    const original = card.text;
    expect(original).toBe('рассмотрены основные панели, которые находятся в каждом файле');
    for (const old of ['Возможно, вы найдёте что-то новое.', 'Возможно, вы найдёте что-то новое', 'в целом там все очевидно, но не помешает посмотреть']) {
      card.text = old;
      ru.item(card);
      expect(card.text).toBe(original);
    }
    en.item(card);
    expect(card.text).toBe('Get to know the main toolbars\nand where to find them on any board');
    card.text = 'A few tips you might have missed.';
    en.item(card);
    expect(card.text).toBe('Get to know the main toolbars\nand where to find them on any board');
    card.text += '.';
    ru.item(card);
    expect(card.text).toBe(original);
    const slogan = welcome.items.find(i => i.id === 'welcome2')!;
    const russian = slogan.text;
    slogan.text = 'A shared space to explore ideas and plan together.\nUse the tools here to bring your ideas to life.';
    en.item(slogan);
    expect(slogan.text).toMatch(/parts of your plan fit together$/);
    ru.item(slogan);
    expect(slogan.text).toBe(russian);
    for (const item of [slogan, card]) {
      item.text = 'Мой текст.';
      en.item(item);
      expect(item.text).toBe('Мой текст.');
    }
  });

  it('upgrades earlier Russian copies once, preserving edits and open documents', async () => {
    installStarters(500);
    const entries = readShelf()!;
    const objects = copy(entries[2]);
    const task = objects.items.find(i => i.id === 'objects7')!;
    const original = structuredClone(task);
    task.desc = previousRu[task.desc as keyof typeof previousRu][0];
    task.subs![0].t = 'Отметить первую подзадачу';
    task.subs![1].t = 'Свой подпункт';
    objects.items.find(i => i.id === 'objects34')!.pq = 'Новы опрос';
    objects.items.find(i => i.id === 'objects13')!.text = 'Моя задача';
    storage.set(key(entries[2]), JSON.stringify(objects));
    storage.delete(key(entries[0]));
    storage.set('planx-templates', '8-ru');
    await addTemplates();
    expect(storage.get('planx-templates')).toBe('13-ru');
    expect(storage.has(key(entries[0]))).toBe(false);
    expect(readShelf()).toEqual(entries);
    const updated = copy(entries[2]).items;
    expect(updated.find(i => i.id === 'objects7')!.desc).toBe(original.desc);
    expect(updated.find(i => i.id === 'objects7')!.subs!.map(s => s.t)).toEqual(['Эта подзадача уже выполнена', 'Свой подпункт', 'Сколько угодно']);
    expect(updated.find(i => i.id === 'objects34')!.pq).toBe('Новый опрос');
    expect(updated.find(i => i.id === 'objects13')!.text).toBe('Моя задача');
    const oldNote = { ...copy(entries[3]).items.find(i => i.id === 'panels13')!, text: 'Вставляйте картинки и меняте их размеры' };
    const ids = new Set(['panels13', 'panels14']);
    const ru = starterView(ids, 'ru')!, en = starterView(ids, 'en')!;
    const fromEnglish = { ...oldNote };
    en.item(fromEnglish);
    expect(fromEnglish.text).toBe('Add images and resize them');
    ru.item(fromEnglish);
    ru.item(oldNote);
    expect(oldNote.text).toBe('Вставляйте картинки и меняйте их размеры');
    expect(fromEnglish.text).toBe(oldNote.text);
  });

  it('preserves English final periods on the other seven boards, including legacy task descriptions and nested to-dos', () => {
    installStarters(500);
    const entries = readShelf()!.slice(1);
    const ru = entries.map(copy);
    lang = 'en';
    localizeStarters();
    const en = entries.map(copy);
    const corrected = new Set(['objects5', 'objects10', 'objects39', 'objects45', 'components11', 'mindmap38']);
    for (const [index, template] of en.entries()) {
      const ids = new Set(template.items.map(i => i.id));
      const english = starterView(ids, 'en')!, russian = starterView(ids, 'ru')!;
      for (const [n, item] of template.items.entries()) {
        const source = ru[index].items[n];
        const endings = (it: typeof item) => [it.text, it.desc, ...it.todo?.map(row => row.text) ?? []]
          .map(s => s?.trimEnd().endsWith('.'));
        // English copy stays as published when the Russian wording changes.
        const previous = (s?: string) => s && (previousRu[s as keyof typeof previousRu]?.[0] ?? s);
        expect(endings(item), item.id).toEqual(endings({ ...source, text: previous(source.text), desc: previous(source.desc) }));
        const old = structuredClone(item);
        if (corrected.has(old.id)) old.text += '.';
        else if (old.id === 'objects0') old.desc += '.';
        else if (old.id === 'objects38') old.todo!.find(row => row.id === 'objects-task47')!.text += '.';
        else continue;
        const original = structuredClone(old);
        english.item(old);
        expect(old).toEqual(item);
        russian.item(original);
        expect(original).toEqual(source);
      }
    }
  });

  it('keeps edited text, new notes and user subtasks intact', () => {
    installStarters(500);
    const [, basics, objects] = readShelf()!.map(copy);
    const note = basics.items.find(i => i.type === 'sticky')!;
    const view = starterView(new Set(basics.items.map(i => i.id)), 'en')!;
    const own = { ...note, id: 'usernote' };
    view.item(own);
    expect(own.text).toBe(note.text);
    note.text = 'Моя правка.';
    view.item(note);
    expect(note.text).toBe('Моя правка.');
    const task = objects.items.find(i => i.subs?.length)!;
    task.subs![0].t = 'Своё дело';
    starterView(new Set(objects.items.map(i => i.id)), 'en')!.item(task);
    expect(task.subs![0].t).toBe('Своё дело');
    expect(task.text).not.toMatch(/[а-яё]/i);
  });

  it('reuses only untouched old folders and keeps the previous examples recoverable', async () => {
    storage.set('planx-templates', '2');
    storage.set('planx-default-folders-v1', '1');
    const colors = ['blue', 'yellow', 'pink', 'green'] as const;
    writeFolders(['Проекты', 'Шаблоны', 'Новое', 'Временное'].map((title, i) => ({
      id: colors[i], title, defaultTitle: title, color: FOLDER_PALETTE[colors[i]].color, created: 15, opened: 15,
    })));
    const old = ['Канбан-доска', 'Ретроспектива', 'План проекта'].map((title, i) => {
      const entry = newEntry('old' + i, { title, defaultTitle: title, folder: 'yellow' }, 20 + i);
      storage.set(key(entry), JSON.stringify({ title, items: [], links: [] }));
      return entry;
    });
    writeShelf([...old, newEntry('own', { title: 'План проекта' })]);
    await addTemplates(90);
    expect(readShelf()).toHaveLength(4);
    writeShelf([...old, newEntry('archived', { title: 'User Flow Diagram', trashedAt: 60 })]);
    await addTemplates(100);
    const entries = readShelf()!;
    expect(entries.filter(b => !b.trashedAt).map(b => b.title)).toEqual(names.ru);
    expect(entries.filter(b => b.trashedAt).map(b => b.trashedAt)).toEqual([100, 100, 100, 60]);
    expect(readFolders().map(f => f.id)).toEqual(['pink', 'yellow', 'blue', 'green']);
    expect(readFolders().map(f => f.color)).toEqual(['#3985E4', '#6E788E', '#EEAD30', '#E95581']);
  });

  it('does not reinstall on existing shelves and restores an independent set only on request', async () => {
    storage.set('planx-templates', '2');
    storage.set('planx-default-folders-v1', '1');
    const saved = newEntry('saved', { title: 'Привет!', color: '#AAEEFF', items: 82 });
    writeShelf([saved]);
    writeFolders([]);
    await addTemplates(500);
    expect(readShelf()).toEqual([saved]);
    expect(readFolders()).toEqual([]);
    expect(installStarters(600, 'add')).toBe(true);
    checkWelcome(readShelf()!.slice(1));
    lang = 'en';
    expect(installStarters(700, 'add')).toBe(true);
    const entries = readShelf()!;
    expect(entries[0]).toEqual(saved);
    expect(copy(entries[1]).title).toBe('Привет!');
    expect(new Set(entries.map(b => b.id)).size).toBe(1 + names.ru.length + names.en.length);
    expect(readFolders()).toHaveLength(4);
    checkWelcome(entries.slice(1 + names.ru.length));
  });

  it.each(['copy', 'version'])('rolls back when storage runs out writing the %s', failure => {
    const saved = newEntry('existing');
    writeShelf([saved]);
    let count = 0;
    const set = localStorage.setItem;
    localStorage.setItem = (k, v) => {
      if (failure === 'copy' ? k.startsWith('planx-copy:') && ++count === 4 : k === 'planx-templates') throw Error('Quota');
      set(k, v);
    };
    expect(installStarters(500)).toBe(false);
    expect(readShelf()).toEqual([saved]);
    expect(readFolders()).toEqual([]);
    expect([...storage.keys()].filter(k => k.startsWith('planx-copy:'))).toEqual([]);
    expect(storage.has('planx-templates')).toBe(false);
  });
});
