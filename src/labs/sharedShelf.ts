import { currentLocale, setLocale, subscribeLocale } from '../i18n/english';
import { setShelfBackground, shelfBackground } from '../shelf/background';
import { readFolders, readShelf, SORTS, writeThumb } from '../shelf/boards';
import { loadShelf, publishPendingBoard } from '../shelf/docs';
import { readJSON, readText, writeJSON, writeText } from '../storage';
import { panelRuntime } from '../ui/panels/panelState';
import { normalizePanelSnapshot } from '../ui/panels/presetModel';
import { panelPresets } from '../ui/panels/presets';
import { setLab, sharedShelfOn, subscribeLabs } from './labs';
import { mergeShelf, same, type SharedShelf, type ShelfData } from './shelfMerge';

const MIRROR = 'planx-shared-home-v1';
const BACKUP = 'planx-home-before-sharing-v1';
const SORT = 'planx-shelf-sort', FAVORITES = 'planx-shelf-favorites';
type Revision = { version: string; shelf: SharedShelf | null };

function capture(): ShelfData {
  return {
    boards: readShelf() ?? [],
    folders: readFolders(),
    view: {
      panels: normalizePanelSnapshot(panelRuntime.capture()),
      locale: currentLocale(),
      background: shelfBackground(),
      favorites: readText(FAVORITES) === '1',
      sort: SORTS.find(s => s.id === readText(SORT))?.id ?? 'opened',
    },
  };
}

async function exchange(version?: string, shelf?: SharedShelf): Promise<Revision | null> {
  const response = await fetch('/__plan_shelf', {
    method: 'POST', mode: 'same-origin', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', 'X-Plan-Shelf': '1' },
    body: JSON.stringify({ version, shelf }), signal: AbortSignal.timeout(4000),
  });
  if (response.status === 204) return null;
  if (!response.ok && response.status !== 409) throw new Error('Shared home unavailable');
  return response.json();
}

function receive(local: ShelfData, next: SharedShelf) {
  const { boards, folders, view } = next;
  const changed = !same(local.boards, boards) || !same(local.folders, folders);
  if (changed) {
    const previous = new Map(local.boards.map(b => [b.id, b]));
    for (const b of boards) {
      const old = previous.get(b.id);
      if (old && (old.edited !== b.edited || old.items !== b.items)) writeThumb(b.id, null);
    }
    writeJSON('planx-boards', boards);
    writeJSON('planx-folders', folders);
    if (!same(readShelf(), boards) || !same(readFolders(), folders)) throw new Error('Local storage full');
    const known = new Set(boards.map(b => b.id));
    const deleted = new Set(readJSON<string[]>('planx-deleted-boards') ?? []);
    for (const id of known) deleted.delete(id);
    for (const id of previous.keys()) if (!known.has(id) && next.removed.includes(id)) deleted.add(id);
    writeJSON('planx-deleted-boards', [...deleted]);
  }
  if (!same(local.view.panels, view.panels)) {
    panelRuntime.apply(normalizePanelSnapshot(view.panels));
    panelPresets.markDirty();
  }
  if (view.locale !== local.view.locale) setLocale(view.locale);
  if (view.background !== local.view.background) setShelfBackground(view.background);
  if (view.sort !== local.view.sort || view.favorites !== local.view.favorites) {
    writeText(SORT, view.sort);
    writeText(FAVORITES, view.favorites ? '1' : null);
    window.dispatchEvent(new Event('planx:shelf-view'));
  }
  if (changed) window.dispatchEvent(new Event('planx:shelf'));
}

export async function startSharedShelf(): Promise<void> {
  let cached: Revision | null = null;
  let lastView: ShelfData['view'] | undefined;
  let running = false, again = false, stopped = false;
  let timer = 0;
  const active = () => !stopped && sharedShelfOn();

  async function sync() {
    if (!active()) return;
    cached = await exchange(cached?.version) ?? cached;
    if (!cached || !active()) return;
    if (!readShelf() && cached.shelf) {
      // A fresh browser adopts the existing home, even when all examples were removed.
      writeText('planx-templates', '2');
      writeText('planx-default-folders-v1', '1');
    }
    if (!readShelf() || !readText('planx-templates')) await loadShelf();
    const base = readJSON<ShelfData>(MIRROR);
    // Other tabs share the catalogue in storage but have their own in-memory UI.
    if (base) base.view = lastView ??= base.view;
    const local = capture();
    if (!base && !readText(BACKUP)) {
      writeJSON(BACKUP, local);
      if (!readText(BACKUP)) throw new Error('Cannot back up local home');
    }
    if (base && same(base, local) && cached.shelf && same(cached.shelf.boards, local.boards) &&
        same(cached.shelf.folders, local.folders) && same(cached.shelf.view, local.view)) return;
    const chrome = /Chrome\//.test(navigator.userAgent) && !/Edg\/|OPR\//.test(navigator.userAgent);
    const pending = new Set(local.boards.filter(b => readText('planx-copy:' + b.id)).map(b => b.id));
    const next = mergeShelf(cached.shelf, local, base, chrome, pending);
    if (!same(next, cached.shelf)) {
      await Promise.all(next.boards.filter(b => pending.has(b.id)).map(b => publishPendingBoard(b.id)));
      if (!active()) return;
      if (!same(local, capture())) { again = true; return; }
      cached = await exchange(cached.version, next);
      // A conflicting write returns the newer snapshot. Rebase without discarding local edits.
      if (!same(cached?.shelf, next) || !same(local, capture())) { again = true; return; }
    }
    if (!active()) return;
    receive(local, next);
    const applied = capture();
    lastView = applied.view;
    if (!same(base, applied)) writeJSON(MIRROR, applied);
  }

  async function run() {
    if (!active()) return;
    if (running) { again = true; return; }
    running = true;
    try {
      if (navigator.locks) await navigator.locks.request(MIRROR, sync);
      else await sync();
    } catch (error) {
      // Keep working from local storage. The next successful poll rebases unsent edits.
      cached = null;
      console.warn('Plan home sync deferred', error);
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (active()) timer = window.setTimeout(run, 100);
  }
  function onStorage(event: StorageEvent) {
    if (event.key !== 'planx-labs') return;
    const enabled = !readJSON<string[]>('planx-labs')?.includes('sharedShelf');
    if (enabled !== sharedShelfOn()) setLab('sharedShelf', enabled);
  }
  window.addEventListener('storage', onStorage);
  const interval = window.setInterval(() => { if (!document.hidden) void run(); }, 2000);
  const off = [subscribeLabs(schedule), subscribeLocale(schedule), panelRuntime.subscribeManualChange(schedule), panelPresets.subscribe(schedule)];
  for (const event of ['planx:shelf', 'focus', 'online']) window.addEventListener(event, schedule);
  if (import.meta.hot) import.meta.hot.dispose(() => {
    stopped = true;
    clearTimeout(timer);
    clearInterval(interval);
    window.removeEventListener('storage', onStorage);
    off.forEach(fn => fn());
    for (const event of ['planx:shelf', 'focus', 'online']) window.removeEventListener(event, schedule);
  });
  await Promise.race([run(), new Promise(resolve => setTimeout(resolve, 850))]);
}
