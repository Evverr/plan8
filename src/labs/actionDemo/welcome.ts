import type { Point } from '../../canvas/geometry';
import type { Board } from '../../model/board';
import type { Item } from '../../model/types';
import type { BoardEntry } from '../../shelf/boards';

// Keep the author's item IDs so the original board and both starter languages share the reveal.
const portrait = 'p1lyc088677l', caption = 'quovw8v99n0g';

export function hasWelcomePair(board: Board) {
  return board.items.has(portrait) && board.items.has(caption);
}

// Only change the paint pass. Fitting, thumbnails and shared board data keep both items intact.
export function welcomeItems(items: Item[], opacity: number): Item[] {
  if (opacity === 1) return items;
  return items.map(it => {
    if (it.id === portrait && it.type === 'image') return { ...it, fo: (it.fo ?? 1) * opacity };
    if (it.id === caption && it.type === 'text') return { ...it, to: (it.to ?? 1) * opacity };
    return it;
  });
}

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
