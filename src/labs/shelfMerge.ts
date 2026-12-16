import type { BoardEntry, FolderEntry, SortBy } from '../shelf/boards';
import type { ShelfBackground } from '../shelf/background';
import type { PanelSnapshot } from '../ui/panels/presetModel';

export interface ShelfData {
  boards: BoardEntry[];
  folders: FolderEntry[];
  view: {
    panels: PanelSnapshot;
    locale: 'ru' | 'en';
    background: ShelfBackground;
    favorites: boolean;
    sort: SortBy;
  };
}

export interface SharedShelf extends ShelfData {
  chrome: boolean;
  removed: string[];
}

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Reapply only fields actually changed here. A stale tab opening a board must not
// undo a rename, move or favourite change received from another browser.
function patch<T>(base: T, local: T, remote: T): T {
  if (same(base, local)) return remote;
  if (!base || !local || !remote || typeof base !== 'object' || typeof local !== 'object' ||
      typeof remote !== 'object' || Array.isArray(local)) return local;
  const next = { ...remote };
  for (const key of Object.keys({ ...local, ...base }) as (keyof T)[]) {
    if (same(base[key], local[key])) continue;
    if (local[key] === undefined) delete next[key];
    else next[key] = patch(base[key], local[key], remote[key]);
  }
  return next;
}

function combine<T extends { id: string }>(remote: T[], local: T[], before: T[] | undefined, preferLocal: boolean, removed: Set<string>): T[] {
  const result = new Map(remote.map(row => [row.id, row]));
  const previous = new Map(before?.map(row => [row.id, row]));
  for (const row of local) {
    const old = previous.get(row.id), current = result.get(row.id);
    previous.delete(row.id);
    if (removed.has(row.id)) continue;
    if (old) {
      if (current) result.set(row.id, patch(old, row, current));
    } else if (!current || preferLocal) result.set(row.id, row);
  }
  for (const id of previous.keys()) {
    result.delete(id);
    removed.add(id);
  }
  return [...result.values()];
}

export function mergeShelf(remote: SharedShelf | null, local: ShelfData, before: ShelfData | null,
  chrome: boolean, pending: Set<string>): SharedShelf {
  if (!remote) return { ...local, chrome, removed: [] };
  const primary = !before && chrome && !remote.chrome;
  const removed = new Set(remote.removed);
  let { boards, folders } = local;
  if (!before) {
    // Every installation used to give built-in folders random IDs. Remap only
    // those folders, never user folders or edited boards with matching names.
    const aliases = new Map<string, string>();
    for (const f of folders) {
      if (!f.defaultTitle || f.trashedAt || f.parent) continue;
      const match = remote.folders.find(r => r.defaultTitle === f.defaultTitle && !r.trashedAt && !r.parent);
      if (match) aliases.set(f.id, match.id);
    }
    folders = folders.map(f => ({ ...f, id: aliases.get(f.id) ?? f.id, parent: f.parent && (aliases.get(f.parent) ?? f.parent) }));
    boards = boards.filter(b => !b.defaultTitle || !pending.has(b.id) || b.trashedAt || b.pinned ||
      !remote.boards.some(r => r.defaultTitle === b.defaultTitle && !r.trashedAt && r.id !== b.id))
      .map(b => ({ ...b, folder: b.folder && (aliases.get(b.folder) ?? b.folder) }));
  }
  const merged = combine(remote.boards, boards, before?.boards, primary, removed);
  const dirs = combine(remote.folders, folders, before?.folders, primary, removed);
  // Simultaneous moves of two folders must not create a cycle.
  const byId = new Map(dirs.map(f => [f.id, f]));
  for (const f of dirs) {
    const seen = new Set([f.id]);
    let parent = f.parent;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      parent = byId.get(parent)?.parent;
    }
    if (parent) byId.set(f.id, { ...f, parent: null });
  }
  return {
    boards: merged, folders: [...byId.values()], removed: [...removed],
    chrome: remote.chrome || chrome,
    view: before ? patch(before.view, local.view, remote.view) : primary ? local.view : remote.view,
  };
}
