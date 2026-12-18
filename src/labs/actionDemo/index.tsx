import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sideOffset } from '../sideViewport';
import type { Point } from '../../canvas/geometry';
import { newBoardId, type Connection } from '../../collab/connection';
import type { Editor } from '../../editor/editor';
import { interfaceText as tr } from '../../i18n/english';
import { navigate } from '../../route';
import { addFolder, boardUrl, FOLDER_PALETTE, MAX_ROOT_FOLDERS, readFolders, readShelf, rootFolderCount, updateEntry } from '../../shelf/boards';
import { GlassActionButton } from './liquid-glass/glass-action-button';
import { preparePanelIcons } from './liquid-glass/dom-snapshot';
import { nextBoardTitle } from './welcome';
import './actionDemo.css';

const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));

function projectsFolder() {
  const folders = readFolders();
  const matches = folders.filter(f => !f.trashedAt && (f.title === 'Проекты' || f.title === 'Projects'));
  const projects = matches.find(f => !f.parent) ?? matches[0];
  if (projects) return projects.id;
  // A shared welcome link can arrive before this browser has installed its starter folders.
  if (rootFolderCount(folders) >= MAX_ROOT_FOLDERS) return null;
  return addFolder(newBoardId(), { title: 'Проекты', defaultTitle: 'Проекты', color: FOLDER_PALETTE.gray.color }).id;
}

// Prefer the test board's actual folder, even if it has been moved since the demo was opened.
function demoFolder(id: string) {
  const folders = readFolders();
  const folder = readShelf()?.find(b => b.id === id)?.folder;
  if (folder && folders.some(f => f.id === folder && !f.trashedAt)) return folder;
  const key = 'demo-' + id;
  const existing = folders.find(f => f.id === key && !f.trashedAt);
  if (existing) return existing.id;
  const parent = rootFolderCount(folders) >= MAX_ROOT_FOLDERS
    ? folders.find(f => !f.trashedAt && !f.parent)?.id : undefined;
  return addFolder(folders.some(f => f.id === key) ? newBoardId() : key,
    { title: tr('Тест кнопки'), color: FOLDER_PALETTE.blue.color, parent: parent ?? null }).id;
}

function prepareDemo(editor: Editor, id: string) {
  const { board } = editor;
  const folder = demoFolder(id);
  updateEntry(id, { folder });
  if (board.title || board.items.size || board.links.size || board.meta.get('actionDemo')) return;
  board.transact(() => {
    board.meta.set('actionDemo', true);
    board.setTitle(tr('Тестовая доска'));
    const style = { w: 216, h: 150, rad: 24, sc: 'none' as const, fo: 1 };
    board.add(editor.newItem('rect', -376, -178, { ...style, id: 'demo-left', color: 'blue', rot: -8 }));
    board.add(editor.newItem('rect', 160, 28, { ...style, id: 'demo-right', color: 'orange', rot: 8 }));
  });
  board.undoManager.clear();
  editor.fit();
}

