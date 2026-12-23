import type { Board } from '../model/board';
import { currentLocale } from '../i18n/english';
import { readShelf, updateEntry } from '../shelf/boards';

// The stable item IDs also identify starter boards opened before we kept
// their origin on the shelf, or followed from a link in a different browser.
const sampleId = /^(?:welcome|basics|objects|panels|swot|flowcharts|components|mindmap|diagram|ticket)\d+$/;

export async function viewForStarter(board: Board) {
  const ids = new Set<string>();
  for (const key of board.items.keys()) if (sampleId.test(key)) ids.add(key);
  if (ids.size < 2) return;
  const { starterView } = await import('./starterBoards');
  return starterView(ids, currentLocale());
}

export function showStarter(board: Board, id: string) {
  let cancelled = false;
  const apply = () => {
    if (!board.items.size) return;
    off();
    void viewForStarter(board).then(view => {
      if (cancelled || !view) return;
      board.setPresentation(view);
      const entry = readShelf()?.find(b => b.id === id);
      if (entry && (entry.starter?.key !== view.key || entry.starter.language !== view.language || entry.title !== view.title(entry.title))) {
        updateEntry(id, { starter: { key: view.key, language: view.language }, title: view.title(entry.title) });
      }
    }).catch(() => { /* The stored content remains readable offline. */ });
  };
  const off = board.subscribe(apply);
  apply();
  return () => { cancelled = true; off(); };
}
