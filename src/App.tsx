import { useEscape } from './ui/useEscape';
import { offlineApp } from './offline';
import {personalApp} from './labs/desktop';
import {contextId,useConversations} from './ai/conversations';
import { popupText } from './ui/popupText';
import { device } from './device';
import { toggleTheme, useDarkTheme } from './labs/theme';
import { getProvider, type ProviderInfo } from './ai/session';
import { lazy, Suspense } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Board } from './model/board';
import { Editor } from './editor/editor';
import { instanceBounds } from './canvas/geometry';
import { nicknameInitial, nicknameOnly } from './labs/nicknameProfile';
import { externalProfile } from './labs/profileSource';
import { ExternalAvatar } from './labs/ExternalAvatar';
import { Connection, newBoardId } from './collab/connection';
import { CursorReplies } from './collab/CursorReplies';
import { FormulaHost } from './labs/formula/FormulaHost';
import { Toolbar } from './ui/Toolbar';
import { IconPicker, type PickerTab } from './ui/IconPicker';
import { QuickCreate } from './labs/QuickCreate';
import { usePanelEntrance } from './ui/panels/entrance';
import { SelectionPanel } from './ui/SelectionPanel';
import { openParent } from './ui/Constraints';
import { usePanelPlace } from './labs/panelPlace';
import { TodoField, TodoHover } from './labs/TodoField';
import { todoRows } from './labs/todo';
import { TextEditor } from './ui/TextEditor';
import { TextPanel } from './ui/FormatPanel';
import { goToItem } from './labs/itemLink';
import { cellAnchor } from './ui/cellAnchor';
import { TaskKeepPop, TaskMenu, TaskPop, TaskTipBubble } from './ui/TaskPop';
import { noteBoard } from './shelf/Navigation';
import { navigate } from './route';
import { PanelIcon } from './ui/PanelIcon';
import { asOne, tableTextStyle } from './labs/multi';
import { DockButton, useDock } from './ui/panels/dock';
import { Minimap, placeMinimap } from './ui/Minimap';
import { AudioRecorder } from './ui/AudioRecorder';
import { catFor, emojiUrl } from './emoji/emoji';
import { checkFiles, restricted, useAccess, tr as accessText } from './labs/access';
import { MAX_DOC_MB, readFiles } from './labs/docx';
import { importPptx, isPptx } from './labs/pptx';
import { codeFileLanguage } from './labs/codeBlock';
import { isTextDoc, placeTextFiles } from './labs/docImport';
import { PageJump } from './labs/PageJump';
import { cellItem } from './model/table';
import { useZoomLock } from './labs/zoomLock';
import { useSortable } from './ui/sortable';
import { Tooltips } from './ui/Tooltips';
import { FramePeek } from './ui/FramePeek';
import { SlideControls } from './labs/SlideControls';
import { ClearFx, preloadClearFx } from './ui/ClearFx';
import { BoardMenu } from './ui/BoardMenu';
import { ProfileDialog, SettingsDialog } from './ui/Dialogs';
import { openBoardFile, openNewBoard, saveBoardFileAs } from './collab/boardFile';
import { useBar } from './ui/panels/bar';
import type { Item, Link } from './model/types';
import { Labs } from './labs/LabsLayer';
import { ACTION_DEMO_ID, hiddenLock, labOn, useLabs } from './labs/labs';
import { layoutCsv, readBoardCsv } from './labs/csvImport';
import { morphFrom, morphPanel, selectionPanel } from './labs/textButton';
import { FormFields } from './labs/FormFields';
import { PollFields } from './labs/PollFields';
import { KanbanStage } from './labs/KanbanStage';
import { RichEditor } from './labs/RichEditor';
import { isAuthor } from './labs/poll';
import { joinDropped } from './labs/linkJoint';
import { HelpPop } from './ui/HelpPop';
import { useFollowing } from './labs/presence';
import { readJSON, writeText } from './storage';
import { boardUrl, nameOf, readShelf, syncShelfTitle } from './shelf/boards';
import { currentLocale, subscribeLocale } from './i18n/english';
import { useShelfTracking } from './shelf/track';
import { showStarter } from './labs/starterContent';
import { hasWelcomePair, welcomeButtonPosition } from './labs/actionDemo/welcome';
import { PanelUndo, usePanelSteps } from './labs/panelUndo';
import { panelDragHandoff, syncPanelDragSession, type PanelDragSession } from './ui/transientPanelDrag';
import { PANEL_ORDER_DEFAULTS } from './ui/panels/catalog';
import { panelPresets } from './ui/panels/presets';

/** Where a board copied into a new tab waits for it, followed by the new board's id. */
const COPY_KEY = 'planx-copy:';

type Pop = 'clear' | 'quick' | 'icons' | 'help' | 'name' | null;


/** How long a table cell's text panel stays over it once typing in it's ended, for a double click on another (ms). */
const CELL_HOLD = 500;
/** How long the text panel takes to fade out (format.css: half its fading in). */
const PANEL_OUT = 80;

/** What's typed in by a double click: its panel held back after a click for as long as a second one takes. */
const TYPABLE = ['text', 'sticky', 'table', 'rect', 'ellipse', 'polygon', 'page'];
const DBL_WAIT = 300;

const BoardColorsPop = import.meta.env.DEV ? lazy(() => import('./labs/BoardColorsPop')) : null;
const BoardAction = lazy(() => import('./labs/actionDemo'));
const Assistant = lazy(() => import('./ai/Assistant'));

export function App({ boardId }: { boardId: string }) {
  const conn = useMemo(() => new Connection(boardId), [boardId]);
  const board = useMemo(() => new Board(conn.doc), [conn]);
  const editor = useMemo(() => new Editor(board, { presence: conn }), [board, conn]);
  useEffect(() => () => conn.destroy(), [conn]);
  const { panelUndo } = useLabs();
  return <PanelUndo.Provider value={panelUndo ? editor : null}>
    <BoardView boardId={boardId} conn={conn} board={board} editor={editor} />
  </PanelUndo.Provider>;
}

