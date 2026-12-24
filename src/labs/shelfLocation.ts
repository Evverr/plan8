import type { BoardEntry, FolderEntry } from '../shelf/boards';

export const LOCATION_KEY = 'planx-shelf-location';
export type ColumnPreview = { kind: 'board' | 'folder'; id: string; showContents?: boolean };
export type ColumnLocation = {
  tree: boolean;
  folder: string | null;
  branch: string[];
  preview: ColumnPreview | null;
};

/** Keep explicit folder links working. A removed item falls back to its closest surviving parent. */
export function restoreColumnLocation(saved: ColumnLocation | null, tree: boolean, requested: string | null,
  folders: FolderEntry[], boards: BoardEntry[]): { here: string | null; preview: ColumnPreview | null } {
  const initial = { here: requested, preview: null };
  if (!saved || tree !== saved.tree || !Array.isArray(saved.branch)) return initial;
  if (requested && requested !== saved.folder && !(tree && requested === saved.branch.at(-1))) return initial;

  const active = new Set(folders.filter(f => !f.trashedAt).map(f => f.id));
  const parent = saved.branch.slice().reverse().find(id => active.has(id)) ?? null;
  const here = requested ?? (saved.folder && active.has(saved.folder) ? saved.folder : tree ? null : parent);
  const item = saved.preview;
  if (item?.kind === 'board' && boards.some(b => b.id === item.id && !b.trashedAt)) {
    return { here, preview: item };
  }
  if (tree && item?.kind === 'folder' && active.has(item.id)) return { here, preview: item };
  return { here, preview: tree && parent ? { kind: 'folder', id: parent, showContents: true } : null };
}
