import type { Board } from '../model/board';
import { mindWay, mindWays, type Way } from '../model/mind';
import type { Item } from '../model/types';
import { labOn } from './labs';

// Board.list() returns the same snapshot until an edit, undo or remote change.
// Share one pass across all roots, including branches hidden by a fold.
const occupied = new WeakMap<Item[], Map<string, Way[]>>();

export function rootBranches(board: Board, id: string): readonly Way[] | undefined {
  const items = board.list();
  let byRoot = occupied.get(items);
  if (!byRoot) {
    byRoot = new Map<string, Way[]>();
    for (const node of items) {
      if (node.type !== 'mind' || !node.parent) continue;
      const root = board.get(node.parent);
      if (root?.type !== 'mind' || root.parent) continue;
      const way = mindWay(node, root), ways = byRoot.get(root.id);
      if (!ways) byRoot.set(root.id, [way]);
      else if (!ways.includes(way)) ways.push(way);
    }
    occupied.set(items, byRoot);
  }
  return byRoot.get(id);
}

/** Only the controls see these directions. Keep the map configuration and existing link anchors intact. */
export function mindControlItem(board: Board, it: Item): Item {
  if (it.type !== 'mind' || it.parent || !labOn('mindRootPlus')) return it;
  const used = rootBranches(board, it.id);
  return used ? { ...it, mw: mindWays(it).filter(way => !used.includes(way)) } : it;
}
