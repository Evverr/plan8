import { newBoardId } from '../collab/connection';
import { rememberStarterSet } from './welcomeRoute';
import { setDoodleLanguage } from '../canvas/doodles';
import { naturalTextSize } from '../canvas/text';
import { currentLocale } from '../i18n/english';
import { freeInstanceText } from '../model/components';
import type { Item } from '../model/types';
import { readJSON, readText, writeText } from '../storage';
import { FOLDER_PALETTE, MAX_ROOT_FOLDERS, newEntry, readFolders, readShelf, rootFolderCount,
  writeFolders, writeShelf, writeThumb, type FolderEntry } from '../shelf/boards';
import { legacyExamples, OBJECTS_FOLDER_KEY, STARTER_VERSION, type Template } from '../shelf/templates';
import originals from '../shelf/starter/boards.json';
import translations from '../shelf/starter/en.json';
import previousEnglish from '../shelf/starter/previous-en.json';
import previousRussian from '../shelf/starter/previous-ru.json';
import previousWelcomeLogo from '../shelf/starter/previous-welcome-logo.json';

type Language = ReturnType<typeof currentLocale>;
type Source = Template & { key: string; folder: string | null; color: string };
type Targets = Record<string, string>;
type Ready = Template & { starter?: { key: string; ids: Targets; language: Language } };

const sources = originals as unknown as Source[];
const english: Record<string, string> = translations;
const previousEn: Record<string, string[]> = previousEnglish;
const previousRu: Record<string, string[]> = previousRussian;
const translate = (s: string) => english[s] ?? s;
const folders = [
  { title: 'О приложении', color: FOLDER_PALETTE.blue.color },
  { title: 'Шаблоны', color: FOLDER_PALETTE.gray.color },
  { title: 'Проекты', color: FOLDER_PALETTE.yellow.color },
  { title: 'Временное', color: FOLDER_PALETTE.pink.color },
];
const copyKey = (id: string) => 'planx-copy:' + id;

// Measured at the board's original font sizes. Include the component master
// so its copies keep the same dimensions when the editor synchronizes them.
const englishLayout: Record<string, Partial<Item>> = {
  welcome8: { ta: 'center' },
  welcome16: { x: 745.5, w: 160 },
  welcome15: { w: 72 },
  'welcome1~welcome15': { w: 84 },
  'welcome11~welcome15': { w: 72 },
  'welcome19~welcome15': { w: 59 },
  'welcome23~welcome15': { w: 75 },
  welcome34: { ta: 'center', x: 607, w: 120 },
  'swot8~swot15': { w: 150 },
  swot35: { x: 955, w: 145 },
  ticket87: { w: 127 },
};

// Only content is translated. Object references, emoji keys and component overrides
// stay intact. All rich headings in this set occupy the first line.
function localize(it: Item) {
  Object.assign(it, englishLayout[it.id]);
  if (it.text) {
    it.text = translate(it.text);
    for (const run of it.rs ?? []) run.e = it.text.split('\n')[0].length;
    for (const link of it.links ?? []) link.e = it.text.length;
  }
  if (it.desc) it.desc = translate(it.desc);
  if (it.pq) it.pq = translate(it.pq);
  if (it.po) it.po = it.po.map(translate);
  if (it.cells) it.cells = it.cells.map(translate);
  for (const sub of it.subs ?? []) sub.t = translate(sub.t);
  for (const column of it.kb ?? []) column.n = translate(column.n);
  for (const entry of it.todo ?? []) {
    entry.text = translate(entry.text);
    if (entry.heading) entry.heading = translate(entry.heading);
  }
  if (it.objectLayout) {
    localize(it.objectLayout.frame);
    it.objectLayout.parts.forEach(localize);
  }
}

