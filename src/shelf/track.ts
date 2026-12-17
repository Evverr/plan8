import { useEffect } from 'react';
import { darkThemeOn } from '../labs/theme';
import type { Board } from '../model/board';
import { folderUrl, placeOf, readFolders, readShelf, syncShelfTitle, updateEntry, writeThumb } from './boards';
import { previewOf } from './preview';

/**
 * Keeps the open board's place on the shelf up to date: when it was opened and changed, its name,
 * how much is on it, and the picture of everything on it for its tile.
 */
export function useShelfTracking(boardId: string, board: Board): void {
  useEffect(() => {
    const known = readShelf()?.some((b) => b.id === boardId);
    updateEntry(boardId, { opened: Date.now(), ...(known ? {} : { title: board.title, items: board.list().length }) });

    // Never let a delayed count/preview update overwrite a rename from another tab.
    const titleChanged = (event: { keysChanged: Set<string> }) => {
      if (event.keysChanged.has('title')) syncShelfTitle(boardId, board.title);
    };
    board.meta.observe(titleChanged);
    let seen = board.getDataVersion(), timer = 0, pictured = -1, picturedDark = darkThemeOn();
    const note = () => {
      timer = 0;
      updateEntry(boardId, { items: board.list().length, ...(board.getDataVersion() !== seen ? { edited: Date.now() } : {}) });
      seen = board.getDataVersion();
    };
    const off = board.subscribe(() => { if (!timer) timer = window.setTimeout(note, 1000); });
    const picture = () => {
      const unchanged = pictured === board.getVersion();
      if (unchanged && picturedDark === darkThemeOn()) return;
      picturedDark = darkThemeOn();
      pictured = board.getVersion();
      writeThumb(boardId, previewOf(board), { alternate: unchanged });
    };
    // A picture now and then while working, and when the tab is hidden or left.
    const every = window.setInterval(picture, 20000);
    const first = window.setTimeout(picture, 3000);
    const hidden = () => { if (document.visibilityState === 'hidden') { if (timer) note(); picture(); } };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', picture);
    window.addEventListener('planx:leave', picture);
    return () => {
      // Left for another board or the shelf on this page: noted and pictured, as when the tab's left.
      if (timer) note();
      picture();
      off();
      board.meta.unobserve(titleChanged);
      clearTimeout(timer);
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', picture);
      window.removeEventListener('planx:leave', picture);
    };
  }, [boardId, board]);
}

/** Where the way back from a board leads: the folder it's in on the shelf. */
export function shelfUrlFor(boardId: string): string {
  return folderUrl(placeOf(readShelf()?.find((b) => b.id === boardId)?.folder, readFolders()));
}
