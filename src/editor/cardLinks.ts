import type { Board } from '../model/board';
import type { Item, Link } from '../model/types';

/** A card has just one set of connection points, shared by its face, text and emoji. */
export function cardEndpoint(board: Board, item?: Item | null) {
  const host = item?.host ? board.get(item.host) : undefined;
  return host && (host.objectLayout?.frame ?? (host.inst ? board.get(host.inst) : undefined))?.cardTemplate ? host : item;
}

/** Older lines can still refer to a child. Resolve both ends while dragging without rewriting the board on open. */
export function draggedLink(board: Board, id: string): Link | undefined {
  const line = board.getLink(id);
  if (!line) return;
  const from = cardEndpoint(board, board.get(line.from))?.id ?? line.from;
  const to = cardEndpoint(board, board.get(line.to))?.id ?? line.to;
  return from === line.from && to === line.to ? line : { ...line, from, to };
}