// Translate only fields that still contain the sample text. Nested arrays may
// refer directly to values from Yjs, so project them without mutating them.
function present(it: Item, from: Item, to: Item) {
  if (it.type !== from.type) return;
  if (it.text && it.text === from.text && to.text) {
    if (from.text !== to.text) {
      const length = it.text.length;
      it.text = to.text;
      if (it.links) it.links = it.links.map(l => l.s === 0 && l.e === length ? { ...l, e: it.text!.length } : l);
      if (it.rs) it.rs = it.rs.map(r => {
        const index = from.rs?.findIndex(span => span.s === r.s && span.e === r.e) ?? -1;
        const span = to.rs?.[index];
        return span ? { ...r, s: span.s, e: span.e } : r;
      });
    }
    if (englishLayout[it.id]) {
      if (from.w !== to.w && it.w === from.w && (to.from !== 'welcome15' || freeInstanceText(it))) {
        // The board already centred the caption on its connector before this language switch.
        if (it.joint) it.x += (from.w - to.w) / 2;
        it.w = to.w;
      }
      if (from.x !== to.x && it.x === from.x) it.x = to.x;
      if (from.ta !== to.ta && it.ta === from.ta) it.ta = to.ta;
    }
  }
  // Welcome card instances can be measured in a different language or fallback font.
  // Fit the displayed heading locally, including copies whose text is already translated.
  if (to.from === 'welcome15' && it.text === to.text && freeInstanceText(it)) {
    it.w = Math.max(it.w, to.w, naturalTextSize(it).w);
  }
  if (it.desc && it.desc === from.desc) it.desc = to.desc;
  if (it.pq && it.pq === from.pq) it.pq = to.pq;
  const label = (text: string, before?: string[], after?: string[]) => {
    const index = before?.indexOf(text) ?? -1;
    return after?.[index] ?? text;
  };
  if (it.po && from.po) it.po = it.po.map(s => label(s, from.po, to.po));
  if (it.cells && from.cells) it.cells = it.cells.map(s => label(s, from.cells, to.cells));
  if (it.kb && from.kb) it.kb = it.kb.map(col => ({
    ...col, n: label(col.n, from.kb?.map(c => c.n), to.kb?.map(c => c.n)),
  }));
  if (it.subs && from.subs) it.subs = it.subs.map(sub => ({
    ...sub, t: label(sub.t, from.subs?.map(s => s.t), to.subs?.map(s => s.t)),
  }));
  if (it.todo && from.todo) it.todo = it.todo.map(row => {
    const index = from.todo!.findIndex(r => r.id === row.id);
    const before = from.todo![index], after = to.todo?.[index];
    if (!before || !after) return row;
    return { ...row, text: row.text === before.text ? after.text : row.text,
      ...(row.heading && row.heading === before.heading ? { heading: after.heading } : {}) };
  });
  if (it.objectLayout && from.objectLayout && to.objectLayout) {
    it.objectLayout = structuredClone(it.objectLayout);
    present(it.objectLayout.frame, from.objectLayout.frame, to.objectLayout.frame);
    for (const part of it.objectLayout.parts) {
      const index = from.objectLayout.parts.findIndex(p => p.id === part.id);
      if (index >= 0) present(part, from.objectLayout.parts[index], to.objectLayout.parts[index]);
    }
  }
}

const englishItems = new Map<string, Item>();
function translatedItem(original: Item) {
  let result = englishItems.get(original.id);
  if (!result) {
    result = structuredClone(original);
    localize(result);
    englishItems.set(original.id, result);
  }
  return result;
}

function starterTitle(source: Source, text: string, language: Language) {
  const titles = source.key === 'panels' ? [source.title, 'Панели — вектор'] : [source.title];
  const original = titles.find(t => t === text || translate(t) === text);
  return original ? language === 'en' ? translate(original) : original : text;
}

