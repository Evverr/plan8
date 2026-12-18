import { useEffect, useLayoutEffect, useState } from 'react';
import { observeAccess, refreshAccess } from './labs/access';
import { AccessGate } from './labs/admin';
import { createRoot } from 'react-dom/client';
import { trackDevice } from './device';
import { localShelfAvailable } from './labs/labs';
import { App } from './App';
import { ShelfPage } from './shelf/ShelfPage';
import { boardIdFromUrl } from './collab/connection';
import './fonts.css';
import './styles.css';
import './i18n/english';
import { keepMenusOnScreen } from './ui/onScreen';
import { fadeOutPopups } from './ui/leaving';
import { keepLinksHere } from './route';
import { resolveWelcome } from './labs/welcomeRoute';
import { homePageFromUrl } from './shelf/Navigation';
import { FULL_RESET_KEY, runBrowserFullReset } from './shelf/fullReset';

import { upgradeDefaultTitles } from './shelf/templates';
import { readText, writeText } from './storage';

// Keep the original Help preference when extending it to all dropdowns.
const SOFT_MENU_KEY = 'planx-soft-home-menu';
const readSoftMenu = () => readText(SOFT_MENU_KEY) !== '0';

upgradeDefaultTitles();

/** The canvas or the home page, with profile, settings and help under the same header. */
function Root() {
  // Keep the original loading screen available for the hidden preview in Help.
  useLayoutEffect(() => {
    const boot = document.querySelector<HTMLDialogElement>('dialog.boot');
    if (!boot) return;
    // Startup and the preview in Help share the same fade, including Escape.
    const progressDuration = 300, screenDuration = 500;
    const duration = progressDuration + screenDuration;
    let fade: Animation | undefined, progressFade: Animation | undefined;
    const close = () => {
      fade?.cancel();
      progressFade?.cancel();
      fade = progressFade = undefined;
      boot.close();
      boot.style.pointerEvents = '';
    };
    const dismiss = () => {
      if (!boot.open || fade) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return close();
      boot.style.pointerEvents = 'none';
      progressFade = boot.querySelector('i')?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: progressDuration, easing: 'ease-in-out', fill: 'forwards',
      });
      fade = boot.animate([
        { opacity: 1 },
        { opacity: 1, offset: progressDuration / duration, easing: 'ease-in-out' },
        { opacity: 0 },
      ], { duration, fill: 'forwards' });
      fade.onfinish = close;
    };
    const cancel = (event: Event) => {
      event.preventDefault();
      dismiss();
    };
    dismiss();
    boot.addEventListener('click', dismiss);
    boot.addEventListener('cancel', cancel);
    boot.addEventListener('planx:dismiss-boot', dismiss);
    window.addEventListener('popstate', close);
    return () => {
      close();
      boot.removeEventListener('click', dismiss);
      boot.removeEventListener('cancel', cancel);
      boot.removeEventListener('planx:dismiss-boot', dismiss);
      window.removeEventListener('popstate', close);
    };
  }, []);
  const [softMenu, setSoftMenu] = useState(readSoftMenu);
  useLayoutEffect(() => {
    // Popups can also be mounted directly under body, outside the active page.
    document.documentElement.toggleAttribute('data-soft-menu', softMenu);
  }, [softMenu]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === SOFT_MENU_KEY || event.key === null) setSoftMenu(readSoftMenu());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const toggleSoftMenu = () => {
    writeText(SOFT_MENU_KEY, softMenu ? '0' : '1');
    setSoftMenu(!softMenu);
  };
  useEffect(observeAccess, []);
  const [boardId, setBoardId] = useState(boardIdFromUrl);
  const [page, setPage] = useState(homePageFromUrl);
  useEffect(() => {
    const on = () => { setBoardId(boardIdFromUrl()); setPage(homePageFromUrl()); };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return (
    <div className={`app-shell ${boardId ? 'on-board' : ''}`}>
      <AccessGate about={page === 'about'} board={!!boardId}>
      <div className="app-content">{boardId ? <App key={boardId} boardId={boardId} /> : <ShelfPage page={page} softMenu={softMenu} onSoftMenu={toggleSoftMenu} />}</div>
      </AccessGate>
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
  if (localShelfAvailable) {
    const { startSharedShelf } = await import('./labs/sharedShelf');
    await startSharedShelf();
  }
  if (import.meta.hot) import.meta.hot.dispose(stopTracking);
  if (new URLSearchParams(location.search).has('welcome')) {
    const destination = await resolveWelcome(new URL(location.href)).catch(() => undefined);
    if (destination) history.replaceState(history.state, '', destination);
  }
  keepMenusOnScreen();
  fadeOutPopups();
  keepLinksHere();
  // The panels' own font (Inter, its weights the panels use) fetched at once, not on a panel's first
  // showing: else its words change face as it comes in (the text panel's, say, at the end of «T»).
  for (const w of [500, 700]) void document.fonts?.load(`${w} 1em Inter`, 'Аa');
  await refreshAccess();
  createRoot(document.getElementById('root')!).render(<Root />);
}

void start();
