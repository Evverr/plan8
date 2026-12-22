import {purgeArchive} from './chatArchive';
import { readJSON, writeJSON, readText, writeText } from '../storage';
import { readFolders, readShelf, writeFolders, writeShelf, writeThumb, withInside, MAX_ROOT_FOLDERS, rootFolderCount } from '../shelf/boards';

export type TrashItem = { kind: 'board' | 'folder'; id: string };
export type TrashContents = { folderIds: Set<string>; boardIds: Set<string> };

function contents(items: TrashItem[], trashed: boolean) {
  const folders = readFolders().filter((f) => !!f.trashedAt === trashed);
  const boards = (readShelf() ?? []).filter((b) => !!b.trashedAt === trashed);
  const folderIds = new Set<string>();
  for (const item of items) if (item.kind === 'folder' && folders.some((f) => f.id === item.id)) {
    for (const id of withInside(item.id, folders)) folderIds.add(id);
  }
  const selectedBoards = new Set(items.filter((item) => item.kind === 'board').map((item) => item.id));
  const boardIds = new Set(boards.filter((b) => selectedBoards.has(b.id) || (b.folder && folderIds.has(b.folder))).map((b) => b.id));
  return { folderIds, boardIds };
}

export function moveToTrash(items: TrashItem[] | { emptyFolder: string }): TrashContents {
  const { folderIds, boardIds } = Array.isArray(items) ? contents(items, false)
    : contents([{ kind: 'folder', id: items.emptyFolder }], false);
  // Collect the boards directly in the folder before excluding the folder itself.
  if (!Array.isArray(items)) folderIds.delete(items.emptyFolder);
  const now = Date.now();
  writeFolders(readFolders().map((f) => folderIds.has(f.id) ? { ...f, trashedAt: now } : f));
  writeShelf((readShelf() ?? []).map((b) => boardIds.has(b.id) ? { ...b, trashedAt: now } : b));
  return { folderIds, boardIds };
}

export function restoreTrash(items: TrashItem[] | TrashContents): boolean {
  // Undo only what was just moved, leaving earlier trash inside subfolders alone.
  const { folderIds, boardIds } = Array.isArray(items) ? contents(items, true) : items;
  const before = readFolders();
  const next = before.map((f) => folderIds.has(f.id) ? { ...f, trashedAt: undefined } : f);
  const count = rootFolderCount(next);
  if (count > MAX_ROOT_FOLDERS && count > rootFolderCount(before)) return false;
  writeFolders(next);
  writeShelf((readShelf() ?? []).map((b) => boardIds.has(b.id) ? { ...b, trashedAt: undefined } : b));
  return true;
}

/** Freeze the affected subtree at drop time. A later drop shares the same undo window. */
export function queueTrashDrop(items: TrashItem[], pending: TrashContents | null): TrashContents {
  const next = contents(items, true);
  pending?.folderIds.forEach(id => next.folderIds.add(id));
  pending?.boardIds.forEach(id => next.boardIds.add(id));
  return next;
}

/** Permanent removal of this browser's copies; shared server documents belong to the collaboration service. */
export async function purgeTrash(items: TrashItem[] | TrashContents | 'all', blocked: () => void): Promise<void> {
  // Snapshot the whole trash on confirmation, independently of the current folder or search.
  const { folderIds, boardIds } = items === 'all' ? {
    folderIds: new Set(readFolders().filter(f => f.trashedAt).map(f => f.id)),
    boardIds: new Set((readShelf() ?? []).filter(b => b.trashedAt).map(b => b.id)),
  } : Array.isArray(items) ? contents(items, true) : items;
  for (const id of boardIds) {
    // A different tab may have restored this board while a previous deletion was blocked.
    if (!readShelf()?.some(b => b.id === id && b.trashedAt)) continue;
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(`planx-${id}`);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = blocked;
    });
    await purgeArchive(id);
    const deleted = new Set(readJSON<string[]>('planx-deleted-boards') ?? []);
    deleted.add(id);
    writeJSON('planx-deleted-boards', [...deleted]);
    writeThumb(id, null);
    writeText(`planx-copy:${id}`, null);
    if (readText('planx-last-board') === id) writeText('planx-last-board', null);
    writeShelf((readShelf() ?? []).filter((b) => b.id !== id));
  }
  writeFolders(readFolders().filter((f) => !f.trashedAt || !folderIds.has(f.id)));
}