export default function BoardAction({ editor, conn, zoom, at, openedAt, showPair }: {
  editor: Editor; conn: Connection; zoom: number; at: 'demo' | Point; openedAt: number; showPair: boolean;
}) {
  const demo = at === 'demo';
  const [ready, setReady] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [lastOpened, setLastOpened] = useState('');
  const destination = useRef('');
  const host = useRef<HTMLDivElement>(null);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!showPair || !ready || (!revealed && !reduced)) return;
    let frame = 0;
    const timer = window.setTimeout(() => {
      const start = performance.now();
      const fade = () => {
        const t = reduced ? 1 : Math.min(1, (performance.now() - start) / 800);
        editor.welcomeOpacity = 1 - (1 - t) ** 3;
        editor.requestRender();
        if (t < 1) frame = requestAnimationFrame(fade);
      };
      fade();
    }, 1000);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [editor, showPair, ready, revealed, reduced]);

  useEffect(() => {
    if (ready && !reduced) preparePanelIcons();
  }, [ready, reduced]);

  useEffect(() => {
    if (!demo) {
      const timer = window.setTimeout(() => setReady(true), Math.max(0, openedAt + 3000 - performance.now()));
      return () => window.clearTimeout(timer);
    }
    let active = true;
    void conn.local.whenSynced.then(async () => {
      // Give a previously edited remote board time to arrive in a fresh browser.
      if (!conn.provider.synced && !editor.board.items.size) await wait(650);
      if (!active) return;
      prepareDemo(editor, conn.boardId);
      setReady(true);
    });
    return () => { active = false; };
  }, [conn, editor, demo, openedAt]);

  // The glass sweep snapshots the new screen as soon as its change callback returns.
  // Reveal the splash synchronously, leaving the live button in its original layer.
  useLayoutEffect(() => {
    if (!succeeded) return;
    const splash = document.querySelector<HTMLDialogElement>('dialog.boot');
    const content = editor.canvas?.closest<HTMLElement>('.app-content');
    const button = host.current;
    const open = () => {
      const url = destination.current;
      setSucceeded(false);
      if (!demo && window.self === window.top) {
        navigate(url);
        return;
      }
      setLastOpened(url);
      const tab = window.open(url, '_blank');
      if (tab) {
        tab.opener = null;
        return;
      }
      // Some browsers require a fresh click by the time the splash finishes.
      window.dispatchEvent(new CustomEvent('planx:toast', { detail: {
        bottom: true, text: tr('Доска создана'), action: tr('Открыть'),
        run: () => window.open(url, '_blank', 'noopener'),
      } }));
    };
    if (reduced || !splash || !content || !button) { open(); return; }

    splash.addEventListener('close', open, { once: true });
    // Keep the logo and progress clear of the live button even after panning the board.
    const bounds = button.getBoundingClientRect();
    const offset = bounds.top + bounds.height / 2 - window.innerHeight / 2;
    const placement = offset < -24 ? 'below' : offset > 24 ? 'above' : 'around';
    // The welcome button normally sits to the right of the 240px splash.
    const middle = window.innerWidth / 2 + sideOffset();
    if (demo || (bounds.left < middle + 120 && bounds.right > middle - 120)) splash.setAttribute('data-board-action', placement);
    splash.show();
    const wave = document.documentElement.hasAttribute('data-sweep');
    const appear = wave ? null : splash.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450 });
    const fadeBoard = content.animate([{ opacity: 1 }, { opacity: 0 }],
      { duration: 500, easing: 'ease-in-out', fill: 'forwards' });
    // Let the check draw and the glass settle before fading the button by itself.
    const fadeButton = button.animate([{ opacity: 1 }, { opacity: 0 }],
      { delay: 1150, duration: 350, easing: 'ease-in-out', fill: 'forwards' });
    const dismiss = window.setTimeout(() => splash.dispatchEvent(new Event('planx:dismiss-boot')), 1750);
    return () => {
      clearTimeout(dismiss);
      splash.removeEventListener('close', open);
      splash.removeAttribute('data-board-action');
      fadeBoard.cancel();
      fadeButton.cancel();
      appear?.cancel();
    };
  }, [succeeded, reduced, editor, demo]);

  if (!ready) return null;
  const center = editor.toScreen(demo ? { x: 0, y: 0 } : at);
  return createPortal(
    <div ref={host} className="board-action-demo" data-welcome={!demo || undefined} data-finishing={succeeded || undefined}
      onAnimationEnd={e => {
        if (e.target === e.currentTarget && e.animationName === 'welcome-action-in') setRevealed(true);
      }}
      style={{ left: center.x + sideOffset(), top: center.y, transform: `translate(-50%, -50%) scale(${demo ? zoom : zoom * 0.84})` }}>
      <GlassActionButton resetKey={lastOpened} className="demo-create" size="lg" material="tinted" aria-label={tr('Создать доску')}
        holdMerged={!demo && !reduced && !revealed}
        data-glass-pull={demo ? undefined : 'press'}
        pendingLabel={tr('Создаём доску')} successLabel={tr('Доска создана')} errorLabel={tr('Попробовать снова')}
        sweep={{
          from: 'center',
          colors: ['#0b3fb8', '#0a6cff', '#5aa9ff', '#d6e9ff'],
          tune: {
            gather: 520, snap: 320,
            wave: { rimFade: 1.85, hairlineFade: 1.15, particleLife: 1.8 },
          },
          change: () => { if (host.current) setSucceeded(true); },
        }}
        onAction={async () => {
          if (!reduced) await wait(450);
          if (!host.current) return;
          const id = newBoardId();
          const title = demo ? tr('Новая доска') : nextBoardTitle(readShelf() ?? [], tr('Новая'));
          const folder = demo ? demoFolder(conn.boardId) : projectsFolder();
          updateEntry(id, { title, folder });
          if (!readShelf()?.some(b => b.id === id && b.folder === folder)) throw new Error('Board was not saved');
          destination.current = boardUrl(id) + '&title=' + encodeURIComponent(title);
        }}>
        {tr('Создать доску')}
      </GlassActionButton>
    </div>, document.body
  );
}