// Only recognize a previous caption in its own sample field. Open documents
// use this on the local view, so edited text and the shared document survive.
function restoreAuthorText(it: Item, original: Item) {
  if (it.type !== original.type) return;
  if (it.text && original.text) {
    const old = previousRu[original.text];
    const base = original.from ?? original.id;
    const caption = base === 'welcome4' || base === 'welcome9';
    if (old?.some(text => it.text === text || (caption && it.text + '.' === text) ||
        (it.type === 'sticky' && it.text === text + '.'))) it.text = original.text;
  }
  if (it.desc && original.desc && previousRu[original.desc]?.includes(it.desc)) it.desc = original.desc;
  if (it.pq && original.pq && previousRu[original.pq]?.includes(it.pq)) it.pq = original.pq;
  if (it.subs && original.subs) it.subs = it.subs.map(sub => {
    const sample = original.subs!.find(s => previousRu[s.t]?.includes(sub.t));
    return sample ? { ...sub, t: sample.t } : sub;
  });
}

// Match old English captions only in their original fields, including old punctuation.
const oldEnglishText = new Set(['objects5', 'objects10', 'objects39', 'objects45', 'components11', 'mindmap38']);
function samplePunctuation(it: Item, original: Item, translated: Item) {
  const base = original.from ?? original.id;
  const caption = base === 'welcome4' || base === 'welcome9';
  const previous = original.text ? previousEn[original.text] : undefined;
  if (it.text?.endsWith('.')) {
    const plain = it.text.slice(0, -1);
    if (it.type === 'sticky' && (plain === original.text || plain === translated.text)) it.text = plain;
    else if ((caption || oldEnglishText.has(it.id)) && (plain === translated.text || previous?.includes(plain))) it.text = plain;
    else if (it.id === 'welcome2' && previous?.includes(plain + '!')) it.text = translated.text;
  }
  if (it.text && previous?.includes(it.text)) it.text = translated.text;
  if (it.id === 'objects0' && translated.desc && it.desc === translated.desc + '.') it.desc = translated.desc;
  if (it.id === 'objects38' && it.todo) {
    const sample = translated.todo?.find(row => row.id === 'objects-task47');
    if (sample) it.todo = it.todo.map(row => row.id === sample.id && row.text === sample.text + '.'
      ? { ...row, text: sample.text } : row);
  }
}

// Previously opened boards retain their own layout. Recognize only stock coordinates.
function oldWelcomeFooter(it: Item) {
  if (it.id === 'welcome34') return (it.y === 661 && (it.x === 800.5 || it.x === 786.5)) ||
    (it.y === 630 && [582, 568, 576, 562].includes(it.x));
  return it.id === 'welcome35' && ((it.y === 694 && it.x === 728) || (it.y === 660 && it.x === 495));
}

// Old shared copies retain their data. Omit only the original artwork and caption.
function retiredWelcomeItem(it: Item) {
  if (it.id === 'p1lyc088677l') return it.type === 'image' && it.doodle === 'p-03-red-hair' &&
    it.x === 848 && it.y === 614 && it.w === 108 && it.h === 108;
  return it.id === 'quovw8v99n0g' && it.type === 'text' && it.x === 871 && it.y === 725 &&
    (it.text === 'Поехали!' || it.text === 'Let’s go!');
}

/** IDs in samples are stable across installations. Ordinary boards, even
 * namesakes, have random item IDs and never get a presentation. */
