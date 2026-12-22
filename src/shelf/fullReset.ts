import {desktopEvent} from '../labs/desktopTools';
import {archiveName} from '../labs/chatArchive';
export const FULL_RESET_KEY = 'planx-full-reset-pending';

export interface ResetStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FullResetEnvironment {
  storage: ResetStorage;
  session: ResetStorage;
  listDatabases: () => Promise<string[]>;
  deleteDatabase: (name: string) => Promise<void>;
}

const BOARD_DATABASE = /^planx-([A-Za-z0-9_-]{1,64})$/;

function planxKeys(storage: ResetStorage): string[] {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index))
    .filter((key): key is string => !!key && key.startsWith('planx-'));
}

function shelfBoardIds(storage: ResetStorage): string[] {
  try {
    const boards = JSON.parse(storage.getItem('planx-boards') ?? '[]') as Array<{ id?: unknown }>;
    return Array.isArray(boards) ? boards.map((board) => board?.id).filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Clears this browser's PlanX data. An empty shelf prevents a blocked old database from being rediscovered. */
export async function runPendingFullReset(env: FullResetEnvironment): Promise<boolean> {
  if (env.session.getItem(FULL_RESET_KEY) !== '1') return false;

  const boardIds = new Set(shelfBoardIds(env.storage));
  let databases: string[] = [];
  try { databases = await env.listDatabases(); } catch { /* the known shelf boards are enough */ }
  for (const name of databases) {
    const match = BOARD_DATABASE.exec(name);
    if (match) boardIds.add(match[1]);
  }
  const ids = [...boardIds].sort();

  for (const key of planxKeys(env.storage)) env.storage.removeItem(key);
  for (const key of planxKeys(env.session)) env.session.removeItem(key);
  env.storage.setItem('planx-boards', '[]');
  // An old tab must not put a board back while the reset is completing.
  env.storage.setItem('planx-deleted-boards', JSON.stringify(ids));

  await Promise.all(ids.map((id) => env.deleteDatabase(`planx-${id}`).catch(() => undefined)));
  return true;
}

function browserDatabases(): Promise<string[]> {
  if (typeof indexedDB === 'undefined' || !indexedDB.databases) return Promise.resolve([]);
  return indexedDB.databases().then((list) => list.map((db) => db.name).filter((name): name is string => !!name));
}

function deleteBrowserDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    // Another open tab can keep a database alive. The tombstone above still keeps it off the shelf.
    request.onblocked = () => resolve();
  });
}

/** Starts the reset on a clean page load, after the current board has closed its IndexedDB connection. */
export function requestFullReset(): void {
  sessionStorage.setItem(FULL_RESET_KEY, '1');
  location.replace(location.pathname);
}

/** Called before the app is rendered. A second reload gives every module its first-launch defaults. */
export async function runBrowserFullReset(): Promise<boolean> {
  if (sessionStorage.getItem(FULL_RESET_KEY) === '1') {
    await deleteBrowserDatabase(archiveName);
    await desktopEvent({type:'clear',all:true});
  }
  return runPendingFullReset({
    storage: localStorage,
    session: sessionStorage,
    listDatabases: browserDatabases,
    deleteDatabase: deleteBrowserDatabase,
  });
}
