import { useEscape } from '../ui/useEscape';
import { truncatedTitle } from '../ui/truncatedTitle';
import { offlineApp } from '../offline';
import { currentLocale, interfaceText, subscribeLocale } from '../i18n/english';
import { popupText } from '../ui/popupText';
import { toggleTheme, useDarkTheme } from '../labs/theme';
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { ColorChoices } from '../ui/ColorChoices';
import { newBoardId } from '../collab/connection';
import { readJSON, readText, writeText } from '../storage';
import { Folder, FolderPlaceholder, folderColor } from './Folder';
import { FolderShelf } from './FolderShelf';
import { PagePreview, PagePlaceholder, PAGE_COLORS, PAGE_COLOR_NAMES, pageColor } from './Page';
import { HomeHeader } from './HomeHeader';
import { PanelIcon } from '../ui/PanelIcon';
import { ShelfSort } from './ShelfSort';
import { HomePageView, PAGE_TITLES, type HomePage } from './Navigation';
import { requestFullReset } from './fullReset';
import arrowIcon from './assets/arrow-right.svg';
import folderMoreIcon from './assets/folder-more.svg';
import {
  FOLDER_COLORS, MAX_ROOT_FOLDERS, rootFolderCount, SORTS, addFolder, arrange, boardUrl, boardsInside, folderUrl, nameOf, pathTo, placeOf, plural,
  fold, randomColor, readFolders, readShelf, readThumb, tileThumb, removeEntry, removeFolder, updateEntry, updateFolder, withInside, writeFolders, writeShelf,
  type BoardEntry, type FolderEntry, type SortBy,
} from './boards';
import { loadShelf, watchPreviews, renameBoard } from './docs';
import { STARTER_VERSION } from './templates';
import { openBoardFile } from '../collab/boardFile';
import { boardIdIn, bringsFiles } from '../labs/boardImport';
import { labOn, useLabs } from '../labs/labs';
import { useShelfTouchDrag } from './useShelfTouchDrag';
import { useShelfSelection } from '../labs/useShelfSelection';
import { personalApp } from '../labs/desktop';
import { moveToTrash, restoreTrash, purgeTrash, queueTrashDrop, type TrashContents } from '../labs/shelfTrash';
import { undoShelfMove, type ShelfMove } from '../labs/shelfMove';
import { restricted, tr as accessText } from '../labs/access';
import { WishlistPage } from '../labs/WishlistPage';
import { navigate } from '../route';
import './shelf.css';
import { ColumnItem, FolderToggle, ShelfColumns, ShelfViewSwitch, useFolderExpansion } from '../labs/ShelfColumns';
import { LOCATION_KEY, restoreColumnLocation, type ColumnLocation, type ColumnPreview } from '../labs/shelfLocation';

const HomeColorsPop = import.meta.env.DEV ? lazy(() => import('../labs/BoardColorsPop')) : null;

type Thing = { kind: 'board'; id: string } | { kind: 'folder'; id: string };

type Dialog =
  | { kind: 'add-starters' }
  | { kind: 'full-reset' }
  | { kind: 'empty-trash' }
  | { kind: 'new-board'; parent?: string | null }
  | { kind: 'folder'; folder?: FolderEntry; color: string; parent?: string | null }
  | { kind: 'rename'; board: BoardEntry }
  | { kind: 'color'; board: BoardEntry }
  | { kind: 'move'; what: Thing }
  | { kind: 'remove'; board: BoardEntry }
  | { kind: 'empty-folder'; folder: FolderEntry }
  | { kind: 'delete-folder'; folder: FolderEntry }
  | null;

interface Toast { text: string; undo?: () => void }

const VIEW_KEY = 'planx-shelf-columns';
const EXPANDED_KEY = 'planx-shelf-root-expanded';
const SORT_KEY = 'planx-shelf-sort';
const FAVORITES_KEY = 'planx-shelf-favorites';
const UNDO_MS = 6000;
const UNTITLED_FOLDER = 'Без названия';
const cardDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });

const folderFromUrl = () => new URLSearchParams(location.search).get('folder');
/** "Wishlist" (src/labs) is open: ?wishlist in the address. */
const trashFromUrl = () => labOn('shelfTrash') && new URLSearchParams(location.search).has('trash');
const wishFromUrl = () => labOn('wishlist') && new URLSearchParams(location.search).has('wishlist');

/**
 * The start page. Folders stand on shelves; inside a folder are its boards, as cards showing
 * everything on them, and the folders inside it. From here boards and folders are made, found, sorted,
 * renamed, moved (by the menu or by dragging onto a folder), starred and taken off the shelf.
 */
