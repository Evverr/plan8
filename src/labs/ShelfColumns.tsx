import { Fragment, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type PointerEvent } from 'react';
import { currentLocale, interfaceText } from '../i18n/english';
import { readJSON, writeJSON } from '../storage';
import { PanelIcon } from '../ui/PanelIcon';
import { nameOf, tileThumb, type BoardEntry, type FolderEntry } from '../shelf/boards';
import './shelfColumns.css';

export function ShelfViewSwitch({ columns, onChange }: { columns: boolean; onChange: (columns: boolean) => void }) {
  const label = interfaceText(columns ? 'Показать плитками' : 'Показать колонками');
  return <span className="shelf-view-zone" data-tiles={!columns || undefined}>
    <button className="shelf-view-switch" type="button" aria-label={label} title={label}
      onClick={() => onChange(!columns)}><PanelIcon name={columns ? 'apps' : 'columns'} /></button>
  </span>;
}

const dates = {
  ru: new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' }),
  en: new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }),
};

const WIDTHS_KEY = 'planx-shelf-column-widths';
const FOLDERS_KEY = 'planx-shelf-open-folders';
const SCROLL_KEY = 'planx-shelf-column-scroll';

function rememberScroll(view: HTMLElement, columns: HTMLElement) {
  const lists = () => Array.from(columns.querySelectorAll<HTMLElement>('.sc-list'));
  const details = () => view.querySelector<HTMLElement>('.sc-details');
  const path = () => JSON.stringify(Array.from(columns.children, c => c.getAttribute('data-folder-id')));
  const saved = readJSON<{ path: string; left: number; tops: number[]; details: number }>(SCROLL_KEY);
  if (saved?.path === path() && Array.isArray(saved.tops)) {
    columns.setAttribute('data-wheel-scroll', '');
    columns.scrollLeft = saved.left;
    lists().forEach((list, i) => { list.scrollTop = saved.tops[i] ?? 0; });
    const info = details();
    if (info) info.scrollTop = saved.details;
  }
  const save = () => writeJSON(SCROLL_KEY, {
    path: path(), left: columns.scrollLeft, tops: lists().map(list => list.scrollTop), details: details()?.scrollTop ?? 0,
  });
  let timer: number;
  const moved = () => {
    clearTimeout(timer);
    timer = window.setTimeout(save, 150);
  };
  view.addEventListener('scroll', moved, true);
  window.addEventListener('pagehide', save);
  return () => {
    clearTimeout(timer);
    view.removeEventListener('scroll', moved, true);
    window.removeEventListener('pagehide', save);
    save();
  };
}

/** Root folders start open, subfolders closed. Switching the whole view off preserves both choices. */
export function useFolderExpansion(folders: FolderEntry[]) {
  const [choices, setChoices] = useState(() => readJSON<Record<string, boolean>>(FOLDERS_KEY) ?? {});
  const ids = new Set(folders.map(f => f.id));
  const isOpen = (folder: FolderEntry) => typeof choices[folder.id] === 'boolean'
    ? choices[folder.id] : !folder.parent || !ids.has(folder.parent);
  const toggle = (folder: FolderEntry) => {
    const next = { ...choices, [folder.id]: !isOpen(folder) };
    writeJSON(FOLDERS_KEY, next);
    setChoices(next);
  };
  return { isOpen, toggle };
}

export function FolderToggle({ folder, open, onToggle }: { folder: FolderEntry; open: boolean; onToggle: () => void }) {
  const label = interfaceText(open ? 'Свернуть папку' : 'Развернуть папку');
  return <button type="button" className="sc-folder-toggle" aria-expanded={open}
    aria-label={label + ' «' + nameOf(folder) + '»'} title={label} onClick={onToggle}>
    <PanelIcon name="chevron-down" />
  </button>;
}
const listWidth = (list: HTMLElement) => list.getBoundingClientRect().width - parseFloat(getComputedStyle(list).paddingRight);
const minimumWidth = (view: HTMLElement) => Math.min(168, Math.floor(view.clientWidth * .38));

function sizeColumn(column: HTMLElement, total: number, width?: number) {
  if (width !== undefined) column.style.width = width + 'px';
  const percent = Math.round(100 * (width ?? column.offsetWidth) / total);
  column.querySelector('.sc-divider')?.setAttribute('aria-valuenow', String(percent));
}

