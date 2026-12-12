import { useEffect, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { trackDevice } from './device';
import { App } from './App';
import { ShelfPage } from './shelf/ShelfPage';
import { boardIdFromUrl } from './collab/connection';
import './styles.css';
import './i18n/english';
import { keepMenusOnScreen } from './ui/onScreen';
import { fadeOutPopups } from './ui/leaving';
import { keepLinksHere } from './route';
import { homePageFromUrl } from './shelf/Navigation';
import { FULL_RESET_KEY, runBrowserFullReset } from './shelf/fullReset';

import { upgradeDefaultTitles } from './shelf/templates';

upgradeDefaultTitles();

/** The canvas or the home page, with profile, settings and help under the same header. */
function Root() {
  // Keep the original loading screen available for the hidden preview in Help.
  useLayoutEffect(() => {
    const boot = document.querySelector<HTMLDialogElement>('dialog.boot');
    if (!boot) return;
    const close = () => boot.close();
    close();
    boot.addEventListener('click', close);
    window.addEventListener('popstate', close);
    return () => {
      boot.removeEventListener('click', close);
      window.removeEventListener('popstate', close);
    };
  }, []);
  const [boardId, setBoardId] = useState(boardIdFromUrl);
  const [page, setPage] = useState(homePageFromUrl);
  useEffect(() => {
    const on = () => { setBoardId(boardIdFromUrl()); setPage(homePageFromUrl()); };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return (
    <div className={`app-shell ${boardId ? 'on-board' : ''}`}>
      <div className="app-content">{boardId ? <App key={boardId} boardId={boardId} /> : <ShelfPage page={page} />}</div>
    </div>
  );
}

async function start(): Promise<void> {
  try {
    if (await runBrowserFullReset()) {
      location.reload();
      return;
    }
  } catch {
    // A browser with blocked storage still has to open instead of getting stuck on an empty page.
    try { sessionStorage.removeItem(FULL_RESET_KEY); } catch { /* nothing to clear */ }
  }

  // No StrictMode: its double-mounted effects would open and close the sync connection twice.
  const stopTracking = trackDevice();
  if (import.meta.hot) import.meta.hot.dispose(stopTracking);
  keepMenusOnScreen();
  fadeOutPopups();
  keepLinksHere();
  // The panels' own font (Inter, its weights the panels use) fetched at once, not on a panel's first
  // showing: else its words change face as it comes in (the text panel's, say, at the end of «T»).
  for (const w of [500, 700]) void document.fonts?.load(`${w} 1em Inter`, 'Аa');
  createRoot(document.getElementById('root')!).render(<Root />);
}

void start();