export function starterView(ids: Set<string>, language: Language) {
  const source = sources.find(s => s.items.filter(it => ids.has(it.id)).length >= 2);
  if (!source) return;
  const index = new Map(source.items.map(it => [it.id, it]));
  // The hint was removed from the new artwork, but still exists in older documents.
  if (source.key === 'welcome' && ids.has('welcome8')) {
    index.set('welcome8', { id: 'welcome8', type: 'text', text: 'Нажмите на ссылку для знакомства с приложением',
      x: 690, y: 190, z: 16, w: 313, h: 16 });
  }
  const en = language === 'en';
  return {
    key: source.key,
    language,
    omit: source.key === 'welcome' ? retiredWelcomeItem : undefined,
    title: (text: string) => starterTitle(source, text, language),
    item(it: Item) {
      const original = index.get(it.id);
      if (!original || original.type !== it.type) return;
      // Match the original bitmap exactly. Keep any replacements and the user's layout.
      if (it.id === 'welcome3' && it.src === previousWelcomeLogo.src) it.src = original.src;
      const translated = translatedItem(original);
      restoreAuthorText(it, original);
      samplePunctuation(it, original, translated);
      if (it.text && (it.text === original.text || it.text === translated.text)) {
        if (it.id === 'objects47' && it.to === 0.77) it.to = original.to;
        if (oldWelcomeFooter(it)) {
          const link = it.id === 'welcome34';
          it.x = link ? (en ? 562 : 576) : 503.5;
          it.y = link ? 630 : 660;
          it.ta ??= 'center';
        }
        if (it.id === 'welcome16' && it.fs === 48) {
          if (it.x === 642.5 || it.x === 662) it.x = en ? 662 : 642.5;
          if (it.w === 232 || it.w === 213) it.w = en ? 213 : 232;
        }
      }
      present(it, en ? original : translated, en ? translated : original);
      if (it.doodle !== original.doodle || !it.doodle?.startsWith('capybara-')) return;
      setDoodleLanguage(it, language);
      // Older English copies cropped the caption off the bitmap.
      if (it.imageCrop?.h === 0.79 && it.imageCrop.w === 1 && it.h === original.h * 0.79) {
        it.h /= it.imageCrop.h;
        delete it.imageCrop;
      }
    },
  };
}

function prepare(source: Source, language: Language, ids: Targets): Ready {
  const { key, title, items, links } = structuredClone(source);
  // Query-only URLs resolve against the current deployment, including a nested app path.
  const resolve = (url: string) => url.replace(/^\?board=(\w+)$/, (_, target: string) => {
    if (!Object.hasOwn(ids, target)) throw Error('Missing starter board: ' + target);
    return '?board=' + ids[target];
  });
  for (const item of items) {
    if (language === 'en') localize(item);
    if (item.url) item.url = resolve(item.url);
    for (const link of item.links ?? []) link.url = resolve(link.url);
  }
  return { title: language === 'en' ? translate(title) : title, items, links, starter: { key, ids, language } };
}

/** Keep the shelf free of broken cards if storage is unavailable or full. */
function storeCopy(id: string, copy: Ready) {
  const raw = JSON.stringify(copy);
  writeText(copyKey(id), raw);
  return readText(copyKey(id)) === raw;
}

/** Allocate all destinations before creating Hello. Each installation and each
 * explicit restore gets its own editable boards and links, never a shared room. */