export function ShelfPage({ page, softMenu, onSoftMenu }: { page: HomePage | null; softMenu: boolean; onSoftMenu: () => void }) {
  const labs = useLabs();
  const [boards, setBoards] = useState<BoardEntry[] | null>(null);
  const [storedFolders, setFolders] = useState<FolderEntry[]>(readFolders);
  const [wish, setWish] = useState(wishFromUrl);
  const [trash, setTrash] = useState(trashFromUrl);
  const [pendingPurge, setPendingPurge] = useState<TrashContents | null>(null);
  const folders = storedFolders.filter(f => !!f.trashedAt === trash && !(trash && pendingPurge?.folderIds.has(f.id)));
  const [purging, setPurging] = useState(false);
  const [addingStarters, setAddingStarters] = useState(false);
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState(() => readText(FAVORITES_KEY) === '1');
  useEffect(() => writeText(FAVORITES_KEY, favorites ? '1' : null), [favorites]);
  const [sort, setSort] = useState<SortBy>(() => (SORTS.some((s) => s.id === readText(SORT_KEY)) ? readText(SORT_KEY) as SortBy : 'opened'));
  const [dialog, setDialog] = useState<Dialog>(null);
  useEscape(!!dialog, () => setDialog(null));
  const [menu, setMenu] = useState<string | null>(null);
  useEscape(!!menu, () => setMenu(null));
  const [toast, setToast] = useState<Toast | null>(null);
  // An open board in another tab or a recovered preview can change a tile's picture.
  const [, pictured] = useReducer((n: number) => n + 1, 0);
  const search = useRef<HTMLInputElement>(null);
  const [columnView, setColumnView] = useState(() => readText(VIEW_KEY) === '1');
  const [expanded, setExpanded] = useState(() => readText(EXPANDED_KEY) === '1');
  const canSwitch = labs.shelfColumns && !trash && !query.trim();
  const columns = canSwitch && columnView;
  const tree = columns && expanded;
  const expansion = useFolderExpansion(folders);
  const lastLocation = (requested: string | null) => {
    const saved = readJSON<ColumnLocation>(LOCATION_KEY);
    return restoreColumnLocation(saved, expanded, requested, storedFolders, saved?.preview?.kind === 'board' ? readShelf() ?? [] : []);
  };
  const [initial] = useState(() => columns && !page && !wish ? lastLocation(folderFromUrl()) : null);
  const [here, setHere] = useState(() => initial?.here ?? folderFromUrl());
  const [preview, setPreview] = useState<ColumnPreview | null>(() => initial?.preview ?? null);
  const previewId = preview?.kind === 'board' ? preview.id : null;
  const selectionScope = `${columns}|${expanded}|${here ?? ''}|${query}|${sort}|${page ?? ''}|${wish}|${trash}`;
  const shelfActive = !page && !wish && !dialog;
  const selection = useShelfSelection(shelfActive && labs.shelfSelection, selectionScope,
    shelfActive && labs.windowDrag && personalApp());

  const reread = () => { setBoards(readShelf() ?? []); setFolders(readFolders()); };

  useEffect(() => {
    let left = false;
    void loadShelf().then((list) => {
      if (left) return;
      setBoards(list);
      setFolders(readFolders());
    });
    // Another tab (a board open next to this page) changes the shelf: show it here too.
    const storage = (e: StorageEvent) => {
      if (e.key === 'planx-boards' || e.key === 'planx-folders') reread();
      else if (e.key?.startsWith('planx-thumb-')) pictured();
    };
    const back = () => {
      setPreview(null);
      setHere(folderFromUrl()); setWish(wishFromUrl()); setTrash(trashFromUrl()); setMenu(null); setDialog(null);
      document.querySelector('.shelf-page')?.scrollTo(0, 0);
    };
    window.addEventListener('planx:shelf', reread);
    const refreshView = () => {
      setFavorites(readText(FAVORITES_KEY) === '1');
      setSort((readText(SORT_KEY) || 'opened') as SortBy);
    };
    window.addEventListener('planx:shelf-view', refreshView);
    window.addEventListener('storage', storage);
    window.addEventListener('focus', reread);
    window.addEventListener('popstate', back);
    return () => {
      left = true;
      window.removeEventListener('planx:shelf', reread);
      window.removeEventListener('planx:shelf-view', refreshView);
      window.removeEventListener('storage', storage);
      window.removeEventListener('focus', reread);
      window.removeEventListener('popstate', back);
    };
  }, []);

  useEffect(() => writeText(SORT_KEY, sort), [sort]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? UNDO_MS : 2400);
    return () => clearTimeout(t);
  }, [toast]);

  const moves = useRef<ShelfMove[]>([]);
  const rememberMove = (move: ShelfMove) => {
    moves.current.push(move);
    if (moves.current.length > 100) moves.current.shift();
  };
  const undoMove = () => {
    const last = moves.current.at(-1);
    if (!last) return;
    const fs = readFolders(), bs = readShelf() ?? [];
    const result = undoShelfMove(last, fs, bs);
    if (result === 'limit') { folderLimit(); return; }
    moves.current.pop();
    if (!result) { setToast({ text: 'Расположение изменилось. Отменить перемещение не удалось.' }); return; }
    if (result.folders !== fs) writeFolders(result.folders);
    if (result.boards !== bs) writeShelf(result.boards);
    selection.clear(); setMenu(null); setToast(null);
  };

  // Leave native undo to search and text fields.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]');
      if (e.key === '/' && !typing && !dialog) { e.preventDefault(); search.current?.focus(); }
      if (typing || dialog || page || wish || trash || purging || e.defaultPrevented || e.isComposing) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ' && moves.current.length && !dragging.current.length) {
        e.preventDefault();
        if (!e.repeat) undoMove();
      }
    };
    const away = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('.tile-menu, .tile-more')) setMenu(null); };
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointerdown', away, true); };
  }, [dialog, page, wish, trash, purging]);

  const locale = useSyncExternalStore(subscribeLocale, currentLocale);
  useEffect(() => {
    if (offlineApp) return;
    const installed = readText('planx-templates');
    if (!installed?.startsWith(STARTER_VERSION) || installed === STARTER_VERSION + locale) return;
    void import('../labs/starterBoards').then(m => {
      if (currentLocale() === locale) m.localizeStarters(locale);
    }).catch(() => {
      // Leave the examples readable in their stored language when offline.
    });
  }, [locale]);
  const darkTheme = useDarkTheme();
  const [previewOpen, setPreviewOpen] = useState(false);
  const canPreview = labs.boardPreview && !page && !wish;
  useEffect(() => { if (!canPreview) setPreviewOpen(false); }, [canPreview]);
  // Give the first click priority while the loading screen fades, only on arrival.
  const previewStart = useRef(performance.now() + 1000);
  useEffect(() => {
    const root = selection.root.current;
    if (!root || !boards || page || wish || (columns && !previewId)) return;
    return watchPreviews(root, darkTheme, pictured, columns ? 0 : Math.max(0, previewStart.current - performance.now()));
  }, [boards, storedFolders, darkTheme, selectionScope, favorites, selection.root, page, wish, columns, previewId]);

  // A folder that's gone (deleted in another tab) leaves you at the top.
  const current = folders.find((f) => f.id === here) ?? null;
  const path = useMemo(() => pathTo(current?.id ?? null, folders), [current, folders]);
  useEffect(() => {
    const title = page ? PAGE_TITLES[page] : wish ? 'Фидбек' : trash ? 'Корзина' : current ? nameOf(current, UNTITLED_FOLDER) : 'Мои доски';
    document.title = `${current ? title : interfaceText(title)} · Plan`;
  }, [current, wish, page, trash, locale]);
  const shelfFolderUrl = (id: string | null) => trash ? `${location.pathname}?trash${id ? `&folder=${encodeURIComponent(id)}` : ''}` : folderUrl(id);
  const go = (id: string | null) => {
    setMenu(null);
    setQuery('');
    if (id) updateFolder(id, { opened: Date.now() });
    navigate(shelfFolderUrl(id));
    document.querySelector('.shelf-page')?.scrollTo(0, 0);
  };

  const all = (boards ?? []).filter(b => !!b.trashedAt === trash && !(trash && pendingPurge?.boardIds.has(b.id)));
  const where = (b: BoardEntry) => placeOf(b.folder, folders);
  const parentOf = (f: FolderEntry) => placeOf(f.parent, folders);
  const inside = (f: FolderEntry) => ({ own: all.filter((b) => b.folder === f.id), folders: folders.filter((x) => x.parent === f.id) });
  const boardTime = (b: BoardEntry, by: Exclude<SortBy, 'title'>) => b[by];
  const searching = query.trim() !== '';
  const levelFolders = folders.filter((f) => parentOf(f) === (current?.id ?? null));
  const shownFolders = (searching ? folders : levelFolders).filter((f) => fold(nameOf(f, UNTITLED_FOLDER)).includes(fold(query.trim())));
  const scopeBoards = current ? all.filter((b) => where(b) === current.id) : all;
  const homeList = !current && !trash;
  const favoritesOnly = homeList && favorites;
  const shownBoards = searching ? arrange(all, query, 'opened', boardTime)
    : arrange(favoritesOnly ? scopeBoards.filter(b => b.pinned) : scopeBoards, '', sort, boardTime);
  if (homeList && !favoritesOnly && !searching) {
    const welcome = all.find(b => b.starter?.key === 'welcome');
    const index = welcome ? shownBoards.indexOf(welcome) : -1;
    if (index > 0) shownBoards.unshift(...shownBoards.splice(index, 1));
  }
  const showFolderShelf = !trash || levelFolders.length > 0;
  const previewBoard = columns && previewId ? all.find(b => b.id === previewId &&
    (favoritesOnly ? b.pinned : tree || !where(b) || path.some(f => f.id === b.folder))) : undefined;
  const previewFolder = tree && preview?.kind === 'folder' ? folders.find(f => f.id === preview.id) : undefined;
  // An open level is already shown inline. Only closed levels on the way to
  // the selected file or folder need their own column, at any nesting depth.
  const branch = tree ? pathTo(previewFolder?.id ?? previewBoard?.folder ?? null, folders) : path;
  const locationData = columns && boards && !page && !wish ? JSON.stringify({
    tree, folder: current?.id ?? null, branch: branch.map(f => f.id),
    preview: previewBoard || previewFolder ? preview : null,
  } satisfies ColumnLocation) : null;
  useEffect(() => { if (locationData) writeText(LOCATION_KEY, locationData); }, [locationData]);
  const columnPath = !tree ? path : branch.filter(f => {
    if (expansion.isOpen(f)) return false;
    if (f.id !== previewFolder?.id) return true;
    return preview?.showContents && (folders.some(child => child.parent === f.id)
      || (favoritesOnly ? shownBoards : all).some(b => b.folder === f.id));
  });
  const toggleFolder = (folder: FolderEntry) => {
    if (expansion.isOpen(folder)) {
      if (branch.some(f => f.id === folder.id)) setPreview({ kind: 'folder', id: folder.id });
      selection.clear();
    }
    expansion.toggle(folder);
  };
  const folderLimit = () => setToast({ text: offlineApp
    ? 'На главной можно разместить не больше четырёх папок'
    : 'На главной можно разместить не больше пяти папок' });

  const placeName = (id: string | null) => (id ? nameOf(folders.find((f) => f.id === id) ?? { title: '' }, UNTITLED_FOLDER) : 'Мои доски');
  const pathText = (id: string | null) => ['Мои доски', ...pathTo(id, folders).map((f) => nameOf(f, UNTITLED_FOLDER))].join(' › ');

  const changeBoard = (id: string, patch: Partial<BoardEntry>) => { updateEntry(id, patch); reread(); };

  // Keep the current board list in view when a file arrives from the Finder.
  const [dropping, setDropping] = useState(false);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [droppedId, setDroppedId] = useState<string | null>(null);
  const dropOnShelf = !page && !wish && !trash;
  const dropFolder = (target: EventTarget) => {
    if (!dropOnShelf || !(target instanceof Element)) return null;
    if (columns) return target.closest<HTMLElement>('.sc-row[data-folder-id]')?.dataset.folderId ?? null;
    return homeList ? target.closest<HTMLElement>('.book[data-folder-id]')?.dataset.folderId ?? null : null;
  };
  useEffect(() => {
    if (!droppedId) return;
    const card = selection.root.current?.querySelector<HTMLElement>(`[data-shelf-item="board:${droppedId}"]`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest' });
  }, [droppedId, selection.root]);
  const showImported = (id: string) => {
    selection.clear();
    setMenu(null);
    setQuery('');
    if (favoritesOnly) setFavorites(false);
    setDroppedId(id);
  };
  const loadFile = async (f: File, folder: string | null = current?.id ?? null, onImported?: (id: string) => void) => {
    setDialog(null);
    const why = await openBoardFile(f, folder, onImported);
    if (why) setToast({ text: why });
  };
  const dropZone = !trash && labOn('boardImport') ? {
    onDragOver: (e: React.DragEvent) => {
      if (!bringsFiles(e)) return;
      e.preventDefault();
      setDropping(true);
      setDropOn(dropFolder(e.target));
    },
    onDragLeave: (e: React.DragEvent) => {
      if (dropping && !e.currentTarget.contains(e.relatedTarget as Node)) { setDropping(false); setDropOn(null); }
    },
    onDrop: (e: React.DragEvent) => {
      if (!bringsFiles(e)) return;
      e.preventDefault();
      setDropping(false);
      setDropOn(null);
      const f = [...e.dataTransfer.files].find((x) => x.name.toLowerCase().endsWith('.plnt'));
      if (!f) { setToast({ text: 'Это не файл доски Plan (.plnt)' }); return; }
      if (dropOnShelf) {
        const to = dropFolder(e.target) ?? current?.id ?? null;
        void loadFile(f, to, id => {
          if (columns && to !== (current?.id ?? null)) go(to);
          showImported(id);
        });
      }
      else void loadFile(f);
    },
  } : {};

  // Keep the clicked column as the destination while the pointer moves into the dialog.
  const createIn = (dialog?.kind === 'new-board' || dialog?.kind === 'folder') && dialog.parent !== undefined
    ? folders.find(f => f.id === dialog.parent) ?? null : current;
  const createBoard = (title: string) => {
    if (restricted('create')) { setToast({ text: accessText('Создание досок приостановлено','Creating boards is paused') }); return; }
    const id = newBoardId();
    updateEntry(id, { title, folder: createIn?.id ?? null });
    navigate(`${boardUrl(id)}${title ? `&title=${encodeURIComponent(title)}` : ''}`);
  };

  const copyLink = async (b: BoardEntry) => {
    const url = `${location.origin}${boardUrl(b.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setToast({ text: 'Ссылка на доску скопирована' });
    } catch {
      setToast({ text: url });
    }
  };

  const restore = (items: Thing[] | TrashContents) => {
    if (!restoreTrash(items)) { folderLimit(); return; }
    selection.clear(); setMenu(null); reread(); setToast({ text: 'Восстановлено' });
  };
  const trashItems = (items: Thing[] | { emptyFolder: string }) => {
    moves.current = [];
    const moved = moveToTrash(items);
    selection.clear(); setMenu(null); reread();
    setToast({ text: 'Перемещено в корзину', undo: () => restore(Array.isArray(items) ? items : moved) });
  };
  const deleteForever = async (items: Thing[] | TrashContents | 'all') => {
    if (purging || (Array.isArray(items) && !items.length)) return;
    const deferred = items === pendingPurge;
    if (items === 'all') setPendingPurge(null);
    setPurging(true);
    if (!deferred) setMenu(null);
    try {
      await purgeTrash(items, () => setToast({ text: 'Закройте вкладки с удаляемыми досками — затем удаление завершится' }));
      reread();
      if (!deferred) {
        selection.clear();
        setToast({ text: items === 'all' ? 'Корзина очищена' : 'Местная копия удалена навсегда' });
      }
    } catch {
      reread(); setToast({ text: 'Не удалось завершить удаление. Оставшиеся объекты сохранены в корзине' });
    } finally {
      if (deferred) setPendingPurge(null);
      setPurging(false);
    }
  };
  // Only the view hides dropped items. Until the timeout, undo needs no data recovery.
  useEffect(() => {
    if (!pendingPurge || purging) return;
    const timer = setTimeout(() => void deleteForever(pendingPurge), UNDO_MS);
    return () => clearTimeout(timer);
  }, [pendingPurge, purging]);
  const canCancelPurge = pendingPurge && !purging;
  const notice: Toast | null = canCancelPurge
    ? { text: 'Удаление навсегда через 6 секунд', undo: () => setPendingPurge(null) }
    : toast;

  const removeBoard = (b: BoardEntry) => {
    if (labs.shelfTrash) { trashItems([{ kind: 'board', id: b.id }]); return; }
    const before = readShelf() ?? [];
    removeEntry(b.id);
    reread();
    setToast({ text: `«${nameOf(b)}» убрана с полки`, undo: () => { writeShelf(before); reread(); setToast(null); } });
  };

  const deleteFolder = (f: FolderEntry) => {
    if (labs.shelfTrash) { trashItems([{ kind: 'folder', id: f.id }]); return; }
    const beforeBoards = readShelf() ?? [], beforeFolders = readFolders();
    removeFolder(f.id);
    reread();
    setToast({ text: `Папка «${nameOf(f, UNTITLED_FOLDER)}» удалена`, undo: () => { writeShelf(beforeBoards); writeFolders(beforeFolders); reread(); setToast(null); } });
  };

  // Move the selected roots together; their descendants travel inside them, not beside them.
  const dragging = useRef<Thing[]>([]);
  const [dragKeys, setDragKeys] = useState<Set<string>>(new Set());
  const dragImage = useRef<HTMLElement | null>(null);
  // `undefined`: no insertion target; `null`: after the last folder; string: before that folder.
  const [reorderBefore, setReorderBefore] = useState<string | null | undefined>(undefined);
  useEffect(() => () => dragImage.current?.remove(), []);
  const canDrop = (to: string | null) => {
    const items = dragging.current;
    if (trash || purging || !items.length || (to && !folders.some((f) => f.id === to))) return false;
    if (items.some((d) => d.kind === 'folder' && to && withInside(d.id, folders).has(to))) return false;
    return items.some((d) => d.kind === 'folder'
      ? folders.some((f) => f.id === d.id && parentOf(f) !== to)
      : all.some((b) => b.id === d.id && where(b) !== to));
  };
  const moveGroup = (items: Thing[], to: string | null) => {
    const fs = readFolders(), bs = readShelf() ?? [], active = fs.filter(f => !f.trashedAt);
    if (to && !active.some((f) => f.id === to)) return;
    if (items.some((d) => d.kind === 'folder' && to && withInside(d.id, fs).has(to))) return;
    const folderIds = new Set(items.filter((d) => d.kind === 'folder').map((d) => d.id));
    const boardIds = new Set(items.filter((d) => d.kind === 'board').map((d) => d.id));
    // Re-read before committing so a change in another tab is not overwritten.
    const carried = (parent: string | null | undefined) => pathTo(placeOf(parent, fs), fs).some((f) => folderIds.has(f.id));
    const move: ShelfMove = { to, folders: new Map(), boards: new Map() };
    const nextFolders = fs.map((f) => {
      if (f.trashedAt || !folderIds.has(f.id) || carried(f.parent)) return f;
      const from = placeOf(f.parent, active);
      if (from === to) return f;
      move.folders.set(f.id, from);
      return { ...f, parent: to };
    });
    const nextBoards = bs.map((b) => {
      if (b.trashedAt || !boardIds.has(b.id) || carried(b.folder)) return b;
      const from = placeOf(b.folder, active);
      if (from === to) return b;
      move.boards.set(b.id, from);
      return { ...b, folder: to };
    });
    if (!move.folders.size && !move.boards.size) return;
    if (to === null && move.folders.size && rootFolderCount(nextFolders) > MAX_ROOT_FOLDERS) {
      folderLimit(); return;
    }
    if (move.folders.size) writeFolders(nextFolders);
    if (move.boards.size) writeShelf(nextBoards);
    rememberMove(move);
    selection.clear();
    setToast({ text: `Перемещено в «${placeName(to)}»`, undo: undoMove });
  };
  const dragParent = () => {
    const first = dragging.current[0];
    const folder = columns && first?.kind === 'folder' && folders.find(f => f.id === first.id);
    return folder ? parentOf(folder) : current?.id ?? null;
  };
  const canReorderFolders = () => {
    const parent = dragParent(), items = dragging.current;
    return !trash && !searching && items.length > 0 && items.every((d) => d.kind === 'folder'
      && folders.some((f) => f.id === d.id && parentOf(f) === parent));
  };
  const reorderFolders = (before: string | null) => {
    if (!canReorderFolders()) return;
    const fs = readFolders(), active = fs.filter((f) => !f.trashedAt), parent = dragParent();
    const level = active.filter((f) => placeOf(f.parent, active) === parent);
    const movedIds = new Set(dragging.current.map((d) => d.id));
    const moved = level.filter((f) => movedIds.has(f.id));
    const rest = level.filter((f) => !movedIds.has(f.id));
    const rawAt = before ? level.findIndex((f) => f.id === before) : level.length;
    const anchor = level.slice(Math.max(0, rawAt)).find((f) => !movedIds.has(f.id))?.id;
    const at = anchor ? rest.findIndex((f) => f.id === anchor) : rest.length;
    const ordered = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
    if (ordered.every((f, i) => f.id === level[i]?.id)) return;
    rememberMove({ parent, before: level.map(f => f.id), after: ordered.map(f => f.id) });
    setToast(null);
    const levelIds = new Set(level.map((f) => f.id));
    let index = 0;
    writeFolders(fs.map((f) => levelIds.has(f.id) ? ordered[index++] : f));
    reread();
  };
  const endDrag = () => {
    dragging.current = []; setDragKeys(new Set()); setDropOn(null); setReorderBefore(undefined);
    dragImage.current?.remove(); dragImage.current = null;
    selection.afterDrag();
  };
  const lift = (source: HTMLElement) => {
    const keys = new Set(selection.take(source.dataset.shelfItem!));
    const items: Thing[] = [
      ...folders.filter((f) => keys.has(`folder:${f.id}`)).map((f): Thing => ({ kind: 'folder', id: f.id })),
      ...all.filter((b) => keys.has(`board:${b.id}`)).map((b): Thing => ({ kind: 'board', id: b.id })),
    ];
    const selectedFolders = new Set(items.filter((d) => d.kind === 'folder').map((d) => d.id));
    dragging.current = items.filter((d) => {
      const parent = d.kind === 'folder' ? folders.find((f) => f.id === d.id)?.parent : all.find((b) => b.id === d.id)?.folder;
      return !pathTo(placeOf(parent, folders), folders).some((f) => selectedFolders.has(f.id));
    });
    // The cursor carries an opaque copy while every source remains on its shelf at 50%.
    const preview = document.createElement('div');
    preview.className = 'shelf-drag-preview';
    const copy = source.cloneNode(true) as HTMLElement;
    copy.removeAttribute('data-shelf-item'); copy.removeAttribute('href');
    preview.append(copy);
    if (items.length > 1) {
      const count = document.createElement('span'); count.className = 'shelf-drag-count'; count.textContent = String(items.length); preview.append(count);
    }
    selection.root.current?.append(preview);
    dragImage.current = preview;
    setDragKeys(keys); setMenu(null);
    return preview;
  };
  const dragFrom = (what: Thing) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLAnchorElement>) => {
      if (!e.currentTarget.draggable) { e.preventDefault(); return; }
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', what.id);
      e.dataTransfer.setDragImage(lift(e.currentTarget), 35, columns ? 14 : 35);
    },
    onDragEnd: endDrag,
  });

  // The same destinations, validation and move operations for a mouse and a finger.
  const target = (el: HTMLElement | null, drop: boolean) => {
    const kind = el?.dataset.shelfDrop, id = el?.dataset.folderId || null;
    const into = (kind === 'into' || kind === 'column') && canDrop(id);
    const reorder = kind === 'before' && canReorderFolders();
    const bin = kind === 'bin' && (trash || labs.shelfTrash) && !purging && dragging.current.length > 0;
    if (drop) {
      if (into) moveGroup(dragging.current, id);
      if (reorder) reorderFolders(id);
      if (bin) {
        const items = [...dragging.current];
        if (trash) {
          selection.clear(); setToast(null);
          setPendingPurge(queueTrashDrop(items, pendingPurge));
        } else trashItems(items);
      }
    } else {
      const folderTarget = kind === 'column' ? `column:${id ?? ''}` : id ?? 'top';
      setDropOn(into ? folderTarget : bin ? 'trash-target' : null);
      setReorderBefore(reorder ? id : undefined);
    }
    return into || reorder || bin;
  };
  useShelfTouchDrag(selection.root, selectionScope, { lift, target, end: endDrag });
  const destination = (kind: 'into' | 'column' | 'before' | 'bin', id?: string | null) => ({
    'data-shelf-drop': kind,
    'data-folder-id': id ?? undefined,
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (!dragging.current.length) return;
      e.stopPropagation();
      if (target(e.currentTarget, false)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
    },
    onDragLeave: (e: React.DragEvent<HTMLElement>) => {
      if (!dragging.current.length || (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) return;
      target(null, false);
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      if (!dragging.current.length) return;
      e.preventDefault(); e.stopPropagation();
      target(e.currentTarget, true);
      endDrag();
    },
  });
  const reorderZone = (before: string | null, side: 'before' | 'after') => (
    <span className={`folder-reorder-zone ${side} ${reorderBefore === before ? 'active' : ''}`} aria-hidden="true"
      {...destination('before', before)} />
  );
  const reorderingFolders = dragKeys.size > 0 && canReorderFolders();

  const moreButton = (key: string) => columns ? null : (
    <button className={`tile-more ${menu === key ? 'on' : ''}`} aria-label="Действия" aria-expanded={menu === key}
      onClick={(e) => { e.preventDefault(); setMenu(menu === key ? null : key); }}>
      {key.startsWith('folder:') ? <img className="folder-more-icon" src={folderMoreIcon} alt="" /> : <span className="tile-more-icon" aria-hidden="true" />}
    </button>
  );

  const folderTile = (f: FolderEntry, index: number, siblings: FolderEntry[]) => {
    const key = `folder:${f.id}`, inner = inside(f);
    const color = dialog?.kind === 'folder' && dialog.folder?.id === f.id ? dialog.color : f.color;
    const reorderHere = reorderingFolders && (!columns || parentOf(f) === dragParent());
    const active = columns && (previewFolder?.id === f.id || columnPath.some(x => x.id === f.id));
    const choose = () => tree ? setPreview({ kind: 'folder', id: f.id, showContents: true }) : go(f.id);
    const previewBoards = !columns && !inner.own.length && inner.folders.length ? boardsInside(f.id, all, folders) : inner.own;
    const covers = columns ? [] : arrange(previewBoards, '', 'edited', boardTime).slice(0, 3);
    const sheets = covers.map(b => readThumb(b.id, false));
    const previewIds = covers.filter(b => b.items).map(b => b.id).join(' ');
    const parts = [
      inner.own.length ? `${inner.own.length} ${plural(inner.own.length, 'доска', 'доски', 'досок')}` : '',
      inner.folders.length ? `${inner.folders.length} ${plural(inner.folders.length, 'папка', 'папки', 'папок')}` : '',
    ].filter(Boolean);
    return (
      <div className={`${columns ? 'sc-row' : 'book'} ${dropOn === f.id ? 'drop' : ''} ${selection.selected.has(key) ? 'selected' : ''} ${dragKeys.has(key) ? 'is-dragging' : ''}`} key={key} {...destination('into', f.id)}>
        {reorderHere && reorderZone(f.id, 'before')}
        {reorderHere && index === siblings.length - 1 && reorderZone(null, 'after')}
        <a className={columns ? 'sc-link' : 'book-cover'} aria-current={active ? 'location' : undefined}
          data-shelf-item={key} data-preview-ids={previewIds || undefined} href={shelfFolderUrl(f.id)} title={columns ? undefined : parts.map(part => interfaceText(part)).join(', ') || interfaceText('пустая')} {...dragFrom({ kind: 'folder', id: f.id })}
          onClick={(e) => { if (selection.itemClick(key, e)) return; if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); choose(); } }}
          onDoubleClick={(e) => { if (selection.selected.has(key) && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); choose(); } }}>
          {columns ? <ColumnItem folder tree={tree} title={nameOf(f)} time={f.created} />
            : <Folder color={color} sheets={sheets} title={nameOf(f, UNTITLED_FOLDER)} count={inner.own.length + inner.folders.length} />}
        </a>
        {tree && <FolderToggle folder={f} open={expansion.isOpen(f)} onToggle={() => toggleFolder(f)} />}
        {searching && <div className="folder-location">{pathText(parentOf(f))}</div>}
        {moreButton(key)}
        {menu === key && (
          <div className="tile-menu" role="menu">
            {trash ? <>
              <button role="menuitem" onClick={() => go(f.id)}>Открыть</button>
              <button role="menuitem" disabled={purging} onClick={() => restore([{ kind: 'folder', id: f.id }])}>Восстановить</button>
              <button role="menuitem" className="danger" disabled={purging} onClick={() => void deleteForever([{ kind: 'folder', id: f.id }])}>Удалить навсегда</button>
            </> : <>
            <button role="menuitem" onClick={() => go(f.id)}>Открыть</button>
            <hr />
            <button role="menuitem" onClick={() => { setMenu(null); setDialog({ kind: 'folder', folder: f, color: folderColor(f.color) }); }}>Название и цвет…</button>
            <button role="menuitem" onClick={() => { setMenu(null); setDialog({ kind: 'move', what: { kind: 'folder', id: f.id } }); }}>Переместить…</button>
            <hr />
            {labs.shelfTrash && <button role="menuitem" className="empty-folder" disabled={!inner.own.length && !inner.folders.length}
              onClick={() => { setMenu(null); setDialog({ kind: 'empty-folder', folder: f }); }}>Очистить папку</button>}
            <button role="menuitem" className="danger" onClick={() => { setMenu(null); setDialog({ kind: 'delete-folder', folder: f }); }}>{labs.shelfTrash ? 'В корзину' : 'Удалить папку'}</button>
            </>}
          </div>
        )}
      </div>
    );
  };

  const boardTile = (b: BoardEntry) => {
    const itemKey = `board:${b.id}`, color = dialog?.kind === 'color' && dialog.board.id === b.id ? dialog.board.color : b.color;
    const favoriteLabel = b.pinned ? 'Убрать из избранного' : 'В избранное';
    const toggleFavorite = () => { setMenu(null); changeBoard(b.id, { pinned: !b.pinned }); };
    return (
      <div className={`${columns ? 'sc-row' : 'card'} ${selection.selected.has(itemKey) ? 'selected' : ''} ${dragKeys.has(itemKey) ? 'is-dragging' : ''}`} key={itemKey}>
        <a className={columns ? 'sc-link' : 'card-cover'} data-shelf-item={itemKey} data-preview-ids={!columns && b.items ? b.id : undefined}
          aria-current={previewBoard?.id === b.id || undefined}
          onClick={e => {
            if (trash) e.preventDefault();
            if (selection.itemClick(itemKey, e)) return;
            // Keep Enter and modified links native; a pointer click only previews the board.
            if (columns && e.detail > 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              setPreview({ kind: 'board', id: b.id });
            }
          }}
          data-imported={droppedId === b.id || undefined} onBlur={droppedId === b.id ? () => setDroppedId(null) : undefined}
          onDoubleClick={(e) => { if (!trash && (columns || selection.selected.has(itemKey)) && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); navigate(boardUrl(b.id)); } }} href={boardUrl(b.id)} {...dragFrom({ kind: 'board', id: b.id })}>
          {columns ? <ColumnItem color={pageColor(color)} title={nameOf(b)} time={b.edited || b.created || b.opened} /> : <>
            <PagePreview color={color} thumb={tileThumb(b.id, darkTheme)} />
            {trash && b.pinned && <span className="card-star" title="В избранном"><PanelIcon name="star" /></span>}
            <span className="book-name" onPointerOver={truncatedTitle}>{nameOf(b)}</span>
            <span className="book-meta">
              {searching ? pathText(where(b)) : <>
                {b.edited || b.created || b.opened ? `${cardDate.format(b.edited || b.created || b.opened)} · ` : ''}
                {`${b.items} ${plural(b.items, 'элемент', 'элемента', 'элементов')}`}
              </>}
          </span>
          </>}
        </a>
        {!trash && b.pinned && <button type="button" className={columns ? 'sc-star' : 'card-star'}
          aria-label={favoriteLabel} title={favoriteLabel} onClick={toggleFavorite}><PanelIcon name="star" /></button>}
        {moreButton(itemKey)}
        {menu === itemKey && (
          <div className="tile-menu" role="menu">
            {trash ? <>
              <button role="menuitem" disabled={purging} onClick={() => restore([{ kind: 'board', id: b.id }])}>Восстановить</button>
              <button role="menuitem" className="danger" disabled={purging} onClick={() => void deleteForever([{ kind: 'board', id: b.id }])}>Удалить навсегда</button>
            </> : <>
            <a role="menuitem" href={boardUrl(b.id)}>Открыть</a>
            {!offlineApp && <a role="menuitem" href={boardUrl(b.id)} target="_blank" rel="noreferrer" onClick={() => setMenu(null)}>Открыть в новой вкладке</a>}
            <hr />
            <button role="menuitem" onClick={() => { setMenu(null); setDialog({ kind: 'rename', board: b }); }}>Переименовать</button>
            <button role="menuitem" onClick={() => { setMenu(null); setDialog({ kind: 'color', board: b }); }}>Цвет уголка…</button>
            <button role="menuitem" onClick={() => { setMenu(null); setDialog({ kind: 'move', what: { kind: 'board', id: b.id } }); }}>Переместить…</button>
            <button role="menuitem" onClick={toggleFavorite}>{favoriteLabel}</button>
            {!offlineApp && <button role="menuitem" onClick={() => { setMenu(null); void copyLink(b); }}>Скопировать ссылку</button>}
            <hr />
            <button role="menuitem" className="danger" onClick={() => { setMenu(null); setDialog({ kind: 'remove', board: b }); }}>{labs.shelfTrash ? 'В корзину' : 'Убрать с полки'}</button>
            </>}
          </div>
        )}
      </div>
    );
  };

  const sortControl = <ShelfSort sort={sort} favorites={favoritesOnly}
    onFavorites={homeList ? () => setFavorites(!favorites) : undefined}
    onSort={(value) => { setSort(value); if (homeList) setFavorites(false); }} />;
  const newFolderTile = (
    <div className="book folder-placeholder" key="new-folder">
      <button className="book-cover" onClick={() => setDialog({ kind: 'folder', color: randomColor() })} aria-label="Новая папка" title="Новая папка"><FolderPlaceholder /></button>
    </div>
  );
  const placeholderAction = trash ? 'delete' : labs.shelfTrash && dragKeys.size ? 'trash' : undefined;
  const placeholderLabel = trash ? (dragKeys.size ? 'Удалить навсегда' : 'Очистить корзину') : placeholderAction ? 'В корзину' : 'Новая доска';
  const trashEmpty = trash && !all.length && !folders.length;
  const newBoardTile = (
    <div className={`card card-placeholder ${dropOn === 'trash-target' ? 'trash-target-over' : ''}`} key="new-board"
      {...destination('bin')}>
      <button className="card-cover card-new" disabled={purging || trashEmpty} onClick={() => {
        if (trash) setDialog({ kind: 'empty-trash' });
        else if (!placeholderAction) setDialog({ kind: 'new-board' });
      }} aria-label={placeholderLabel} title={placeholderLabel}>
        <PagePlaceholder action={placeholderAction} />
      </button>
    </div>
  );

  const addStarters = async () => {
    setAddingStarters(true);
    try {
      const { installStarters } = await import('../labs/starterBoards');
      if (restricted('create')) {
        setToast({ text: accessText('Создание досок приостановлено', 'Creating boards is paused') });
        return;
      }
      if (!installStarters(Date.now(), 'add')) throw Error('Storage unavailable');
      setQuery('');
      setFavorites(false);
      go(null);
    } catch {
      setToast({ text: 'Не удалось добавить доски. Проверьте подключение и свободное место в браузере.' });
    } finally {
      setDialog(null);
      setAddingStarters(false);
    }
  };

  return (
    <>
    {HomeColorsPop && previewOpen && canPreview && (
      <Suspense fallback={null}><HomeColorsPop shelf={selection.root} locale={locale} onClose={() => setPreviewOpen(false)} /></Suspense>
    )}
    <div ref={selection.root} data-offline={offlineApp || undefined} className={`shelf-page ${selection.marquee ? 'is-selecting' : ''}`} {...dropZone} {...selection.handlers}>
      {selection.marquee && <div className="shelf-marquee" aria-hidden="true" style={{ left: selection.marquee.x, top: selection.marquee.y, width: selection.marquee.width, height: selection.marquee.height }} />}
      {dropping && <div className="shelf-drop" aria-hidden="true"><span>{dropOnShelf ? 'Отпустите, чтобы добавить доску' : 'Отпустите, чтобы открыть доску'}</span></div>}
      <HomeHeader columns={columns && !page && !wish} onPreview={canPreview && darkTheme ? () => setPreviewOpen(true) : undefined}
        query={query} searchRef={search} onHome={() => navigate(location.pathname)} feedback={labs.wishlist} trashEnabled={labs.shelfTrash}
        onQuery={(value) => { setQuery(value); if (page || wish) navigate(location.pathname); }} />
      {page ? <HomePageView page={page} dark={darkTheme} onDark={toggleTheme} softMenu={softMenu} onSoftMenu={onSoftMenu}
        onFullReset={() => setDialog({ kind: 'full-reset' })} onAddStarters={() => setDialog({ kind: 'add-starters' })} />
        : wish ? <main className="shelf-main"><h1 className="home-page-title">Фидбек</h1><WishlistPage /></main>
        : <main className="shelf-main" aria-label="Мои доски">
          {searching ? <>
            <div className="shelf-section-head"><h1 className="shelf-title">Результаты поиска</h1></div>
            {boards !== null && !shownFolders.length && !shownBoards.length && <p className="shelf-none">{`Ничего не нашлось по «${query.trim()}»`}</p>}
            {shownFolders.length > 0 && <section><h2 className="shelf-title">Папки: {shownFolders.length}</h2><FolderShelf>{shownFolders.map(folderTile)}</FolderShelf></section>}
            {shownBoards.length > 0 && <section><h2 className="shelf-title">Доски: {shownBoards.length}</h2><div className="cards">{shownBoards.map(boardTile)}</div></section>}
            {placeholderAction && <section><div className="cards">{newBoardTile}</div></section>}
          </> : <>
            <section>
              <div className={canSwitch ? 'shelf-view-head' : undefined}>
                <nav className="crumbs" aria-label="Путь к папке">
                  <a href={shelfFolderUrl(null)} className={dropOn === 'top' ? 'drop' : ''} onClick={(e) => { e.preventDefault(); go(null); }} {...destination('into', null)}>{trash ? 'Корзина' : 'Папки'}</a>
                  {path.map((f, i) => <span key={f.id}>
                    <img src={arrowIcon} alt="" />
                    {i === path.length - 1 ? <b aria-current="page">{nameOf(f, UNTITLED_FOLDER)}</b>
                      : <a href={shelfFolderUrl(f.id)} className={dropOn === f.id ? 'drop' : ''} onClick={(e) => { e.preventDefault(); go(f.id); }} {...destination('into', f.id)}>{nameOf(f, UNTITLED_FOLDER)}</a>}
                  </span>)}
                </nav>
                {columns && sortControl}
                {canSwitch && <ShelfViewSwitch columns={columns} onChange={value => {
                  if (value) {
                    const restored = lastLocation(here);
                    setHere(restored.here);
                    setPreview(restored.preview);
                  }
                  setColumnView(value);
                  writeText(VIEW_KEY, value ? '1' : null);
                }} />}
              </div>
              {columns ? <ShelfColumns path={columnPath} folders={folders} menu={menu} onMenu={setMenu} loaded={boards !== null}
                preview={previewBoard} previewFolder={previewFolder} dark={darkTheme} isOpen={expansion.isOpen}
                expanded={expanded} onExpand={value => {
                  setExpanded(value);
                  writeText(EXPANDED_KEY, value ? '1' : null);
                  setPreview(null);
                }}
                columnDrop={id => ({ ...destination('column', id), 'data-drop-active': dropOn === `column:${id ?? ''}` || undefined })}
                boards={favoritesOnly ? (tree ? shownBoards : shownBoards.map(b => ({ ...b, folder: null }))) : arrange(all, '', sort, boardTime)}
                folderRow={folderTile} boardRow={boardTile}
                status={<>
                  {favoritesOnly && boards && !shownBoards.length && <p className="sc-empty">Здесь пока нет досок. В меню доски выберите «В избранное».</p>}
                  {!boards && <p role="status">Загружаем доски…</p>}
                </>}
                actions={level => <>
                  {(level || rootFolderCount(folders) < MAX_ROOT_FOLDERS) && <button onClick={() => setDialog({ kind: 'folder', color: randomColor(), parent: level?.id ?? null })}>
                    <PanelIcon name="plus" className="sc-plus" />Папка</button>}
                  <button {...destination('bin')} className={dropOn === 'trash-target' ? 'drop' : undefined}
                    onClick={() => { if (!placeholderAction) setDialog({ kind: 'new-board', parent: level?.id ?? null }); }}>
                    {placeholderAction ? <PanelIcon name="trashcan" /> : <PanelIcon name="plus" className="sc-plus" />}
                    {placeholderAction ? placeholderLabel : 'Доска'}</button>
                </>} /> : showFolderShelf && <FolderShelf>{shownFolders.map(folderTile)}{!trash && (current || shownFolders.length < MAX_ROOT_FOLDERS) && newFolderTile}</FolderShelf>}
            </section>
            {!columns && <section className="shelf-all-boards">
              {sortControl}
              {favoritesOnly && boards !== null && !shownBoards.length &&
                <p className="shelf-none">Здесь пока нет досок. В меню доски выберите «В избранное».</p>}
              {boards === null ? <p className="shelf-none" role="status">Загружаем доски…</p>
                : <div className="cards">{shownBoards.map(boardTile)}{newBoardTile}</div>}
            </section>}
          </>}
        </main>}

      {dialog?.kind === 'new-board' && <NameDialog heading={createIn ? `Доска в «${nameOf(createIn, UNTITLED_FOLDER)}»` : 'Доска'}
        placeholder="Название, например «Работа»" action="Создать" onClose={() => setDialog(null)} onSave={createBoard}
        more={labOn('boardImport') ? <FromElsewhere onFile={(f) => void loadFile(f, createIn?.id ?? null)} /> : undefined} />}
      {dialog?.kind === 'folder' && <FolderDialog folder={dialog.folder} color={dialog.color}
        onColor={color => setDialog({ ...dialog, color })} inside={dialog.folder ? undefined : createIn} onClose={() => setDialog(null)} onSave={(title, color) => {
        if (dialog.folder) {
          const renamed = title !== nameOf(dialog.folder, '');
          updateFolder(dialog.folder.id, renamed ? { title, color, defaultTitle: undefined } : { color });
        }
        else {
          const fs = readFolders(), parent = createIn?.id ?? null;
          if (parent === null && rootFolderCount(fs) >= MAX_ROOT_FOLDERS) {
            reread(); setDialog(null); folderLimit(); return;
          }
          addFolder(newBoardId(), { title, color, parent });
        }
        reread();
        setDialog(null);
      }} />}
      {dialog?.kind === 'rename' && <NameDialog heading="Переименовать доску" initial={nameOf(dialog.board, '')} placeholder="Без названия" action="Сохранить"
        onClose={() => setDialog(null)} onSave={(title) => {
          setDialog(null);
          if (title === nameOf(dialog.board, '')) return;
          void renameBoard(dialog.board.id, title).catch(() => setToast({ text: 'Не удалось переименовать доску' }));
        }} />}
      {dialog?.kind === 'color' && <Modal className="corner-dialog" label="Цвет уголка доски" onClose={() => setDialog(null)}>
        <h3>Цвет уголка доски</h3>
        <ColorChoices choices={PAGE_COLORS.map(([id, color]) => ({ color, name: PAGE_COLOR_NAMES[id] }))} value={pageColor(dialog.board.color)}
          label="Цвет уголка" onChange={(color) => { changeBoard(dialog.board.id, { color }); setDialog({ ...dialog, board: { ...dialog.board, color } }); }} />
        <div className="row"><button className="btn primary" onClick={() => setDialog(null)}>Готово</button></div>
      </Modal>}
      {dialog?.kind === 'move' && <MoveDialog what={dialog.what} folders={folders}
        from={dialog.what.kind === 'board' ? where(all.find((b) => b.id === dialog.what.id)!) : parentOf(folders.find((f) => f.id === dialog.what.id)!)}
        onClose={() => setDialog(null)} onMove={(to) => { moveGroup([dialog.what], to); setDialog(null); }} />}
      {dialog?.kind === 'add-starters' && (
        <Modal label="Стартовые доски" onClose={() => setDialog(null)}>
          <h3>Добавить стартовые доски?</h3>
          <p>На главной появятся десять новых досок на русском языке. Ваши доски останутся без изменений.</p>
          <div className="row">
            <button autoFocus className="btn" disabled={addingStarters} onClick={() => setDialog(null)}>Отмена</button>
            <button className="btn primary" disabled={addingStarters} onClick={addStarters}>
              {addingStarters ? 'Добавляем доски…' : 'Добавить десять досок'}
            </button>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'empty-trash' && (
        <Modal label="Очистить корзину" onClose={() => setDialog(null)}>
          <h3>Очистить корзину?</h3>
          <p>{popupText('Все доски и папки в корзине будут навсегда удалены с этого устройства. Отменить это действие невозможно.')}</p>
          <div className="row">
            <button autoFocus className="btn" onClick={() => setDialog(null)}>Отмена</button>
            <button className="btn primary danger" disabled={purging || trashEmpty} onClick={() => {
              setDialog(null);
              if (current || searching) { setQuery(''); navigate(shelfFolderUrl(null), true); }
              void deleteForever('all');
            }}>Удалить навсегда</button>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'full-reset' && (
        <Modal label="Полный сброс" onClose={() => setDialog(null)}>
          <h3>Полный сброс</h3>
          <p>{popupText('Все файлы и папки будут удалены, а настройки вернутся к исходным значениям. Восстановить данные будет невозможно.')}</p>
          <div className="row">
            <button autoFocus className="btn" onClick={() => setDialog(null)}>Отмена</button>
            <button className="btn primary danger" onClick={requestFullReset}>Удалить все</button>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'remove' && (
        <Modal label="Убрать доску с полки" onClose={() => setDialog(null)}>
          <h3>{popupText(`Убрать «${nameOf(dialog.board)}» с полки?`)}</h3>
          <p>{popupText(labs.shelfTrash ? 'Доска переместится в корзину. Оттуда её можно восстановить.' : 'Доска пропадёт из списка, но не удалится: по ссылке её можно открыть снова, и она вернётся на полку.')}</p>
          <div className="row">
            <button className="btn" onClick={() => setDialog(null)}>Отмена</button>
            <button className="btn primary danger" onClick={() => { removeBoard(dialog.board); setDialog(null); }}>Убрать</button>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'empty-folder' && (
        <Modal label="Очистить папку" onClose={() => setDialog(null)}>
          <h3>{`Очистить папку «${nameOf(dialog.folder, UNTITLED_FOLDER)}»?`}</h3>
          <p>{popupText('Все доски и вложенные папки переместятся в корзину. Сама папка останется на месте.')}</p>
          <div className="row">
            <button autoFocus className="btn" onClick={() => setDialog(null)}>Отмена</button>
            <button className="btn primary danger" onClick={() => {
              setDialog(null);
              trashItems({ emptyFolder: dialog.folder.id });
            }}>В корзину</button>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'delete-folder' && (
        <Modal label="Удалить папку" onClose={() => setDialog(null)}>
          <h3>{`Удалить папку «${nameOf(dialog.folder, UNTITLED_FOLDER)}»?`}</h3>
          <p>{labs.shelfTrash ? popupText('Папка вместе с содержимым переместится в корзину. Оттуда её можно восстановить.') : <>{popupText('Доски и папки из неё не удалятся, а переедут в «')}{placeName(parentOf(dialog.folder))}».</>}</p>
          <div className="row">
            <button className="btn" onClick={() => setDialog(null)}>Отмена</button>
            <button className="btn primary danger" onClick={() => { const f = dialog.folder; setDialog(null); if (here === f.id) go(parentOf(f)); deleteFolder(f); }}>Удалить</button>
          </div>
        </Modal>
      )}

      {notice && (
        <div className="pop toast shelf-toast" role="status">
          {notice.text}
          {notice.undo && <button className="toast-undo" onClick={notice.undo}>
            {locale === 'en' ? 'Undo' : canCancelPurge ? 'Отменить' : 'Вернуть'}
          </button>}
        </div>
      )}
    </div>
    </>
  );
}

function Modal({ label, onClose, children, className = '' }: { label: string; onClose: () => void; children: React.ReactNode; className?: string }) {
  return (
    <div className="shelf-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`shelf-dialog ${className}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

function NameDialog({ heading, initial = '', placeholder, action, onClose, onSave, more }:
  { heading: string; initial?: string; placeholder: string; action: string; onClose: () => void; onSave: (title: string) => void; more?: React.ReactNode }) {
  const [title, setTitle] = useState(initial);
  return (
    <Modal label={heading} onClose={onClose} className="name-dialog">
      <form onSubmit={(e) => { e.preventDefault(); onSave(title.trim()); }}>
        <h3>{heading}</h3>
        <input className="shelf-input" autoFocus placeholder={placeholder} aria-label="Название" maxLength={30}
          value={title} onChange={(e) => setTitle(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
        <div className="row">
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn primary">{action}</button>
        </div>
      </form>
      {more}
    </Modal>
  );
}

/** Under the new board's name ("Доски извне", src/labs): a board from a file, or by the address of
 *  one shared with you. */
function FromElsewhere({ onFile }: { onFile: (f: File) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(false);
  const [address, setAddress] = useState('');
  const id = boardIdIn(address);
  return (
    <div className="from-elsewhere">
      <div className="from-line"><span>или</span></div>
      {!pasting ? (
        <div className="row from-row">
          <button type="button" className="btn" onClick={() => file.current?.click()}>Загрузить доску из файла</button>
          {!offlineApp && <button type="button" className="btn" onClick={() => setPasting(true)}>Вставить адрес доски</button>}
        </div>
      ) : (
        <form className="from-address" onSubmit={(e) => { e.preventDefault(); if (id) navigate(boardUrl(id)); }}>
          <input className="shelf-input" autoFocus placeholder="Адрес доски, которой поделились" aria-label="Адрес доски"
            value={address} onChange={(e) => setAddress(e.target.value)} />
          {address.trim() && !id && <p className="from-hint">{popupText('Не похоже на адрес доски Plan')}</p>}
          <div className="row">
            <button type="button" className="btn" onClick={() => setPasting(false)}>Назад</button>
            <button type="submit" className="btn primary" disabled={!id}>Открыть</button>
          </div>
        </form>
      )}
      <input ref={file} type="file" accept=".plnt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
    </div>
  );
}

/** A new folder, or a folder's name and colour, next to the folder as it'll look. */
function FolderDialog({ folder, inside, color, onColor, onClose, onSave }: {
  folder?: FolderEntry; inside?: FolderEntry | null; color: string; onColor: (color: string) => void;
  onClose: () => void; onSave: (title: string, color: string) => void;
}) {
  const [title, setTitle] = useState(folder ? nameOf(folder, '') : '');
  const heading = folder ? 'Папка' : inside ? `Новая папка в «${nameOf(inside, UNTITLED_FOLDER)}»` : 'Новая папка';
  return (
    <Modal label={heading} onClose={onClose} className="folder-dialog">
      <form onSubmit={(e) => { e.preventDefault(); onSave(title.trim(), color); }}>
        <h3>{heading}</h3>
        <input className="shelf-input" autoFocus placeholder="Название, например «Работа»" aria-label="Название папки" maxLength={30}
          value={title} onChange={(e) => setTitle(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
        <div className="folder-edit">
          <div className="folder-preview"><Folder color={color} sheets={[]} title={title.trim() || 'Пустая'} /></div>
          <div className="folder-fields">
            <div className="cover-label">Цвет</div>
            <ColorChoices choices={FOLDER_COLORS} value={color} onChange={onColor} />
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={onClose}>Отмена</button>
            <button type="submit" className="btn primary">{folder ? 'Сохранить' : 'Создать'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/** Where to move a board or folder: the folders as a tree, with the top of the shelf first. */
function MoveDialog({ what, folders, from, onClose, onMove }:
  { what: Thing; folders: FolderEntry[]; from: string | null; onClose: () => void; onMove: (to: string | null) => void }) {
  const barred = what.kind === 'folder' ? withInside(what.id, folders) : new Set<string>();
  const rows: { f: FolderEntry; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of folders.filter((x) => placeOf(x.parent, folders) === parent)) {
      rows.push({ f, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 1);
  return (
    <Modal label="Переместить" onClose={onClose}>
      <h3>{what.kind === 'folder' ? 'Переместить папку' : 'Переместить доску'}</h3>
      <div className="move-list">
        <button className="move-row" disabled={from === null} onClick={() => onMove(null)}>Мои доски (верхняя полка)</button>
        {rows.map(({ f, depth }) => (
          <button key={f.id} className="move-row" style={{ paddingLeft: 12 + depth * 18 }} disabled={barred.has(f.id) || from === f.id} onClick={() => onMove(f.id)}>
            <i className="crumb-dot" style={{ background: folderColor(f.color) }} />{nameOf(f, UNTITLED_FOLDER)}
          </button>
        ))}
        {!rows.length && <p className="move-none">{popupText('Папок пока нет: создайте папку, и сюда можно будет перемещать.')}</p>}
      </div>
      <div className="row"><button className="btn" onClick={onClose}>Отмена</button></div>
    </Modal>
  );
}
