import { offlineApp } from '../offline';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { WebsocketProvider } from 'y-websocket';
import { Board } from '../model/board';
import { defaultServerUrl } from '../collab/connection';
import { currentThumb, newEntry, readShelf, readThumb, syncShelfTitle, writeShelf, writeThumb, type BoardEntry } from './boards';
import { previewOf } from './preview';
import { addTemplates, pendingPreview, type Template } from './templates';
import { sharedShelfOn } from '../labs/labs';
import { viewForStarter } from '../labs/starterContent';
import { preparePictures } from '../canvas/pictures';
import { readJSON, writeJSON, writeText } from '../storage';
import { darkThemeOn } from '../labs/theme';
import { lightTheme } from '../labs/exportPng';
import { readTheme, type Theme } from '../canvas/renderer';

/** Resolves when `ready` does, or after `ms` at the latest (the server may be away). */
const within = (ready: Promise<unknown>, ms: number) => Promise.race([ready, new Promise((r) => setTimeout(r, ms))]);

/**
 * Renames a board from the shelf: the name lives in the board itself, so it's opened for a moment
 * (from this browser's copy and the server), named, and closed. Offline, the browser's copy keeps
 * the new name and hands it on the next time the board is opened.
 */
export async function renameBoard(id: string, title: string): Promise<void> {
  // Before its first opening a template is still a pending copy, not a Yjs document.
  const key = 'planx-copy:' + id;
  const copy = readJSON<Template>(key);
  if (copy) {
    writeJSON(key, { ...copy, title });
    if (readJSON<Template>(key)?.title !== title) throw new Error('Could not save board name');
    syncShelfTitle(id, title, true);
    return;
  }
  const doc = new Y.Doc();
  const local = new IndexeddbPersistence(`planx-${id}`, doc);
  const remote = offlineApp ? null : new WebsocketProvider(defaultServerUrl(), id, doc);
  remote?.awareness.setLocalState(null);
  try {
    const synced = remote && within(new Promise(resolve => remote.once('sync', resolve)), 2500);
    await local.whenSynced;
    const board = new Board(doc);
    // A board known only by its link may have no local title yet.
    if (!board.meta.has('title') && !board.items.size && !board.links.size) await synced;
    board.setTitle(title);
    syncShelfTitle(id, title, true);
    if (remote) {
      await synced;
      await new Promise((r) => setTimeout(r, 400));
    }
  } finally {
    remote?.destroy();
    await local.destroy();
    doc.destroy();
  }
}

/** Opens this browser's copy of a board for a moment, to read it. */
async function readLocal<T>(id: string, read: (board: Board) => T, sync = false): Promise<T> {
  const doc = new Y.Doc(), local = new IndexeddbPersistence(`planx-${id}`, doc);
  const remote = sync ? new WebsocketProvider(defaultServerUrl(), id, doc, { disableBc: true }) : null;
  remote?.awareness.setLocalState(null);
  try {
    if (remote) {
      await within(Promise.all([local.whenSynced, new Promise(resolve => remote.once('sync', resolve))]), 2500);
      if (!remote.synced || !local.synced) throw new Error('Board unavailable');
    } else await within(local.whenSynced, 1500);
    return await read(new Board(doc));
  } finally {
    remote?.destroy();
    await local.destroy();
    doc.destroy();
  }
}

/** Unopened examples used to exist only as a pending copy in one browser.
 * Seed the actual board once before advertising its ID to a second browser. */
export async function publishPendingBoard(id: string): Promise<void> {
  const key = 'planx-copy:' + id;
  await readLocal(id, board => {
    const copy = readJSON<Template>(key);
    if (!copy) return;
    if (!board.title && !board.list().length && !board.linkList().length)
      board.replaceAll(copy.items, copy.links, copy.title);
    writeText(key, null);
  }, true);
}

/**
 * Boards opened in this browser before there was a shelf: each left its copy in IndexedDB
 * ("planx-<id>"), which gives its name and how much is on it. Read once, the first time the shelf opens.
 */
export async function findEarlierBoards(): Promise<BoardEntry[]> {
  if (!indexedDB.databases) return [];
  const names = (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => /^planx-[A-Za-z0-9_-]{1,64}$/.test(n));
  const found: BoardEntry[] = [];
  for (const name of names) {
    const id = name.slice('planx-'.length);
    const entry = await readLocal(id, (board) => {
      const count = board.list().length;
      return count || board.title ? newEntry(id, { title: board.title, items: count, opened: 0, edited: 0, created: 0 }) : null;
    });
    if (entry) found.push(entry);
  }
  return found;
}

/** Only replay documents for visible tiles missing this theme. Cards and folders can share
 * a board, so use a single idle queue and abandon it on navigation or a theme change. */
export function watchPreviews(root: HTMLElement, darkCanvas: boolean, done: () => void, delay: number) {
  const queue = new Map<string, { id: string; dark: boolean }>();
  let paper: Theme | undefined;
  let stopped = false, running = false;
  const stale = () => stopped || darkThemeOn() !== darkCanvas;
  async function drain() {
    if (running) return;
    running = true;
    for (const [key, { id, dark }] of queue) {
      queue.delete(key);
      if (stale()) return;
      if (currentThumb(id, dark)) continue;
      await new Promise<void>(resolve => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 1500 });
        else setTimeout(resolve, 50);
      });
      if (stale()) return;
      try {
        const previous = readThumb(id, !dark);
        const theme = dark ? readTheme() : (paper ??= lightTheme());
        const url = await pendingPreview(id, theme) ?? await readLocal(id, async board => {
          if (stale() || !board.items.size) return null;
          const view = await viewForStarter(board);
          if (view) {
            board.setPresentation(view);
            await preparePictures(board.list());
          }
          return stale() ? null : previewOf(board, theme);
        }, sharedShelfOn());
        if (url && !stale() && !currentThumb(id, dark) && previous === readThumb(id, !dark)) {
          writeThumb(id, url, { dark, alternate: true });
          done();
        }
      } catch { /* leave the previous picture if the local copy is unavailable */ }
    }
    running = false;
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      // Folder sheets are always printed on white paper, even beside a dark card.
      const dark = darkCanvas && entry.target.matches('.card-cover, [data-board-preview]');
      for (const id of entry.target.getAttribute('data-preview-ids')?.split(' ') ?? []) {
        queue.set(`${dark}:${id}`, { id, dark });
      }
    }
    void drain();
  }, { root });
  const timer = window.setTimeout(() => {
    root.querySelectorAll('[data-preview-ids]').forEach(el => observer.observe(el));
  }, delay);
  return () => { stopped = true; clearTimeout(timer); observer.disconnect(); };
}

/** The shelf, filled from earlier boards on its first ever opening, with the templates' folder. */
export async function loadShelf(): Promise<BoardEntry[]> {
  if (!readShelf()) {
    let found: BoardEntry[] = [];
    try { found = await findEarlierBoards(); } catch { /* start empty */ }
    writeShelf(found);
  }
  try { await addTemplates(); } catch { /* Keep existing boards accessible offline. Retry on the next visit. */ }
  return readShelf() ?? [];
}
