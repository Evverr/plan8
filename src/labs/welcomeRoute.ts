import type { Item } from '../model/types';
import { readJSON, writeJSON } from '../storage';
import type { BoardEntry } from '../shelf/boards';

// A public entry point must not send every visitor to the author's editable board.
const lessons = ['panels', 'basics', 'objects'] as const;
const destinations = ['welcome', ...lessons] as const;
type SetIds = Record<string, string>;
const localSet = 'planx-welcome-set';

export function rememberStarterSet(ids: SetIds) {
  writeJSON(localSet, ids);
}

function pendingSet(id: string) {
  return readJSON<{ starter?: { ids: SetIds } }>('planx-copy:' + id)?.starter?.ids;
}

/** A shared Hello can also be on the shelf. Only use IDs from a locally installed set. */
export function installedGuide(boards: BoardEntry[]) {
  const available = new Map(boards.filter(b => !b.trashedAt).map(b => [b.id, b.starter?.key]));
  const complete = (ids?: SetIds | null): ids is SetIds =>
    !!ids && destinations.every(key => available.get(ids[key]) === key);
  const known = readJSON<SetIds>(localSet);
  if (complete(known)) return known;
  // Earlier versions kept the mapping with every unopened example.
  for (const board of boards) {
    if (!board.starter || board.trashedAt) continue;
    const ids = pendingSet(board.id);
    if (complete(ids)) {
      rememberStarterSet(ids);
      return ids;
    }
  }
}

/** A cross-site iframe and its new tab may have separate browser storage. Pass the lesson
 *  name for stock links so the tab can open its own copy. Keep custom links untouched. */
export function embeddedLesson(url: string, source?: Item | null): string {
  if (!source || window.top === window.self || !source.id.startsWith('welcome')) return url;
  const id = /^\?board=([\w-]+)$/.exec(url)?.[1];
  if (!id) return url;
  const ids = pendingSet(id) ?? readJSON<SetIds>(localSet);
  if (!ids || ids.welcome !== new URLSearchParams(location.search).get('board')) return url;
  const lesson = lessons.find(key => ids[key] === id);
  return lesson ? '?welcome=' + lesson : url;
}

/** Resolve before the editor and its sync connection mount, including on a first visit. */
export async function resolveWelcome(url: URL) {
  const target = url.searchParams.get('welcome') || 'welcome';
  const key = destinations.find(k => k === target);
  if (!key || !url.searchParams.has('welcome') || url.searchParams.has('board')) return;
  const prepare = async () => {
    const { loadShelf } = await import('../shelf/docs');
    let ids = installedGuide(await loadShelf());
    if (!ids) {
      const { installStarters } = await import('./starterBoards');
      const { readShelf } = await import('../shelf/boards');
      if (installStarters(Date.now(), 'add')) ids = installedGuide(readShelf() ?? []);
    }
    return ids?.[key];
  };
  // Several links opened at once in a new browser should install just one set.
  const id = navigator.locks ? await navigator.locks.request(localSet, prepare) : await prepare();
  if (!id) return;
  url.searchParams.delete('welcome');
  url.searchParams.set('board', id);
  return url;
}
