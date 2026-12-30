import type { Point } from '../../canvas/geometry';
import type { Board } from '../../model/board';
import type { BoardEntry } from '../../shelf/boards';

// The Feedback card is the only anchor. Moving or removing the home link is independent.
export function welcomeButtonPosition(board: Board): Point | null {
  if (!board.items.has('welcome23~welcome29')) return null;
  const card = board.get('welcome23~welcome29');
  if (card?.type !== 'frame') return null;
  // Match the midpoint of the two-line footer, without depending on its text items.
  return { x: card.x + card.w / 2 + 12, y: card.y + card.h + 62.5 };
}

export function nextBoardTitle(boards: Pick<BoardEntry, 'title'>[], base: string): string {
  const titles = new Set(boards.map(b => b.title.trim()));
  if (!titles.has(base)) return base;
  let n = 2;
  while (titles.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