function BoardView({ boardId, conn, board, editor }: { boardId: string; conn: Connection; board: Board; editor: Editor }) {
  const [openedAt] = useState(() => performance.now());
  // Handy in the browser console and for end-to-end checks.
  useEffect(() => { Object.assign(window, { planx: { board, editor, conn } }); }, [board, editor, conn]);

  const canvas = useRef<HTMLCanvasElement>(null);
  const inkPreview = useRef<HTMLCanvasElement>(null);
  useEffect(() => editor.mount(canvas.current!, inkPreview.current!), [editor]);
  const policy = useAccess();
  const viewOnly = !!policy?.settings.readOnly && !policy.admin;
  useEffect(() => {
    if (!viewOnly) return;
    editor.showBoard(board);
    return () => editor.showBoard(null);
  }, [board, editor, viewOnly]);
  useEffect(() => {
    if (!offlineApp) return;
    const onPencilTap = () => {
      if (document.hidden || document.querySelector('dialog[open], .modal, .formula-pop:not([hidden])')
        || document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return;
      editor.togglePencilEraser();
    };
    window.addEventListener('planx:pencil-eraser', onPencilTap);
    return () => window.removeEventListener('planx:pencil-eraser', onPencilTap);
  }, [editor]);
  // The board keeps its place on the start page's shelf (src/shelf) up to date, and is the one «Работа»
  // goes back to from the home menu.
  useShelfTracking(boardId, board);
  useEffect(() => noteBoard(boardId), [boardId]);
  // Open an item link once the locally saved board has been drawn.
  useEffect(() => { void conn.local.whenSynced.then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
    // Opened by a link to something on it («Ссылка на объект», src/labs): there.
    const item = new URLSearchParams(location.search).get('item');
    if (item && labOn('itemLinks')) goToItem(editor, item, location.hash);
  }))); }, [conn]); // eslint-disable-line react-hooks/exhaustive-deps
  const toShelf = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.dispatchEvent(new Event('planx:leave'));
    navigate(location.pathname);
  };

  const ui = useSyncExternalStore(editor.subscribeUI, editor.getUI);
  useSyncExternalStore(board.subscribe, board.getVersion);
  useSyncExternalStore(conn.subscribe, () => `${conn.status}|${conn.peers().length}|${conn.me.name}|${conn.participantVersion}`);

  const [pop, setPop] = useState<Pop>(null);
  useEscape(!!pop, () => setPop(null));
  const quickAnchor = useRef<DOMRect | null>(null);
  const [pickerTab, setPickerTab] = useState<PickerTab>('emoji');
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV || !personalApp()) return;
    const host = (window as Window & { planDesktop?: import('./labs/desktopDocument').DocumentHost }).planDesktop;
    if (!host?.takeDocument) return;
    let closed = false;
    const receive = async () => {
      try {
        await conn.local.whenSynced;
        if (closed) return;
        const doc = await host.takeDocument(boardId);
        if (!doc || closed) return;
        let result;
        try {
          const { openDocument } = await import('./labs/desktopDocument');
          if (!closed) result = await openDocument(boardId, editor, doc, setToast);
        } finally {
          if (doc.token) host.finishDocument?.(boardId, doc.token, result || null);
        }
      } catch {
        if (!closed) setToast(accessText('Не получилось прочитать файл', 'Could not read the file'));
      }
    };
    window.addEventListener('planx:open-document', receive);
    void receive();
    return () => { closed = true; window.removeEventListener('planx:open-document', receive); };
  }, [boardId, conn, editor]);
  // "Профиль" or "Настройки", open over the board.
  const [provider,setProvider]=useState<ProviderInfo|null>(null);
  useEffect(()=>{
    if (offlineApp) return;
    let controller: AbortController;
    function refresh() {
      controller?.abort();
      controller=new AbortController();
      getProvider(controller.signal, boardId).then(setProvider).catch(()=>{});
    }
    const changed=(e:StorageEvent)=>{ if(e.key==='planx-ai-settings-change') refresh(); };
    refresh();
    window.addEventListener('focus',refresh);
    window.addEventListener('storage',changed);
    return ()=>{controller.abort();window.removeEventListener('focus',refresh);window.removeEventListener('storage',changed);};
  },[boardId]);
  const ai=useConversations(board,boardId);
  const [dialog, setDialog] = useState<'profile' | 'settings' | 'ai' | null>(null);
  const [chatEntry,setChatEntry]=useState<'star'|'menu'|'switch'>('menu');
  const backgroundCount=ai.chats.filter(chat=>chat.status==='busy' && (dialog!=='ai'||chat.id!==ai.active)).length;
  const openChat=(id:string,entry:typeof chatEntry='switch')=>{
    setChatEntry(entry);
    ai.open(id);
    setPop(null);
    setDialog('ai');
  };
  useEffect(()=>{
    if(dialog==='ai' && !ai.chats.some(c=>c.id===ai.active)) setDialog(null);
  },[dialog,ai.chats,ai.active]);
  // A note at the bottom with a button (see src/labs/tidyMind.ts), sent as "planx:toast"; `top`: at the top
  // instead, `stay`: till its button's pressed rather than gone in 5 seconds.
  const [note, setNote] = useState<{ text: string; action: string; run: () => void; at: number; top?: boolean; stay?: boolean } | null>(null);
  // Something said at the top a moment ("planx:say": «Ссылка скопирована», say).
  useEffect(() => {
    const on = (e: Event) => setToast((e as CustomEvent<{ text: string }>).detail.text);
    window.addEventListener('planx:say', on);
    return () => window.removeEventListener('planx:say', on);
  }, []);
  useEffect(() => {
    const on = (e: Event) => setNote({ ...(e as CustomEvent).detail, at: Date.now() });
    window.addEventListener('planx:toast', on);
    return () => window.removeEventListener('planx:toast', on);
  }, []);
  useEffect(() => {
    if (!note || note.stay) return;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(preloadClearFx, []);
  // The picture after the board's been cleared, while it plays (keyed by when, to play again).
  const [cleared, setCleared] = useState<number | null>(null);
  const endCleared = useCallback(() => setCleared(null), []);
  const toggle = (p: Pop) => {
    if (p === 'icons') setPickerTab('emoji');
    setPop(cur => cur === p ? null : p);
  };

  useEffect(() => {
    const close = () => setPop(null);
    const icons = () => toggle('icons');
    window.addEventListener('planx:close-popovers', close);
    window.addEventListener('planx:toggle-icons', icons);
    return () => {
      window.removeEventListener('planx:close-popovers', close);
      window.removeEventListener('planx:toggle-icons', icons);
    };
  }, []);

  // ? opens the keyboard reference on the board. Esc closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === '?') { e.preventDefault(); toggle('help'); setMinimap(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // While the window is being resized, the panels don't glide (see moves.css).
  useEffect(() => {
    let t = 0;
    const resizing = () => {
      document.documentElement.dataset.resizing = '';
      clearTimeout(t);
      t = window.setTimeout(() => delete document.documentElement.dataset.resizing, 200);
    };
    window.addEventListener('resize', resizing);
    return () => { window.removeEventListener('resize', resizing); clearTimeout(t); };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const darkTheme = useDarkTheme();

  // One chevron, in the zoom panel, sticks every panel around the edge of the screen to it.
  const [docked, toggleDock] = useDock('panels');
  const [minimap, setMinimap] = useState(false);
  // Hide the rails and keep the cat in the lower corner nearest the zoom bar.
  const [catCorner, setCatCorner] = useState<'left' | 'right' | null>(null);
  const bare = catCorner !== null;
  const [meHover, setMeHover] = useState(false);
  usePanelEntrance(bare);
  const enteringFullscreen = useRef<Promise<void> | null>(null);
  const [boardFullscreen, setBoardFullscreen] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setBoardFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    if (!boardFullscreen || document.fullscreenElement !== document.documentElement) return;
    // Let popups and the editor consume Escape before leaving the board's fullscreen mode.
    type KeyboardLock = { lock(keys: string[]): Promise<void>; unlock(): void };
    const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
    if (!keyboard?.lock || !keyboard.unlock) return;
    let active = true;
    const exitIfIdle = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || e.isComposing || e.defaultPrevented) return;
      if (document.fullscreenElement !== document.documentElement || document.querySelector('dialog[open]')) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.matches('input, textarea, select'))) return;
      e.preventDefault();
      void document.exitFullscreen().catch(() => keyboard.unlock());
    };
    keyboard.lock(['Escape']).then(() => {
      if (active) window.addEventListener('keydown', exitIfIdle);
    }).catch(() => { /* Permission denied: leave Escape to the browser. */ });
    return () => {
      active = false;
      window.removeEventListener('keydown', exitIfIdle);
      keyboard.unlock();
    };
  }, [boardFullscreen]);
  const clickCat = async (event: React.MouseEvent<HTMLButtonElement>) => {
    const modified = device.apple ? event.metaKey : event.ctrlKey;
    setMeHover(false);
    if (modified && personalApp() && !document.fullscreenElement) {
      type WindowHost = { toggleBoard?: (shift: (dx: number, dy: number) => void) => Promise<boolean> };
      const host = (window as Window & { planDesktop?: WindowHost }).planDesktop;
      if (host?.toggleBoard) {
        const bar = zoomSort.ref.current?.getBoundingClientRect();
        const corner = bar && bar.left + bar.width / 2 < innerWidth / 2 ? 'left' : 'right';
        const expanded = await host.toggleBoard((dx, dy) => editor.shiftViewport(dx, dy));
        setCatCorner(expanded ? corner : null);
        return;
      }
    }
    if (modified && (document.fullscreenElement || enteringFullscreen.current)) {
      setCatCorner(null);
      // A second click can arrive before the browser finishes entering fullscreen.
      await enteringFullscreen.current;
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => setToast('Для выхода из полноэкранного режима нажмите Esc'));
      }
      return;
    }
    const bar = zoomSort.ref.current?.getBoundingClientRect();
    setCatCorner(bare ? null : bar && bar.left + bar.width / 2 < innerWidth / 2 ? 'left' : 'right');
    if (modified && !bare && typeof document.documentElement.requestFullscreen === 'function') {
      // If fullscreen is unavailable, the ordinary panel toggle still works.
      enteringFullscreen.current = editor.enterFullscreen(event.nativeEvent);
      await enteringFullscreen.current;
      enteringFullscreen.current = null;
    }
  };
  const hideTip = 'Скрыть панели';
  const restoreTip = 'Показать панели';
  const [recorder, setRecorder] = useState(false);
  const openPicker = useCallback((tab: PickerTab) => {
    setPickerTab(tab);
    setRecorder(false);
    setPop('icons');
  }, []);
  // (The audio note's button dropped on the board: where, on the screen.)
  const [recAt, setRecAt] = useState<{ x: number; y: number } | null>(null);
  // Buttons in the top bar and the zoom panel can be rearranged by holding them.
  const topSort = useSortable('planx-order-top2', [...PANEL_ORDER_DEFAULTS['planx-order-top2']], 'x', { new: 'ai' });
  const zoomSort = useSortable('planx-order-zoom', [...PANEL_ORDER_DEFAULTS['planx-order-zoom']], 'x', { help: 'comment' });

  // The top bar and the zoom bar can be moved and made shorter by hand (see panels/bar.ts).
  const topBar = useBar(topSort, { name: 'topbar', home: 'top', from: 'left', docked, keys: { x: 'planx-topbar-x', w: 'planx-topbar-w', far: 'planx-topbar-low' } });
  const zoomBar = useBar(zoomSort, { name: 'zoom', home: 'bottom', from: 'right', docked, keys: { x: 'planx-zoom-x', w: 'planx-zoom-w', far: 'planx-zoom-high' } });
  const closeMinimap = useCallback(() => setMinimap(false), []);
  useEscape(minimap, closeMinimap);
  // Measure after useSortable has moved or wrapped the overflow row.
  useLayoutEffect(() => {
    if (minimap && zoomSort.ref.current) placeMinimap(zoomSort.ref.current, zoomBar.place);
  });

  // A template or an older copied-board link takes its contents and name from storage, then tidies the address.
  useEffect(() => {
    const params = new URLSearchParams(location.search), key = `${COPY_KEY}${params.get('board')}`;
    // A template from the shelf (shelf/templates.ts) brings its name along with what's on it.
    const copy = readJSON<{ items: Item[]; links: Link[]; title?: string }>(key);
    const name = params.get('title') ?? copy?.title;
    if (copy) {
      writeText(key, null);
      board.replaceAll(copy.items, copy.links, name);
    } else if (name && !board.title) {
      board.setTitle(name.slice(0, 30));
    }
    if (!copy && !name) return;
    board.undoManager.clear();  // the copy and its name are where this board starts, not something to undo
    params.delete('title');
    history.replaceState(null, '', `${location.pathname}?${params}`);
  }, [board]);

  const locale = useSyncExternalStore(subscribeLocale, currentLocale);
  const [defaultTitle, setDefaultTitle] = useState(() => readShelf()?.find(entry => entry.id === boardId)?.defaultTitle);
  useEffect(() => {
    const refresh = () => setDefaultTitle(readShelf()?.find(entry => entry.id === boardId)?.defaultTitle);
    window.addEventListener('planx:shelf', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('planx:shelf', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [boardId]);
  const displayTitle = nameOf({ title: board.title, defaultTitle }, '');
  const [title, setTitle] = useState(displayTitle);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEscape(menuOpen, () => setMenuOpen(false));
  const burger = useRef<HTMLButtonElement>(null);
  const clearDialog = useRef<HTMLDivElement>(null);
  const burgerAnchor = useRef<{ x: number; panel: DOMRect } | null>(null);
  // Keep the last visible position when closing the overflow panel hides the burger.
  const rememberBurger = useCallback(() => {
    const box = burger.current?.getBoundingClientRect();
    const panel = burger.current?.closest('.more-pop, .topbar')?.getBoundingClientRect();
    if (box?.width && panel?.height) burgerAnchor.current = { x: box.left + box.width / 2, panel };
  }, []);
  useLayoutEffect(() => {
    const dialog = clearDialog.current;
    if (!dialog) return;
    const place = () => {
      rememberBurger();
      if (!burgerAnchor.current) return;
      const { x, panel } = burgerAnchor.current;
      const width = dialog.offsetWidth, height = dialog.offsetHeight;
      // Measure the actual bar edge, including its docked or floating offset.
      const top = panel.top > innerHeight / 2 ? panel.top - 6 - height : panel.bottom + 6;
      dialog.style.left = Math.max(8, Math.min(x - width / 2, innerWidth - width - 8)) + 'px';
      dialog.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px';
      dialog.style.bottom = 'auto';
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [pop, topBar.style, docked, title, rememberBurger]);
  // "Загрузить доску": a board file picked opens as a new board.
  const boardFileInput = useRef<HTMLInputElement>(null);
  const importFileInput = useRef<HTMLInputElement>(null);
  // The menu closes on a press anywhere else, and on Escape.
  useEffect(() => {
    if (!menuOpen) return;
    // (By its class: the panel puts its own ref on the wrapper.)
    const close = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('.menu-wrap')) setMenuOpen(false); };
    window.addEventListener('pointerdown', close, true);
    return () => { window.removeEventListener('pointerdown', close, true); };
  }, [menuOpen]);
  useEffect(() => setTitle(displayTitle), [displayTitle, locale]);
  useEffect(() => { document.title = displayTitle ? `${displayTitle} · Plan` : 'Plan'; }, [displayTitle]);

  // (For the panels, so none yet while it's still being picked: they come once, on letting go.)
  const picked = ui.selection.map((id) => board.get(id)).filter((i) => !!i);
  // A panel moved by hand keeps its screen place while this exact selection is being worked with:
  // ordinary/text panel, typing, and moving the selected object are one session.
  const panelDragSession = useRef<PanelDragSession>({ key: '' });
  syncPanelDragSession(panelDragSession.current, `${[...ui.selection].sort().join(',')}|${[...ui.cells].sort((a, b) => a - b).join(',')}`);
  // («Перестроение панели»: picking something else, the panel stays over what was till it's let go, then
  // it's by the new one at once, see below.)
  const lastPicked = useRef<string[]>([]), before = lastPicked.current.map((id) => board.get(id)).filter((i) => !!i);
  const rebuilds = labOn('panelOver') && labOn('panelGlide');
  // (None while a line's led out of what's picked, or it's moved by the arrow keys: see UIState.away.)
  // Something to type in (a sticker, a sheet, a shape…) just picked by a click: no panel for it yet, for as long
  // as a second click takes to come (DBL_WAIT): a double click types in it, its text panel then, straight away.
  const freeAt = useRef<{ key: string; at: number; typed?: string }>({ key: '', at: 0 }), pickKey = ui.selection.join(), [, waited] = useState(0);
  // (What was typed in last, and till when: Infinity while it still is.)
  const typing = useRef<{ id: string | null; till: number }>({ id: null, till: 0 });
  if (ui.editingId) typing.current = { id: ui.editingId, till: Infinity };
  else if (typing.current.till === Infinity) typing.current.till = performance.now();
  // (A sticker typed in just now, another one picked by a press: the same wait, its text panel staying where
  // it is meanwhile, so going sticker to sticker by double clicks it's the text panel all the way, see holdText.)
  const typedSticker = typing.current.id && performance.now() - typing.current.till < 200 && board.get(typing.current.id)?.type === 'sticky' ? typing.current.id : null;
  // (Only picked by a press, nothing picked before: picked any other way, or a panel over something else
  // already, going over to it at once, «Перестроение панели», its panel at once.)
  if (freeAt.current.key !== pickKey) {
    const fromTyping = ui.picking && !!typedSticker && typedSticker !== pickKey && picked.length === 1 && picked[0].type === 'sticky';
    freeAt.current = { key: pickKey, at: ui.picking && (!freeAt.current.key || fromTyping) ? 0 : -1, typed: fromTyping ? typedSticker! : undefined };
  } else if (!ui.picking && !freeAt.current.at) freeAt.current.at = performance.now();
  const typable = picked.length === 1 && TYPABLE.includes(picked[0].type) && !picked[0].code && !picked[0].hd && !picked[0].todo ? picked[0].id : null;
  const holding = !!typable && !ui.editingId && !ui.picking && freeAt.current.at > 0 && performance.now() - freeAt.current.at < DBL_WAIT;
  useEffect(() => {
    if (!holding) return;
    const t = setTimeout(() => waited((n) => n + 1), DBL_WAIT - (performance.now() - freeAt.current.at) + 5);
    return () => clearTimeout(t);
  }, [holding, pickKey]);
  // Hide the master toolbar. A nested master still has a pin in its parent.
  // Lasso keeps the previous selection for toggling, but needs the canvas clear until release.
  const lassoArmed = ui.tool === 'lasso';
  const panelItems = lassoArmed ? [] : !ui.picking ? picked : rebuilds && picked.length ? before : [];
  const editingMaster = panelItems.length === 1 && panelItems[0].comp && !panelItems[0].stowed
    && (ui.picking || !openParent(editor, panelItems[0].id));
  const selItems = ui.away || holding || editingMaster || (picked.length > 0 && picked.every(hiddenLock)) ? [] : panelItems;
  useEffect(() => { if (!ui.picking) lastPicked.current = ui.selection; });
  const linkCount = ui.picking || lassoArmed ? 0 : ui.selection.filter((id) => board.getLink(id)).length;
  const editing = ui.editingId ? board.get(ui.editingId) : undefined;
  // Several picked with text ("Несколько сразу", src/labs): the panel takes them as one.
  // What has text the panel sets: text, basic stickers, tasks, tables, shapes (not mind map nodes, nor a
  // component's title); several picked with text ("Несколько сразу", src/labs) taken as one.
  // (A task's description too, while it's typed in: its list and links.)
  const typingDesc = selItems.length === 1 && selItems[0].type === 'task' && editing?.id === selItems[0].id && ui.editingCell === 0;
  // (Kept for it after the typing's gone to the panel's own field, the link's address, till a press on the board.)
  const [descOf, setDescOf] = useState<string | null>(null);
  useEffect(() => { if (typingDesc) setDescOf(selItems[0].id); else if (ui.editingId) setDescOf(null); }, [typingDesc, ui.editingId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const off = (e: PointerEvent) => { if (e.target === editor.canvas) setDescOf(null); };
    window.addEventListener('pointerdown', off, true);
    return () => window.removeEventListener('pointerdown', off, true);
  }, [editor]);
  const taskDesc = typingDesc || (selItems.length === 1 && descOf === selItems[0].id);
  // (Not a «Титул», src/labs/header.ts: its title and description look as they're set there, no text panel.)
  const textItem = selItems.length === 1 && (['text', 'sticky', 'table', 'rect', 'ellipse', 'polygon', 'page'].includes(selItems[0].type) && !selItems[0].code && !selItems[0].hd && !selItems[0].webObject && !selItems[0].todo || taskDesc) ? selItems[0] : asOne(selItems, id => board.get(id)) ?? undefined;
  const labs = useLabs();
  useEffect(() => { if (!labs.boardMap) closeMinimap(); }, [labs.boardMap, closeMinimap]);
  const canPreview = labs.boardPreview;
  useEffect(() => { if (!canPreview) setPreviewOpen(false); }, [canPreview]);
  const boardAction = restricted('create', policy) ? null : boardId === ACTION_DEMO_ID && labOn('boardActionDemo')
    ? 'demo' : labs.welcomeButton && welcomeButtonPosition(board);
  // Hide the pair before the first canvas paint, even while the button module is still loading.
  const welcomePair = !!boardAction && boardAction !== 'demo' && hasWelcomePair(board);
  useLayoutEffect(() => {
    if (!welcomePair) return;
    editor.welcomeOpacity = 0;
    editor.requestRender();
    return () => {
      editor.welcomeOpacity = 1;
      editor.requestRender();
    };
  }, [editor, welcomePair]);
  useEffect(() => showStarter(board, boardId), [board, boardId, locale]);
  panelDragSession.current.remember = usePanelSteps(labs.panelUndo ? editor : null, panelDragSession.current.key);
  const zoomHold = useZoomLock(editor, labs.zoomLock);
  // «Панели без сдвига» (src/labs): popups come in by fading alone (styles/moves.css, data-pops).
  useEffect(() => { document.documentElement.dataset.pops = labs.stillPops ? 'still' : ''; }, [labs.stillPops]);
  // "Кнопка T" (src/labs): the text panel instead of the selection panel, asked for by its T, till the
  // next press on the board (or something else picked).
  // (Standing where the selection panel stood when that was at the bottom.)
  const [textMode, setTextMode] = useState<{ id: string; dock?: { cx: number; bottom: number } } | null>(null);
  // What it's for: what the text panel's for, or a mind map node (whose text the panel's for only by the T).
  // (Several picked, «Несколько сразу»: the text panel they share, see asOne.)
  const cardText = selItems.length === 1 ? editor.cardParts(selItems[0])?.text : undefined;
  const tItem = cardText ?? (selItems.length === 1 && (textItem?.id === selItems[0].id || selItems[0].type === 'mind') ? selItems[0] : selItems.length > 1 && textItem ? textItem : undefined);
  useEffect(() => { if (textMode && textMode.id !== tItem?.id) setTextMode(null); }, [tItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const textModeRef = useRef(textMode);
  textModeRef.current = textMode;
  const tMode = labs.textButton && !!tItem && textMode?.id === tItem.id && !editing;
  const closeTextPanel = () => morphPanel('.tfmt', 'panel', () => setTextMode(null));
  useEscape(tMode, closeTextPanel);
  useLayoutEffect(() => {
    if (tMode && labs.panelUndo) return editor.addOutsideStep(closeTextPanel);
  }, [editor, tMode, textMode, labs.panelUndo]);
  // Its text typed in (or being typed): the panel's for it while it stays picked.
  const [typedIn, setTypedIn] = useState<string | null>(null);
  useEffect(() => { if (ui.editingId) setTypedIn(ui.editingId); }, [ui.editingId]);
  useEffect(() => { if (typedIn && typedIn !== textItem?.id) setTypedIn(null); }, [textItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The text panel shows up 0.28 s after typing starts (several picked: after they're picked), or after
  // it's let go when moved; it stays away while the item is being moved or resized.
  const [textShown, setTextShown] = useState<string | null>(null);
  // (Several picked: the text panel they share only by the T, "Кнопка T", one panel at a time.)
  const textReady = textItem && ((selItems.length > 1 && !labs.textButton) || typedIn === textItem.id) ? textItem.id : null;
  // Picked and typed in at once (just made: a sheet, a text…): straight to the text panel, the selection
  // panel never shown before it, nor the wait.
  const pickedAt = useRef({ key: '', at: 0 }), freshEdit = useRef<string | null>(null), selNow = ui.selection.join();
  if (pickedAt.current.key !== selNow) { pickedAt.current = { key: selNow, at: performance.now() }; freshEdit.current = null; }
  // (Or by a double click: no wait for it either.)
  if (ui.editingId && ui.selection.length === 1 && ui.selection[0] === ui.editingId && performance.now() - pickedAt.current.at < 700) freshEdit.current = ui.editingId;
  if (!ui.editingId) freshEdit.current = null;
  useEffect(() => {
    setTextShown(null);
    if (!textReady || ui.moving) return;
    // (A table's cell typed in: at once, the first time too; from cell to cell it's held, see heldCell.)
    const cell = editor.editingId === textReady && editor.board.get(textReady)?.type === 'table';
    const t = setTimeout(() => setTextShown(textReady), freshEdit.current === textReady || cell ? 0 : 280);
    return () => clearTimeout(t);
  }, [textReady, ui.moving]);
  // Typing ended (by a press elsewhere, or Esc): the panel goes, and stays away from what that press
  // picked, till something else is picked or typing starts again.
  const [quiet, setQuiet] = useState<string | null>(null);
  const wasEditing = useRef<string | null>(null);
  // A table's cell typed in no more: its text panel held over it a moment (CELL_HOLD), so a double click on
  // another cell takes it there, not by the table's panel and back.
  const lastCell = useRef<Item | null>(null), [heldCell, setHeldCell] = useState<Item | null>(null), holdTimer = useRef(0);
  // (Before it's drawn: the selection panel back is never seen beside it a moment.)
  useLayoutEffect(() => {
    // (Not when typing ended for one of the panel's own fields, the link's address.)
    if (wasEditing.current && !ui.editingId && !document.activeElement?.closest('.tfmt')) {
      const ended = textItem?.id ?? null, cell = lastCell.current;
      lastCell.current = null;
      clearTimeout(holdTimer.current);
      if (cell && board.get(wasEditing.current)?.type === 'table') {
        setHeldCell(cell);
        holdTimer.current = window.setTimeout(() => { setHeldCell(null); setQuiet(ended); }, CELL_HOLD);
      } else setQuiet(ended);
    } else if (ui.editingId) { clearTimeout(holdTimer.current); setHeldCell(null); setQuiet(null); }
    wasEditing.current = ui.editingId;
  }, [ui.editingId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (quiet && quiet !== textItem?.id) setQuiet(null); }, [textItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Any later press on the board (one that doesn't end typing) brings it back, on the same item too.
  useEffect(() => {
    const press = (e: PointerEvent) => {
      if (e.target !== editor.canvas) return;
      // (With "Кнопка T", src/labs, it's the T that brings it back.)
      if (!editor.editingId && !labOn('textButton')) setQuiet(null);
      // Back to the selection panel, turning into it, if it's still picked once the press is done with
      // (else the text panel goes as it goes: nothing to turn into, its body would hang there alone).
      const was = textModeRef.current;
      if (was) setTimeout(() => { if (editor.selection.has(was.id)) morphPanel('.tfmt', 'panel', () => setTextMode(null)); else setTextMode(null); }, 0);
    };
    window.addEventListener('pointerdown', press, true);
    return () => window.removeEventListener('pointerdown', press, true);
  }, [editor]);
  // The text panel: shown as above; once it goes, it fades out (half as long as it fades in), still
  // showing what it showed.
  const lastPanel = useRef<Item | null>(null);
  // (A sticker typed in, another picked by a press: the text panel held as it is while a second click may
  // come, see freeAt; double-clicked, till its own text panel's there.)
  const holdText = !!freeAt.current.typed && !!lastPanel.current && !ui.moving
    && (ui.picking || holding || (!!ui.editingId && ui.editingId === typable && textShown !== typable));
  const panelOn = holdText || tMode || (!!textItem && textShown === textItem.id && quiet !== textItem.id);
  // A table's cell typed in: its text panel by what the panels of its cells go by (ui/cellAnchor.ts: over the
  // table's top while that's on the screen, else over the cell first typed in, kept but for one higher up).
  const typedCell = editing?.id === textItem?.id && editing?.type === 'table' && ui.editingCell !== null ? { ...cellItem(editing, ui.editingCell), ...cellAnchor(editor, editing, [ui.editingCell]) } : null;
  if (typedCell) lastCell.current = typedCell;
  const asCells = (t: Item): Item => {
    if (t.type !== 'table' || selItems.length !== 1 || editing) return t;
    const look = tableTextStyle(t, ui.cells);
    return ui.cells.length ? { ...look, ...cellAnchor(editor, t, ui.cells) } : look;
  };
  const panelNow = holdText ? lastPanel.current : tMode ? asCells(tItem!) : panelOn && textItem ? typedCell ?? (heldCell && heldCell.id === textItem.id ? heldCell : asCells(textItem)) : null;
  const [, panelGone] = useState(0);
  if (panelNow) lastPanel.current = panelNow;
  useEffect(() => {
    if (panelOn || !lastPanel.current) return;
    const t = setTimeout(() => { lastPanel.current = null; panelGone((n) => n + 1); }, PANEL_OUT);
    return () => clearTimeout(t);
  }, [panelOn]);
  const panelItem = panelNow ?? lastPanel.current;
  // Opened by «T», it goes as it stood: where it stood and with its arrow back (else, as it fades out,
  // it'd jump over what's picked and its buttons shift over).
  const lastT = useRef<{ dock?: { cx: number; bottom: number } } | null>(null);
  if (tMode) lastT.current = { dock: textMode?.dock };
  else if (panelNow || !panelItem) lastT.current = null;
  const tShape = tMode ? { dock: textMode?.dock } : lastT.current;
  // Asked to say yes (and, with `input`, a name first).
  // `only`: a note with just its button (no «Отмена»); `check`: a box under it, its state given to `ok`.
  const [ask, setAsk] = useState<{ text: string; action: string; ok: (value?: string, checked?: boolean) => void; input?: string; placeholder?: string; maxLength?: number; only?: boolean; check?: string; alt?: string; altRun?: () => void; danger?: boolean; messageLayout?: boolean; nearInstance?: string; beside?: boolean; anchor?: DOMRect; at?: { x: number; y: number } } | null>(null);
  const askDialog = useRef<HTMLDivElement>(null);
  useEscape(!!ask, () => setAsk(null));
  const nearInstance = ask?.nearInstance ? board.get(ask.nearInstance) : undefined;
  let askAnchor = ask?.anchor;
  if (nearInstance) {
    const box = instanceBounds(nearInstance, board.list()), p = editor.toScreen(box);
    const canvas = editor.canvas?.getBoundingClientRect();
    askAnchor = new DOMRect(p.x + (canvas?.left ?? 0), p.y + (canvas?.top ?? 0), box.w * ui.cam.z, box.h * ui.cam.z);
  }
  const preferAbove = ask?.messageLayout;
  useLayoutEffect(() => {
    const dialog = askDialog.current;
    if (!dialog || !askAnchor) return;
    const place = () => {
      const width = dialog.offsetWidth, height = dialog.offsetHeight;
      const right = askAnchor.right + 8, left = askAnchor.left - width - 8;
      const side = nearInstance || ask?.beside ? (right + width <= innerWidth - 8 ? right : left >= 8 ? left : undefined) : undefined;
      const x = side ?? askAnchor.left + (askAnchor.width - width) / 2;
      const below = askAnchor.bottom + 8;
      const above = askAnchor.top - 8 - height;
      const y = side !== undefined ? askAnchor.top + (askAnchor.height - height) / 2
        : preferAbove && above >= 8 ? above : below + height <= innerHeight - 8 ? below : above;
      dialog.style.left = Math.max(8, Math.min(x, innerWidth - width - 8)) + 'px';
      dialog.style.top = Math.max(8, Math.min(y, innerHeight - height - 8)) + 'px';
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [askAnchor, preferAbove, nearInstance, ask?.beside]);
  const [askValue, setAskValue] = useState('');
  const [askChecked, setAskChecked] = useState(false);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail; setAsk(d); setAskValue(d.input ?? ''); setAskChecked(false); };
    window.addEventListener('planx:confirm', on);
    return () => window.removeEventListener('planx:confirm', on);
  }, []);
  const peers = conn.peers();
  // "Панель над элементом" (src/labs); it and the text panel, coming in where the other's going, wait for it to go.
  const place = usePanelPlace(editor, selItems);
  // (While typing: kept for a mind map node, and a task but its description, see below. Not while the text
  // panel stays for a task's description, its typing gone to the panel's own field: a link's address.)
  // (Not while a table cell's text panel's held over it, see heldCell: the table's would come and go.)
  const staysTyping = heldCell ? false : !editing ? !(taskDesc && panelOn) : editing.type === 'mind' || (editing.type === 'task' && ui.editingCell !== 0)
    // (And till the text panel's there for what's typed in: it turns into that, see below.)
    || (textItem?.id === editing.id && !panelOn && (freshEdit.current !== editing.id
      // A second click can still count as fresh when the document panel has already appeared.
      // Keep that panel for the handoff instead of fading it out and sliding a new one in.
      || (editing.type === 'page' && !!selectionPanel()?.hasAttribute('data-seen'))));
  const overOn = labs.panelOver && staysTyping && !tMode, overShown = overOn && place === 'over' && selItems.length > 0;
  const overWent = useRef({ shown: false, at: 0 });
  // What's picked, and whether that's instead of something else picked just now (the panel over it
  // fading out and coming back in by the new one).
  const selKey = selItems.map((i) => i.id).join(), lastSel = useRef(''), swapped = !!lastSel.current && lastSel.current !== selKey && !!selKey;
  useEffect(() => { lastSel.current = selKey; }, [selKey]);
  // The text panel and the selection panel turning into one another, as by the T ("Кнопка T", src/labs),
  // rather than one going and the other coming: typing starting with the text panel coming, or ending with
  // the selection panel back, the same picked. Where each stood is kept for the next time.
  const morphWas = useRef<{ sel: string; text: boolean; textAt: DOMRect | null; panelAt: DOMRect | null } | null>(null);
  // «Перестроение панели» (src/labs): the panel over what's picked keeps being the same one (its key kept)
  // when something else is picked, anywhere: it's by the new one at once, the buttons both have staying as
  // they are and the new ones fading in there (labs.css).
  const overKey = useRef(''), overSel = useRef('');
  useEffect(() => { document.documentElement.toggleAttribute('data-panel-glide', rebuilds); }, [rebuilds]);
  if (selKey !== overSel.current) {
    if (!(rebuilds && overSel.current && selKey)) overKey.current = selKey;
    overSel.current = selKey;
  }
  useLayoutEffect(() => {
    const was = morphWas.current, text = panelOn && !tMode;
    const at = (q: string) => document.querySelector<HTMLElement>(q)?.getBoundingClientRect() ?? null;
    if (was && selKey && was.sel === selKey && !tMode && was.text !== text) {
      if (text && was.panelAt && at('.tfmt:not(.gone):not(.leaving)')) morphFrom(was.panelAt, 'tfmt');
      else if (!text && was.textAt && selectionPanel()) morphFrom(was.textAt, 'panel');
    }
    // (The selection panel as it's seen: over what's picked when that one's out, not the one at the bottom.)
    morphWas.current = { sel: selKey, text, textAt: at('.tfmt:not(.gone):not(.leaving)'), panelAt: selectionPanel()?.getBoundingClientRect() ?? null };
  });
  if (overWent.current.shown && !overShown) overWent.current.at = performance.now();
  overWent.current.shown = overShown;
  const following = useFollowing();
  // The T (on something with text, alone, the text panel not up already, or going): the panel turns into the text panel.
  // (Typing begun, it stays on the panel till that turns into the text panel by itself, the panel not
  // narrowed a moment before; pressed then, nothing: the text panel's coming.)
  const toText = labs.textButton && tItem && !panelOn
    ? () => {
      if (editor.editingId) return;
      const bar = selectionPanel(), r = bar?.getBoundingClientRect();
      const dock = panelDragHandoff(r ?? null, !!bar?.classList.contains('panel-user-moved'), !!bar?.classList.contains('panel-over'));
      morphPanel('.bar.panel', 'tfmt', () => setTextMode({ id: tItem.id, dock }));
    } : undefined;

  // All the others shown, after "+N" was pressed (back to five once they're five or fewer).
  const [peersOpen, setPeersOpen] = useState(false);
  useEscape(peersOpen, () => setPeersOpen(false));
  if (peersOpen && peers.length <= 5) setPeersOpen(false);

  const share = async () => {
    const url = `${location.origin}${location.pathname}?board=${boardId}`;
    try {
      await navigator.clipboard.writeText(url);
      setToast('Ссылка на доску скопирована');
    } catch {
      setToast(url);
    }
  };

  const savePanelPreset = () => {
    setMenuOpen(false);
    setAsk({
      text: 'Название пресета', action: 'Сохранить', input: '', placeholder: 'Название пресета', maxLength: 30,
      ok: (value) => {
        const result = panelPresets.requestSave(value ?? '');
        if (result.kind === 'saved') { setToast('Пресет сохранён'); return; }
        if (result.kind === 'overwrite-required') {
          queueMicrotask(() => setAsk({
            text: 'Пресет с таким именем уже существует. Перезаписать его?', action: 'Перезаписать',
            ok: () => { panelPresets.overwrite(result.id); setToast('Пресет перезаписан'); },
          }));
          return;
        }
        setToast(result.kind === 'reserved' ? 'Это имя занято встроенным пресетом' : result.kind === 'too-long' ? 'Не больше 30 символов' : 'Введите название пресета');
      },
    });
  };
  const deletePanelPreset = (id: string, anchor: DOMRect) => {
    setMenuOpen(false);
    setAsk({
      text: 'Вы действительно хотите удалить пресет?', anchor, action: 'Удалить', danger: true,
      ok: () => { panelPresets.delete(id); setToast('Пресет удалён'); },
    });
  };

  return (
    <>
      {/* Files land where they were dropped on the board. */}
      <canvas ref={canvas} className="board-canvas" data-tool={ui.tool} aria-label="Доска" onPointerDown={() => setPop(null)}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
        onDrop={(e) => {
          e.preventDefault();
          const at = { x: e.clientX, y: e.clientY }, files = [...e.dataTransfer.files];
          if (!checkFiles(files)) return;
          const texts: { file: File; language?: string }[] = [], rest: File[] = [];
          const tooBig = (name: string) => setToast(`«${name}» больше ${MAX_DOC_MB} МБ, такой не добавить`);
          const drop = editor.toWorld(at.x, at.y);
          let decks = 0;
          for (const file of files) {
            if (labOn('presentation') && isPptx(file)) {
              void importPptx(editor, file, { x: drop.x + decks++ * 840, y: drop.y });
              continue;
            }
            const language = labOn('codeBlock') ? codeFileLanguage(file) : undefined;
            if (language && file.size > MAX_DOC_MB * 1024 * 1024) tooBig(file.name);
            else if (language || (labOn('docPage') && labOn('docDrop') && isTextDoc(file))) texts.push({ file, language });
            else rest.push(file);
          }
          if (texts.length) void placeTextFiles(editor, texts, at).then(({ long, failed }) => {
            if (failed) setToast('Не получилось прочитать файл');
            else if (long.length) setToast(`«${long[0]}» длиннее ста страниц: показаны первые сто`);
          });
          if (rest.length) void readFiles(rest, tooBig).then((pics) => editor.addPictures(pics, at));
        }} />
      {BoardColorsPop && canPreview && previewOpen && (
        <Suspense fallback={null}><BoardColorsPop editor={editor} locale={locale} onClose={() => setPreviewOpen(false)} /></Suspense>
      )}
      {boardAction && (
        <Suspense fallback={null}><BoardAction editor={editor} conn={conn} zoom={ui.cam.z} at={boardAction} openedAt={openedAt} showPair={welcomePair} /></Suspense>
      )}
      <canvas ref={inkPreview} className="ink-preview" width={0} height={0} aria-hidden="true" />

      <header ref={topSort.ref} className={`bar topbar sortable ${docked ? 'docked' : ''} ${topSort.sorting ? 'sorting' : ''}`} {...topSort.container}
        style={topBar.style}
        onPointerDown={(e) => { if (!topBar.grip.onPointerDown(e)) topSort.container.onPointerDown(e); }}
        onPointerMove={(e) => { if (!topSort.sorting) topBar.grip.onPointerMove(e); }}
        onPointerLeave={topBar.grip.onPointerLeave}>
        {topSort.renderFit({
          logo: <a className="logo to-shelf" href={location.pathname} draggable={false} title="На главную" aria-label="На главную" onClick={toShelf}><span>Plan</span></a>,
          sep: <div className="sep" />,
          // The field is as wide as its text (the copy in data-text sizes it), up to 30 characters.
          title: (
            <div className="title-fit" data-text={(title || 'Без названия').slice(0, 30)}>
              <input className="title-input" id="board-title" aria-label="Название доски" placeholder="Без названия" data-nosort
                autoComplete="off" autoCorrect="off" spellCheck={false}
                size={1} maxLength={30} value={title} onChange={(e) => setTitle(e.target.value)}
                onBlur={() => { const next = title.trim();
                  setTitle(next);
                  if (next !== displayTitle) {
                    board.setTitle(next);
                    if (defaultTitle) syncShelfTitle(boardId, next, true);
                  } }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }} />
            </div>
          ),
          // The board's menu, after its name; a click opens it under the button.
          menu: (
            <div className="menu-wrap">
              <button ref={burger} className={`ib ${menuOpen ? 'on' : ''}`} title="Меню" aria-label="Меню" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
                <PanelIcon name="burger" />
              </button>
              {menuOpen && <BoardMenu
                dark={darkTheme}
                onDark={toggleTheme}
                onPreview={canPreview && darkTheme ? () => { setMenuOpen(false); setPreviewOpen(true); } : undefined}
                onSettings={() => { setMenuOpen(false); setDialog('settings'); }}
                onShare={() => { setMenuOpen(false); void share(); }}
                onClearBoard={() => { rememberBurger(); setMenuOpen(false); setPop('clear'); }}
                onNewBoard={() => {
                  setMenuOpen(false);
                  if (restricted('create')) {
                    setToast(accessText('Создание досок приостановлено', 'Creating boards is paused'));
                    return;
                  }
                  const url = boardUrl(newBoardId());
                  if (offlineApp) {
                    window.dispatchEvent(new Event('planx:leave'));
                    navigate(url);
                  } else window.open(url, '_blank', 'noopener');
                }}
                onSaveBoardAs={() => {
                  setMenuOpen(false);
                  void saveBoardFileAs(editor, displayTitle).then((saved) => { if (saved) setToast('Доска сохранена в файл'); })
                    .catch(() => setToast('Не получилось сохранить файл'));
                }}
                onLoadBoard={() => { setMenuOpen(false); boardFileInput.current?.click(); }}
                onImport={() => { setMenuOpen(false); importFileInput.current?.click(); }}
                onExportPng={() => { setMenuOpen(false); window.dispatchEvent(new CustomEvent('planx:export', { detail: 'export' })); }}
                onExportCsv={() => { setMenuOpen(false); window.dispatchEvent(new CustomEvent('planx:export', { detail: 'csvExport' })); }}
                onExportPdf={() => { setMenuOpen(false); window.dispatchEvent(new CustomEvent('planx:export', { detail: 'pdf' })); }}
                onSave={savePanelPreset}
                onApplyPreset={(id) => { panelPresets.apply(id); setMenuOpen(false); }}
                onUpdatePreset={() => {
                  if (panelPresets.updateCurrent()) setToast('Пресет обновлён');
                  setMenuOpen(false);
                }}
                onDeletePreset={deletePanelPreset} />}
            </div>
          ),
          sep3: <div className="sep" />,
          // Light grey, and not pressable, while there's nothing to undo or redo.
          undo: <button className="ib" title="Отменить (Ctrl+Z)" aria-label="Отменить" disabled={!ui.canUndo} onClick={() => editor.undo()}><PanelIcon name="undo-on" /></button>,
          redo: <button className="ib" title="Вернуть (Ctrl+Shift+Z)" aria-label="Вернуть" disabled={!ui.canRedo} onClick={() => editor.redo()}><PanelIcon name="redo-on" /></button>,
          ai: offlineApp ? undefined : <button className="ib" data-ai-status={ai.star}
            title={ai.star==='ready'?'AI · Ответ готов':ai.star==='busy'?'AI · Обдумываю…':'AI'}
            aria-label="AI" aria-haspopup="dialog" aria-expanded={dialog==='ai'} aria-disabled={!provider}
            onContextMenu={e=>{
              if(ai.star!=='ready') return;
              e.preventDefault();
              e.stopPropagation();
              ai.markAllRead();
            }}
            onClick={()=>{if(provider) openChat(personalApp()&&ai.star==='idle'?contextId(editor.selection):ai.resume,'star');}}>
            <PanelIcon name={ai.star==='ready'?'ai-two-stars-solid':'ai-two-stars'} />
            {backgroundCount>1 && <span className="ai-process-count">{backgroundCount}</span>}
          </button>,
          // Keep the legacy slot key so saved layouts retain the quick-create position.
          clear: labs.quickCreate && !viewOnly
            ? <button className={`ib ${pop === 'quick' ? 'on' : ''}`} title="Быстрое создание" aria-label="Быстрое создание"
                data-quick-trigger aria-haspopup="dialog" aria-expanded={pop === 'quick'}
                onClick={e => { quickAnchor.current = e.currentTarget.getBoundingClientRect(); toggle('quick'); }}><PanelIcon name="stress" /></button>
            : undefined,
        }, topBar.space, topBar.place)}
      </header>

      <Toolbar editor={editor} tool={ui.tool} pens={ui.pens} zoom={ui.cam.z} docked={docked} iconsOpen={pop === 'icons'} onToggleIcons={() => { toggle('icons'); setRecorder(false); }}
        recorderOpen={recorder} onToggleRecorder={() => { setRecorder(!recorder); setRecAt(null); setPop(null); }}
        onRecordAt={(at) => { setRecAt(at); setRecorder(true); setPop(null); }} />
      {/* Not a popover: a click on the board mustn't cut a recording short. */}
      {recorder && <AudioRecorder at={recAt} onClose={() => setRecorder(false)} onAdd={(note) => { editor.addAudio(note, recAt ?? undefined); setRecorder(false); }} />}
      {pop === 'icons' && <IconPicker initialTab={pickerTab} zoom={ui.cam.z} onPick={(kind, id, at) => {
        setPop(null);
        // A line picked: dropped on its middle, what's made goes into it ("Узел на линии", src/labs).
        const sel = [...editor.selection], line = labs.linkJoint && at && sel.length === 1 && editor.board.getLink(sel[0]) ? sel[0] : null;
        if (kind === 'emoji') editor.addEmoji(id, at);
        else if (kind === 'sticky') editor.addSticky(id, at);
        else if (kind === 'doodle') editor.addDoodle(id, at);
        else editor.addIcon(id, at);
        if (line) joinDropped(editor, line, editor.selectedItems()[0]);
      }} />}

      {/* The others on the board: in the top right corner, faint till the pointer comes over them; five,
          and the rest behind a "+N" that opens them all. */}
      {peers.length > 0 && <div className={`peers ${peersOpen ? 'open' : ''}`} aria-label="Участники">
        {(peersOpen ? peers : peers.slice(0, 5)).map((p) => (
          <button key={p.id} className={`avatar follow ${following?.id === p.id ? 'following' : ''}`} style={{ borderColor: following?.id === p.id ? p.color : undefined }}
            title={following?.id === p.id ? `Перестать следовать за ${p.name}` : `Следовать за ${p.name}`} aria-label={following?.id === p.id ? `Перестать следовать за ${p.name}` : `Следовать за ${p.name}`}
            onClick={() => window.dispatchEvent(new CustomEvent('planx:follow', { detail: p.id }))}>
            {externalProfile ? <ExternalAvatar name={p.name} photo={labs.participantPhotos ? p.photo : undefined} /> : nicknameOnly
              ? <span className="nickname-badge" style={{ backgroundColor: p.color }} translate="no">{nicknameInitial(p.name)}</span>
              : <img src={catFor(p.id)} alt="" draggable={false} />}
          </button>
        ))}
        {!peersOpen && peers.length > 5 && (
          <button className="avatar peers-more" title="Показать всех" aria-label={`Ещё ${peers.length - 5}`} onClick={() => setPeersOpen(true)}>+{peers.length - 5}</button>
        )}
      </div>}
      <div ref={zoomSort.ref as React.RefObject<HTMLDivElement>} className={`bar zoom sortable ${docked ? 'docked' : ''} ${zoomSort.sorting ? 'sorting' : ''}`} {...zoomSort.container}
        style={zoomBar.style}
        onPointerDown={(e) => { if (!zoomBar.grip.onPointerDown(e)) zoomSort.container.onPointerDown(e); }}
        onPointerMove={(e) => { if (!zoomSort.sorting) zoomBar.grip.onPointerMove(e); }}
        onPointerLeave={zoomBar.grip.onPointerLeave}>
        {zoomSort.renderFit({
        people: <div className="avatars">
          <button key={hideTip} className="avatar me" title={hideTip}
            aria-label="Скрыть панели" onPointerEnter={() => setMeHover(true)} onPointerLeave={() => setMeHover(false)} onClick={clickCat}>
            <img src={meHover ? emojiUrl('emoji-70') ?? catFor() : catFor()} alt="" draggable={false} />
          </button>
        </div>,
        sep: <div className="sep" />,
        map: labs.boardMap ? <button className={`ib ${minimap ? 'on' : ''}`} title="Карта доски" aria-label="Карта доски" aria-pressed={minimap} aria-controls={minimap ? 'board-minimap' : undefined} data-minimap-toggle
          onClick={() => { setMinimap(!minimap); setPop(null); }}><PanelIcon name="location" /></button> : undefined,
        'zoom-out': labs.zoomButtons ? <button className="ib" title="Отдалить (−)" aria-label="Отдалить" onClick={() => editor.zoomCenter(1 / 1.25)}><PanelIcon name="zoom-out" /></button> : undefined,
        zoom: <button className={ui.zoomLocked ? 'zpct solid-on' : 'zpct'} aria-pressed={ui.zoomLocked}
          title="Масштаб"
          onContextMenu={e => e.preventDefault()} {...zoomHold}>{Math.round(ui.cam.z * 100)}%</button>,
        'zoom-in': labs.zoomButtons ? <button className="ib" title="Приблизить (+)" aria-label="Приблизить" onClick={() => editor.zoomCenter(1.25)}><PanelIcon name="zoom-in" /></button> : undefined,
        fit: <button className="ib fit" title="Показать всё (1)" aria-label="Показать всё" onClick={() => editor.fit()}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); toggleTheme(); }}><PanelIcon name="screen" /></button>,
        comment: labs.comments ? <button className={`ib ${ui.tool === 'comment' ? 'on solid-on comment-active' : ''}`} title="Комментарии на доске (C)" aria-label="Комментарии на доске" aria-pressed={ui.tool === 'comment'}
          onClick={() => { setPop(null); setMinimap(false); editor.setTool(ui.tool === 'comment' ? 'select' : 'comment'); }}><PanelIcon name={ui.tool === 'comment' ? 'note-comment-solid' : 'note-comment'} /></button> : undefined,
        // A component can't take the ref, so the dock button sits in a wrapper.
        dock: <span className="sort-wrap"><DockButton edge="bottom" docked={docked} onToggle={toggleDock} /></span>,
        }, zoomBar.space, zoomBar.place)}
      </div>

      {labs.boardMap && minimap && <Minimap editor={editor} items={editor.shown()} onClose={closeMinimap} />}
      <FramePeek editor={editor} board={board} />
      {labs.presentation && !editor.looking && <SlideControls editor={editor} />}
      {cleared && <ClearFx key={cleared} onDone={endCleared} />}
      <Tooltips />
      <FormulaHost editor={editor} />
      <Labs editor={editor} conn={conn} docked={docked} tool={ui.tool} onAI={provider ? () => openChat(contextId(editor.selection),'menu') : undefined} />

      {/* Typing in a table cell, the panel shows and sets that cell's own formatting. */}
      {/* A basic sticker's panel once its text is being typed, not on just picking it. */}
      {panelItem && <TextPanel editor={editor} item={panelItem} leaving={!panelOn} after={performance.now() - overWent.current.at < PANEL_OUT} dock={tShape?.dock}
        session={panelDragSession.current}
        onBack={tShape ? () => { if (tMode) closeTextPanel(); } : undefined} />}

      {/* Hidden while typing, but for a mind map node, which opens for typing on a single click, and a task
          but its description (its text panel there), so it doesn't come and go as its parts are typed in. */}
      {/* "Панель над элементом" (src/labs): over what's picked instead, but where it'd be in the way there (see panelPlace). */}
      {staysTyping && !tMode && (!labs.panelOver || place === 'bottom') && <SelectionPanel editor={editor} items={selItems} cells={ui.cells} linkCount={linkCount} docked={docked} session={panelDragSession.current} onText={toText} />}
      {/* Something else picked: the one by the last fades out, a new one comes in by it once that's gone. */}
      {overOn && place === 'over' && <SelectionPanel key={`over:${overKey.current}`} editor={editor} items={selItems} cells={ui.cells} linkCount={0} docked={false} over after={!!panelItem || swapped} session={panelDragSession.current} onText={toText} />}
      {/* «Форма» (src/labs): its fields over it while it's picked, not filled, nor moved. */}
      {selItems.length === 1 && selItems[0].form && !selItems[0].fd && !ui.moving && <FormFields editor={editor} item={selItems[0]} zoom={ui.cam.z} />}
      {/* «Канбан» (src/labs): a stage's menu, by a click on its pill. */}
      {labs.kanban && <KanbanStage editor={editor} zoom={ui.cam.z} />}
      {/* «Голосование» (src/labs): its fields over it while it's being set up, picked, by who put it there. */}
      {selItems.length === 1 && selItems[0].poll && selItems[0].pd && isAuthor(selItems[0]) && !ui.moving && <PollFields editor={editor} item={selItems[0]} zoom={ui.cam.z} />}
      {/* A table cell is typed into as if it were an item of its own, the size of the cell. */}
      {labs.todoList && <TodoHover editor={editor} />}
      {editing && (editing.todo ? <TodoField key={`${editing.id}:${ui.editingCell}:${editor.todoDraft?.after ?? todoRows(editing)[ui.editingCell ?? 0]?.id ?? ""}:${editor.todoPart ?? ""}`} editor={editor} item={editing} index={ui.editingCell ?? 0} />
        : editing.type === 'table' && ui.editingCell !== null
        ? <TextEditor key={`${editing.id}:${ui.editingCell}`} editor={editor} item={cellItem(editing, ui.editingCell)} />
        // («Документ», src/labs: typed in as it looks.)
        : editing.type === 'page' && labs.docPage ? <RichEditor key={editing.id} editor={editor} item={editing} />
        : <TextEditor key={editing.type === 'task' || editing.hd ? `${editing.id}:${ui.editingCell}` : editing.id} editor={editor} item={editing} />)}
      {/* «Документ»: the page to go to typed in over its pager's number. */}
      {labs.docPage && <PageJump editor={editor} />}
      {/* A task's people and date, picked where its row was pressed. */}
      <CursorReplies key={boardId} editor={editor} conn={conn} showPeers={labs.cursors} />
      <TaskPop editor={editor} me={conn.me} peers={peers} />
      <TaskTipBubble />
      <TaskKeepPop editor={editor} />
      <TaskMenu editor={editor} />

      {pop === 'clear' && (
        <div ref={clearDialog} className="pop confirm message-pop" style={{ maxWidth: 'calc(100vw - 16px)' }} role="dialog" aria-label="Очистить доску">
          <p>{popupText('Удалить всё с доски у всех участников? Отменить можно через')} <b>Ctrl+Z</b></p>
          <div className="row">
            <button className="btn" onClick={() => setPop(null)}>Отмена</button>
            <button className="btn primary" onClick={() => { editor.clearBoard(); setPop(null); setCleared(Date.now()); }}>Очистить</button>
          </div>
        </div>
      )}

      {labs.quickCreate && !viewOnly && pop === 'quick' && quickAnchor.current && (
        <QuickCreate editor={editor} anchor={quickAnchor.current} onClose={() => setPop(null)}
          onPicker={openPicker} />
      )}

      {/* Asked before something goes that takes more with it (a component's last instance). */}
      {ask && (
        <div ref={askDialog} key={askAnchor ? 'anchored' : 'regular'} className={ask.messageLayout ? 'pop confirm message-pop' : 'pop confirm'} role="alertdialog" aria-label="Подтверждение"
          style={askAnchor ? { bottom: 'auto', maxWidth: 'calc(100vw - 16px)',
            ...(ask.beside && { width: ask.messageLayout ? 376 : undefined, maxHeight: 'calc(100vh - 16px)', overflowY: 'auto', whiteSpace: 'pre-line' }) } : ask.at ? {
          left: Math.min(Math.max(8, ask.at.x + 8), innerWidth - 302),
          top: Math.min(Math.max(8, ask.at.y + 12), innerHeight - 180),
        } : undefined}>
          {ask.input !== undefined && (
            <input className="confirm-input" autoFocus value={askValue} placeholder={ask.placeholder} aria-label={ask.placeholder} maxLength={ask.maxLength}
              onChange={(e) => setAskValue(e.target.value)} onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => { if (e.key === 'Enter') { ask.ok(askValue); setAsk(null); } else if (e.key === 'Escape') setAsk(null); }} />
          )}
          <p>{popupText(ask.text)}</p>
          {ask.check && (
            <label className="confirm-check"><input type="checkbox" checked={askChecked} onChange={(e) => setAskChecked(e.target.checked)} />{popupText(ask.check)}</label>
          )}
          <div className="row">
            {!ask.only && <button className="btn" onClick={() => setAsk(null)}>Отмена</button>}
            {ask.alt && <button className="btn" onClick={() => { ask.altRun?.(); if (askChecked) ask.ok(askValue, askChecked); setAsk(null); }}>{ask.alt}</button>}
            <button className={`btn primary ${ask.danger ? 'danger' : ''}`} onClick={() => { ask.ok(askValue, askChecked); setAsk(null); }}>{ask.action}</button>
          </div>
        </div>
      )}

      {provider && ai.chats.map(chat=>
        <Suspense key={JSON.stringify([boardId,conn.me.name,provider.id,chat.id])} fallback={null}>
          <Assistant minimized={dialog!=='ai'||ai.active!==chat.id} status={chat.status}
            onMinimize={()=>setDialog(null)} onStatus={status=>ai.status(chat.id,status)}
            entry={chatEntry} target={chat.target} options={ai.options} onSwitch={openChat}
            provider={provider} editor={editor} boardId={boardId} profile={conn.me.name}
            onClose={()=>{ai.close(chat.id);if(ai.active===chat.id) setDialog(null);}} />
        </Suspense>)}
      {dialog === 'profile' && <ProfileDialog name={conn.me.name} onRename={(n) => conn.rename(n)} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} dark={darkTheme} onDark={toggleTheme} />}

      {pop === 'name' && <NamePopover name={conn.me.name} onSave={(n) => { conn.rename(n); setPop(null); }} />}

      {pop === 'help' && <HelpPop />}

      {viewOnly && <div className="admin-view-only">{accessText('Только просмотр','View only')} · <a href="/">{accessText('На главную','Home')}</a></div>}
      {toast && <div className="pop toast" role="status">{toast}</div>}
      {note && (
        <div key={note.at} className={`pop toast with-btn ${note.top ? '' : 'bottom'}`} role="status">
          <span>{note.text}</span>
          {note.action && <button className="btn" onClick={() => { note.run(); setNote(null); }}>{note.action}</button>}
        </div>
      )}
      <input ref={boardFileInput} type="file" accept=".plnt" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void openBoardFile(f).then((why) => { if (why) setToast(why); });
      }} />
      {labs.csvImport && <input ref={importFileInput} type="file" accept=".csv,text/csv" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try {
          const entries = await readBoardCsv(f);
          const count = entries.length.toLocaleString(locale);
          const title = f.name.replace(/\.csv$/i, '').trim().slice(0, 30) || 'CSV';
          setAsk({
            text: locale === 'en'
              ? `Create a new board “${title}” from CSV? Objects (${count}) will be arranged in a grid. Only image captions will be imported.`
              : `Создать из CSV новую доску «${title}»? Объекты (${count}) расположатся сеткой. От изображений останутся только подписи.`,
            action: 'Импортировать',
            ok: async () => {
              const why = await openNewBoard(board => {
                board.setTitle(title);
                board.addImported(layoutCsv(entries));
              });
              if (why) setToast(why);
            },
          });
        } catch (error) {
          setToast(error instanceof Error && !(error instanceof DOMException) ? error.message : 'Не получилось прочитать файл');
        }
      }} />}
      {bare && (
        <button key={restoreTip} className={`cat-corner ${catCorner}`} title={restoreTip} aria-label={restoreTip}
          onPointerEnter={() => setMeHover(true)} onPointerLeave={() => setMeHover(false)}
          onClick={clickCat}>
          <img src={meHover ? emojiUrl('emoji-70') ?? catFor() : catFor()} alt="" draggable={false} />
        </button>
      )}
    </>
  );
}

function NamePopover({ name, onSave }: { name: string; onSave: (n: string) => void }) {
  const [v, setV] = useState(name);
  return (
    <form className="pop namepop" onSubmit={(e) => { e.preventDefault(); onSave(v); }}>
      <p>{popupText('Как вас подписать для остальных?')}</p>
      <input id="my-name" autoFocus value={v} maxLength={24} onChange={(e) => setV(e.target.value)} aria-label={nicknameOnly ? 'Никнейм' : 'Ваше имя'} />
      <div className="row"><button className="btn primary" type="submit">Сохранить</button></div>
    </form>
  );
}