export function ColumnItem({ folder, tree, color, title, time }: { folder?: boolean; tree?: boolean; color?: string; title: string; time: number }) {
  return <>
    <span className={folder ? 'sc-folder' : 'sc-page'} style={color ? { color } : undefined} aria-hidden="true" />
    <span className="sc-title" translate="no" title={title}>{title}</span>
    {time > 0 && <time>{dates[currentLocale()].format(time)}</time>}
    {folder && !tree && <PanelIcon name="chevron-down" className="sc-arrow" />}
  </>;
}

type Props = {
  path: FolderEntry[];
  loaded: boolean;
  folders: FolderEntry[];
  boards: BoardEntry[];
  preview?: BoardEntry;
  previewFolder?: FolderEntry;
  dark: boolean;
  expanded: boolean;
  isOpen: (folder: FolderEntry) => boolean;
  onExpand: (expanded: boolean) => void;
  folderRow: (folder: FolderEntry, index: number, siblings: FolderEntry[]) => ReactNode;
  boardRow: (board: BoardEntry) => ReactNode;
  status: ReactNode;
  actions: (folder: FolderEntry | null) => ReactNode;
  menu: string | null;
  onMenu: (key: string) => void;
  columnDrop: (id: string | null) => HTMLAttributes<HTMLDivElement>;
};

