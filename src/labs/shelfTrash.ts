import { readJSON, writeJSON, readText, writeText } from '../storage';
import { readFolders, readShelf, writeFolders, writeShelf, writeThumb, withInside, placeOf } from '../shelf/boards';

export type TrashItem = { kind: 'board' | 'folder'; id: string };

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

export function moveToTrash(items: TrashItem[]): void {
  const { folderIds, boardIds } = contents(items, false), now = Date.now();
  writeFolders(readFolders().map((f) => folderIds.has(f.id) ? { ...f, trashedAt: now } : f));
  writeShelf((readShelf() ?? []).map((b) => boardIds.has(b.id) ? { ...b, trashedAt: now } : b));
}

export function restoreTrash(items: TrashItem[]): boolean {
  const { folderIds, boardIds } = contents(items, true);
  const before = readFolders();
  const next = before.map((f) => folderIds.has(f.id) ? { ...f, trashedAt: undefined } : f);
  const active = next.filter((f) => !f.trashedAt);
  for (const f of active.filter((f) => folderIds.has(f.id))) {
    const parent = placeOf(f.parent, active);
    if (active.filter((x) => placeOf(x.parent, active) === parent).length > 5) return false;
  }
  writeFolders(next);
  writeShelf((readShelf() ?? []).map((b) => boardIds.has(b.id) ? { ...b, trashedAt: undefined } : b));
  return true;
}

/** Permanent removal of this browser's copies; shared server documents belong to the collaboration service. */
export async function purgeTrash(items: TrashItem[], blocked: () => void): Promise<void> {
  const { folderIds, boardIds } = contents(items, true);
  for (const id of boardIds) {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(`planx-${id}`);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = blocked;
    });
    const deleted = new Set(readJSON<string[]>('planx-deleted-boards') ?? []);
    deleted.add(id);
    writeJSON('planx-deleted-boards', [...deleted]);
    writeThumb(id, null);
    writeText(`planx-copy:${id}`, null);
    if (readText('planx-last-board') === id) writeText('planx-last-board', null);
    writeShelf((readShelf() ?? []).filter((b) => b.id !== id));
  }
  writeFolders(readFolders().filter((f) => !folderIds.has(f.id)));
}
