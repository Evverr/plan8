import { MAX_ROOT_FOLDERS, rootFolderCount, withInside, type BoardEntry, type FolderEntry } from '../shelf/boards';

type Parent = string | null;
export type ShelfMove =
  | { to: Parent; folders: Map<string, Parent>; boards: Map<string, Parent> }
  | { parent: Parent; before: string[]; after: string[] };

/** Apply only the location changes to the latest catalogue, never a saved copy of its contents. */
export function undoShelfMove(move: ShelfMove, folders: FolderEntry[], boards: BoardEntry[]) {
  const active = folders.filter(f => !f.trashedAt);
  const ids = new Set(active.map(f => f.id));
  const parent = (id?: Parent) => id && ids.has(id) ? id : null;
  if ('before' in move) {
    const level = active.filter(f => parent(f.parent) === move.parent);
    if (level.length !== move.after.length || level.some((f, i) => f.id !== move.after[i])) return null;
    const byId = new Map(level.map(f => [f.id, f]));
    let i = 0;
    return { folders: folders.map(f => byId.has(f.id) ? byId.get(move.before[i++])! : f), boards };
  }

  // A second browser may have moved or deleted an item or its former parent.
  const valid = (id: Parent) => !id || ids.has(id);
  let restored = 0;
  const nextFolders = folders.map(f => {
    const from = move.folders.get(f.id);
    if (from === undefined || f.trashedAt || parent(f.parent) !== move.to || !valid(from)) return f;
    restored++;
    return { ...f, parent: from };
  });
  const nextBoards = boards.map(b => {
    const from = move.boards.get(b.id);
    if (from === undefined || b.trashedAt || parent(b.folder) !== move.to || !valid(from)) return b;
    restored++;
    return { ...b, folder: from };
  });
  if (restored !== move.folders.size + move.boards.size) return null;
  for (const [id, from] of move.folders) {
    if (from && withInside(id, nextFolders).has(from)) return null;
  }
  const count = rootFolderCount(nextFolders);
  if (count > MAX_ROOT_FOLDERS && count > rootFolderCount(folders)) return 'limit';
  return { folders: move.folders.size ? nextFolders : folders, boards: move.boards.size ? nextBoards : boards };
}