function ColumnDetails({ path, folders, boards, preview, previewFolder, dark }: Pick<Props, 'path' | 'folders' | 'boards' | 'preview' | 'previewFolder' | 'dark'>) {
  const item = preview ?? previewFolder ?? path.at(-1);
  if (!item) return null;
  const date = new Intl.DateTimeFormat(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
  const thumb = preview && tileThumb(preview.id, dark);
  return <aside key={item.id} className="sc-details" aria-live="polite">
    {preview && <div className="sc-preview" data-board-preview="" data-preview-ids={preview.items ? preview.id : undefined}>
      {thumb ? <img src={thumb} alt={interfaceText('Предпросмотр доски')} draggable={false} />
        : <span>{preview.items ? 'Предпросмотр пока недоступен' : 'Пустая доска'}</span>}
    </div>}
    <h2><span translate="no">{nameOf(item)}</span></h2>
    <h3>Информация</h3>
    <dl>
      {preview ? <><dt>Элементы</dt><dd>{preview.items}</dd></> : <>
        <dt>Доски</dt><dd>{boards.filter(b => b.folder === item.id).length}</dd>
        <dt>Вложенные папки</dt><dd>{folders.filter(f => f.parent === item.id).length}</dd>
      </>}
      {item.created > 0 && <><dt>Дата создания</dt><dd>{date.format(item.created)}</dd></>}
      {preview && preview.edited > 0 && <><dt>Дата изменения</dt><dd>{date.format(preview.edited)}</dd></>}
      {item.opened > 0 && <><dt>Последнее открытие</dt><dd>{date.format(item.opened)}</dd></>}
    </dl>
  </aside>;
}

export function ShelfColumns(props: Props) {
  const { path, folders, boards, expanded, onExpand, folderRow, boardRow, actions, menu, onMenu, columnDrop } = props;
  const browser = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const widths = useRef<number[]>([]);
  const drag = useRef<{ pointer: number; x: number; changed: boolean; move: (delta: number) => boolean } | null>(null);
  const anchor = useRef({ x: 0, y: 0 });
  const here = path.at(-1)?.id;
  const [hovered, setHovered] = useState<string | null>();
  const actionColumn = hovered === null || path.some(folder => folder.id === hovered)
    ? hovered : expanded ? null : here ?? null;

  useLayoutEffect(() => {
    const saved = readJSON<unknown>(WIDTHS_KEY);
    if (Array.isArray(saved) && saved.every(w => Number.isFinite(w) && w > 0)) widths.current = saved;
  }, []);

  // Remember the columns leading up to the divider too, so it stays in place
  // when opening a folder changes the default column width.
  const remember = (handle: HTMLButtonElement) => {
    const index = Number(handle.dataset.index);
    const columns = root.current!.children;
    for (let i = 0; i <= index + 1 && i < columns.length; i++) {
      if (i >= index || widths.current[i] === undefined) widths.current[i] = columns[i].getBoundingClientRect().width;
    }
    writeJSON(WIDTHS_KEY, widths.current);
  };

  const resize = (handle: HTMLButtonElement) => {
    const view = browser.current!, list = root.current!;
    const left = handle.parentElement!, right = left.nextElementSibling as HTMLElement | null;
    const start = left.getBoundingClientRect().width;
    const total = listWidth(list);
    const available = view.clientWidth;
    const neighbor = right ? right.getBoundingClientRect().width : available - total;
    const min = minimumWidth(view);
    return (delta: number) => {
      const change = Math.max(min - start, Math.min(neighbor - min, delta));
      sizeColumn(left, available, start + change);
      if (right) {
        sizeColumn(right, available, neighbor - change);
      } else {
        view.style.gridTemplateColumns = `${total + change}px minmax(0, 1fr)`;
      }
      return change !== 0;
    };
  };
  const startResize = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { pointer: e.pointerId, x: e.clientX, changed: false, move: resize(e.currentTarget) };
  };
  useLayoutEffect(() => {
    const el = root.current!, view = browser.current!;
    const reveal = () => {
      const columns = Array.from(el.children) as HTMLElement[];
      const width = view.clientWidth;
      if (!width) return;
      if (widths.current.length) {
        view.style.removeProperty('grid-template-columns');
        const count = Number(getComputedStyle(view).getPropertyValue('--sc-count'));
        const min = minimumWidth(view);
        const limit = width - min;
        const saved = widths.current.slice(columns.length - count, columns.length);
        const remaining = limit - saved.reduce((sum, w) => sum + Math.max(min, w), 0);
        const base = saved.length < count ? Math.min(listWidth(el) / count, remaining / (count - saved.length)) : min;
        const desired = columns.map((_, i) => Math.max(min, Math.min(limit, widths.current[i] ?? base)));
        const visible = desired.slice(-count).reduce((sum, w) => sum + w, 0);
        const available = limit - min * count;
        const scale = visible > limit ? available / (visible - min * count) : 1;
        columns.forEach((column, i) => {
          sizeColumn(column, width, min + (desired[i] - min) * scale);
        });
        view.style.gridTemplateColumns = `${Math.min(visible, limit)}px minmax(0, 1fr)`;
      } else columns.forEach(column => sizeColumn(column, width));
      el.scrollLeft = el.scrollWidth;
      for (const active of el.querySelectorAll<HTMLElement>('.sc-link[aria-current]')) {
        const column = active.closest<HTMLElement>('.sc-list')!;
        const rect = active.getBoundingClientRect(), bounds = column.getBoundingClientRect();
        if (rect.top < bounds.top) column.scrollTop += rect.top - bounds.top;
        if (rect.bottom > bounds.bottom) column.scrollTop += rect.bottom - bounds.bottom;
      }
    };
    reveal();
    let width = view.clientWidth, height = view.clientHeight;
    const observer = new ResizeObserver(() => {
      if (width === view.clientWidth && height === view.clientHeight) return;
      width = view.clientWidth;
      height = view.clientHeight;
      reveal();
    });
    observer.observe(view);
    return () => observer.disconnect();
  }, [here, path.length, expanded, props.loaded]);

  useLayoutEffect(() => {
    if (props.loaded) return rememberScroll(browser.current!, root.current!);
  }, [props.loaded]);

  useLayoutEffect(() => {
    const view = browser.current!, columns = root.current!;
    const wheel = (e: WheelEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !e.cancelable ||
        (e.target instanceof Element && e.target.closest('.tile-menu'))) return;
      if (!e.shiftKey) {
        if (e.deltaX) columns.removeAttribute('data-wheel-scroll');
        return;
      }
      // Some browsers already turn Shift + wheel into a horizontal delta.
      const delta = e.deltaX || e.deltaY;
      if (!delta || columns.scrollWidth <= columns.clientWidth) return;
      e.preventDefault();
      const unit = e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? columns.clientWidth
        : e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : 1;
      // Otherwise proximity snapping can undo every small wheel tick.
      columns.setAttribute('data-wheel-scroll', '');
      columns.scrollLeft += delta * unit;
    };
    view.addEventListener('wheel', wheel, { passive: false });
    return () => view.removeEventListener('wheel', wheel);
  }, []);

  // Keep the existing actions menu inside the viewport even in a scrolled column.
  useLayoutEffect(() => {
    if (!menu) return;
    const panel = root.current?.querySelector<HTMLElement>('.tile-menu');
    const row = panel?.parentElement;
    if (!panel || !row) return;
    const position = () => {
      const r = row.getBoundingClientRect();
      const x = r.left + anchor.current.x, y = r.top + anchor.current.y;
      const fit = (at: number, size: number, limit: number) =>
        Math.max(8, Math.min(limit - size - 8, at + size + 8 > limit ? at - size : at));
      panel.style.left = fit(x, panel.offsetWidth, innerWidth) + 'px';
      panel.style.top = fit(y, panel.offsetHeight, innerHeight) + 'px';
    };
    position();
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [menu]);

  const ids = new Set(folders.map(f => f.id));
  const parent = (id?: string | null) => id && ids.has(id) ? id : null;
  const byFolder = new Map<string | null, BoardEntry[]>();
  for (const board of boards) {
    const id = parent(board.folder);
    const list = byFolder.get(id);
    if (list) list.push(board);
    else byFolder.set(id, [board]);
  }
  const expandLabel = interfaceText(expanded ? 'Свернуть папки в корне' : 'Развернуть папки в корне');
  const rows = (id: string | null): ReactNode => {
    const siblings = folders.filter(f => parent(f.parent) === id);
    return <>
      {siblings.map((folder, i) => <Fragment key={folder.id}>
        {folderRow(folder, i, siblings)}
        {expanded && props.isOpen(folder) && <div className="sc-children">{rows(folder.id)}</div>}
      </Fragment>)}
      {byFolder.get(id)?.map(boardRow)}
    </>;
  };
  return <div className="sc-browser" ref={browser} data-depth={Math.min(2, path.length)} data-tree={expanded || undefined}>
    <div className="shelf-columns" ref={root} onPointerDown={e => {
      if (e.pointerType === 'touch') e.currentTarget.removeAttribute('data-wheel-scroll');
    }} onContextMenu={e => {
      if (!(e.target instanceof Element) || e.target.closest('.tile-menu')) return;
      const row = e.target.closest('.sc-row');
      const key = row?.querySelector<HTMLElement>('.sc-link')?.dataset.shelfItem;
      if (!row || !key) return;
      e.preventDefault();
      const rect = row.getBoundingClientRect();
      anchor.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      onMenu(key);
    }}>
      {[null, ...path].map((level, index) => {
        const id = level?.id ?? null;
        return <div className="sc-column" key={id ? 'folder:' + id : 'root'} role="group" {...columnDrop(id)}
          onPointerEnter={() => setHovered(id)}
          aria-label={level ? nameOf(level) : interfaceText('Папки')}>
          <div className="sc-list">
            {rows(id)}
            {index === (expanded ? 0 : path.length) && props.status}
          </div>
          <div className="sc-footer">
            {index === 0 && <button type="button" className="sc-expand" aria-expanded={expanded}
              aria-label={expandLabel} title={expandLabel} onClick={() => onExpand(!expanded)}>
              <PanelIcon name="chevron-down" />
            </button>}
            <div className="sc-actions" {...(actionColumn === id ? {} : { inert: '' })}>{actions(level)}</div>
          </div>
          <button type="button" className="sc-divider" role="separator" aria-orientation="vertical"
            aria-label={interfaceText('Ширина колонки')} data-index={index}
            onPointerDown={startResize}
            onPointerMove={e => {
              const d = drag.current;
              if (d?.pointer === e.pointerId) d.changed = d.move(e.clientX - d.x);
            }}
            onLostPointerCapture={e => {
              if (drag.current?.pointer !== e.pointerId) return;
              if (drag.current.changed) remember(e.currentTarget);
              drag.current = null;
            }}
            onKeyDown={e => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              if (resize(e.currentTarget)(e.key === 'ArrowLeft' ? -8 : 8)) remember(e.currentTarget);
            }} />
        </div>;
      })}
    </div>
    <ColumnDetails {...props} />
  </div>;
}