export function installStarters(now: number, mode: 'initial' | 'upgrade' | 'add' = 'initial'): boolean {
  if (mode === 'initial' && readText('planx-templates')) return true;
  if (mode === 'upgrade' && !legacyExamples()) return false;
  const language = currentLocale();
  const previous = readShelf() ?? [], before = readFolders(), next = before.slice();
  if (mode === 'upgrade') {
    // Preserve folder IDs and everything already in the trash. Reuse the empty
    // default New folder for the guide, and keep the old demos recoverable.
    next.length = 0;
    for (const folder of folders) {
      const title = folder.title === 'О приложении' ? 'Новое' : folder.title;
      const old = before.find(f => !f.trashedAt && f.title === title)!;
      next.push({ ...old, ...folder, defaultTitle: folder.title });
    }
    next.push(...before.filter(f => f.trashedAt));
  }
  const roots = new Map<string, string>();
  for (const [index, folder] of folders.entries()) {
    const found = next.find(f => !f.parent && !f.trashedAt && f.title === folder.title);
    if (found) { roots.set(folder.title, found.id); continue; }
    if (rootFolderCount(next) >= MAX_ROOT_FOLDERS) continue;
    const entry: FolderEntry = { ...folder, defaultTitle: folder.title, id: newBoardId(), parent: null, created: now, opened: now };
    // A direct Hello link can create Projects before the first visit home.
    // Insert missing defaults around it once, never reorder existing folders.
    const later = folders.slice(index + 1);
    const at = mode === 'initial' ? next.findIndex(f => !f.parent && !f.trashedAt &&
      f.defaultTitle === f.title && later.some(d => d.title === f.title)) : -1;
    if (at < 0) next.push(entry);
    else next.splice(at, 0, entry);
    roots.set(folder.title, entry.id);
  }
  const ids = Object.fromEntries(sources.map(s => [s.key, newBoardId()]));
  const made = sources.map((s, index) => {
    const time = now + sources.length - index;
    const copy = prepare(s, language, ids);
    const board = newEntry(ids[s.key], {
      title: copy.title, color: s.color, items: copy.items.length, starter: { key: s.key, language },
      folder: s.folder ? roots.get(s.folder) ?? null : null,
    }, time);
    return { board, copy };
  });
  const rollback = () => {
    for (const { board } of made) writeText(copyKey(board.id), null);
    writeFolders(before);
    writeShelf(previous);
    return false;
  };
  for (const { board, copy } of made) if (!storeCopy(board.id, copy)) return rollback();
  writeFolders(next);
  if (readFolders().length !== next.length) return rollback();
  const existing = mode === 'upgrade' ? previous.map(b => b.trashedAt ? b : { ...b, trashedAt: now }) : previous;
  writeShelf([...existing, ...made.map(({ board }) => board)]);
  if (readShelf()?.length !== previous.length + made.length) return rollback();
  if (mode !== 'add' || !readText('planx-templates')?.startsWith(STARTER_VERSION)) {
    const version = STARTER_VERSION + language;
    writeText('planx-templates', version);
    if (readText('planx-templates') !== version) return rollback();
  }
  writeText('planx-default-folders-v1', '1');
  rememberStarterSet(ids);
  if (mode !== 'add') writeText(OBJECTS_FOLDER_KEY,'1');
  return true;
}

/** Update unopened templates and the shelf. Opened boards use a local view
 * of the original document, so a language switch never replaces its content. */
export function localizeStarters(language = currentLocale(), refreshRussian = false) {
  const boards = readShelf() ?? [];
  const refreshWelcome = !readText('planx-templates')?.startsWith(STARTER_VERSION);
  let changed = false, complete = true;
  for (const board of boards) {
    const pending = readJSON<Ready>(copyKey(board.id));
    const meta = pending?.starter ?? board.starter;
    if (!meta) continue;
    if (refreshWelcome && meta.key === 'welcome') writeThumb(board.id, null);
    // Only unopened stock copies still have a pending payload. Never rewrite a live board.
    const outdated = pending?.starter && !board.trashedAt && (
      (meta.key === 'welcome' && pending.items.some(it => it.id === 'welcome8' || oldWelcomeFooter(it) || retiredWelcomeItem(it))) ||
      pending.items.some(it => it.type === 'sticky' && it.va === 'top') ||
      (meta.key === 'basics' && !pending.items.some(it => it.id === 'basics3' && it.type === 'frame' && it.h === 1096)) ||
      (meta.key === 'panels' && !pending.items.some(it => it.id === 'panels-menu-ring'))
    );
    if (meta.language === language && !outdated) {
      if (refreshRussian && language === 'ru' && !board.trashedAt) {
        if (pending?.starter) {
          const view = starterView(new Set(pending.items.map(i => i.id)), 'ru');
          if (view) {
            pending.items.forEach(view.item);
            if (!storeCopy(board.id, pending)) { complete = false; continue; }
          }
        }
        writeThumb(board.id, null);
      }
      continue;
    }
    const source = sources.find(s => s.key === meta.key);
    if (!source) continue;
    const title = starterTitle(source, board.title, language);
    if (pending?.starter) {
      const copy = prepare(source, language, pending.starter.ids);
      copy.title = title;
      if (!storeCopy(board.id, copy)) { complete = false; continue; }
      board.items = copy.items.length;
    }
    board.starter = { key: source.key, language };
    board.title = title;
    writeThumb(board.id, null);
    changed = true;
  }
  if (changed) writeShelf(boards);
  if (complete) writeText('planx-templates', STARTER_VERSION + language);
}
