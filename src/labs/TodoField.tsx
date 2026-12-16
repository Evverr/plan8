import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { interfaceText } from '../i18n/english';
import { widthOf } from '../canvas/task';
import { Glyph } from '../ui/glyphs';
import { PanelIcon } from '../ui/PanelIcon';
import { layerRoot } from './sideViewport';
import { darkThemeOn } from './theme';
import { pageShown } from './docPage';
import { addTodoPage, canAddTodoPage, deleteTodoPage, hasTodoPageMenu, todoRows, afterBranch, todoDark, editTodo, editTodoHeading, todoIndex, todoIndent, todoPatch, TODO_LEFT, todoLayout, todoView } from './todo';
import more from './todo/more.svg';
import './todo/field.css';

function todoBox(editor: Editor, item: Item) {
  const z = editor.cam.z;
  const r = editor.canvas?.getBoundingClientRect();
  if (!r) return null;
  // Keep the fractional camera offset in the transform, as on the canvas.
  const x = r.left + editor.cam.x + (item.x + item.w / 2) * z;
  const y = r.top + editor.cam.y + (item.y + item.h / 2) * z;
  return {
    left: 0, top: 0,
    caretColor: todoDark(item, darkThemeOn()) ? '#e7eaf0' : '#333',
    width: item.w, height: item.h, transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${z}) rotate(${item.rot ?? 0}deg)`,
  };
}

function previewWidth(labels: string[], heading: boolean) {
  return Math.ceil(labels.reduce((w, label) => Math.max(w, widthOf(label, heading ? 18 : 14, 400)), 0)) + 14;
}

// Leave pointer handling to the board so hover never steals focus or blocks a drag.
function todoPreview(editor: Editor) {
  const hit = editor.hotPlus?.match(/^todo:(add|pageMore|check|text|textGap|more|heading|headingGap|headingMore):(.+):(\d+)$/);
  const gesture = editor.gesture;
  if (!hit || editor.byFinger || editor.tool !== 'select' ||
    (gesture && (gesture.type !== 'todoDrag' || gesture.dy !== undefined))) return null;
  const [, part, id, pos] = hit;
  const item = editor.board.get(id);
  if (!item?.todo) return null;
  const index = Number(pos), adding = part === 'add' || part === 'pageMore';
  const heading = part.startsWith('heading');
  const rows = todoRows(todoView(editor, item));
  // On an empty page the plus is below the first field, even though both have index 0.
  const emptyPlus = adding && !rows.length;
  if (id === editor.editingId && index === editor.editingCell && editor.editingTodoHeading === heading &&
      (!emptyPlus || editor.todoPart === 'pageMore')) return null;
  const menu = adding ? hasTodoPageMenu(item, rows) : !!rows[index];
  if (!rows.length && (part === 'check' || (adding && !menu))) return null;
  const layout = todoLayout(rows, item.w), line = layout.lines.find(line => line.i === index);
  const box = emptyPlus ? undefined : heading ? line?.heading : line;
  const top = box?.top ?? (adding ? layout.plusTop : undefined);
  const maxWidth = adding || !box || !rows.length ? undefined : previewWidth(box.labels, heading);
  const row = rows[index], style = todoBox(editor, item);
  if (!style || top === undefined) return null;
  return {
    key: `${id}:${index}:${heading}:${adding}`, id, index, heading, style, dark: todoDark(item, darkThemeOn()),
    rowStyle: { top, height: box?.height, left: TODO_LEFT + todoIndent(item.w, row?.depth) },
    maxWidth, highlight: (adding && !emptyPlus) || part === 'text' || part === 'heading', value: (heading ? row?.heading : row?.text) ?? '',
    menu, hot: part === 'more' || part === 'headingMore' || part === 'pageMore',
  };
}

export function TodoHover({ editor }: { editor: Editor }) {
  const current = todoPreview(editor);
  // Keep the preview mounted until both the field and the slower dots have faded.
  const [recent, setRecent] = useState<NonNullable<typeof current>[]>([]);
  useLayoutEffect(() => {
    if (current) setRecent(rows => [...rows.filter(r => r.key !== current.key), current]);
    if (!recent.length) return;
    const timer = setTimeout(() => setRecent(rows => rows.filter(r => r.key === current?.key)), 200);
    return () => clearTimeout(timer);
  }, [current?.key]);

  const rows = recent.filter(r => !(editor.gesture?.type === 'drag' && editor.gesture.orig.has(r.id)) &&
    r.key !== current?.key && !(editor.editingId === r.id &&
    editor.editingCell === r.index && editor.editingTodoHeading === r.heading));
  if (current) rows.push(current);
  if (!rows.length) return null;
  return createPortal(rows.map(r => {
    const active = r === current;
    return <div key={r.key} className={active ? 'todo-field todo-hover' : 'todo-field todo-fading'} data-dark={r.dark} style={r.style} aria-hidden="true">
      <div className={r.heading ? 'todo-row todo-heading' : 'todo-row'} style={r.rowStyle}>
        <textarea rows={1} className="form-field" readOnly tabIndex={-1} style={{ maxWidth: r.maxWidth, opacity: r.highlight ? undefined : 0 }} value={r.value} />
        {r.menu && <span className={`todo-more ${r.hot ? 'hot' : ''}`}><img alt="" src={more} /></span>}
      </div>
    </div>;
  }), layerRoot());
}

export function TodoField({ editor, item, index }: { editor: Editor; item: Item; index: number }) {
  const draft = editor.todoDraft;
  const pageMenu = editor.todoPart === 'pageMore';
  const original = useRef(draft || pageMenu ? undefined : todoRows(item)[index]).current;
  const heading = editor.editingTodoHeading;
  const menuLabel = pageMenu ? interfaceText('Действия со страницей') : heading ? interfaceText('Действия с заголовком') : interfaceText('Действия с пунктом');
  const [value, setValue] = useState((heading ? original?.heading : original?.text) ?? '');
  const [open, setOpen] = useState(pageMenu || editor.todoPart === 'more' || editor.todoPart === 'headingMore');
  const input = useRef<HTMLTextAreaElement>(null), button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const press = useRef<{ x: number; y: number; pointer: number } | undefined>(undefined);
  const filled = !!value.trim();
  const finish = (action: 'save' | 'cancel' | 'duplicate' | 'delete' | 'next' | 'child' | 'heading') => {
    if (done.current || editor.editingId !== item.id || editor.editingCell !== index) return;
    done.current = true;
    const current = editor.board.get(item.id);
    if (!pageMenu && action !== 'cancel' && current?.todo) {
      const saved = todoRows(current);
      const text = input.current?.value.trim() ?? '';
      const i = todoIndex(saved, original?.id, draft);
      if (heading) {
        const todo = editTodoHeading(saved, i, text, action === 'duplicate' || action === 'delete' ? action : 'save');
        if (todo !== saved) editor.board.update(item.id, todoPatch(current, todo));
        editor.finishTodo(action === 'next' && i >= 0 && todo[i]?.id === original?.id ? i : null);
        return;
      }
      const advance = action === 'next' || action === 'child' || action === 'heading';
      let rows = editTodo(saved, original?.id, text, advance ? 'save' : action, draft);
      if (action === 'child' && rows[i]?.collapsed) {
        rows = rows.slice();
        rows[i] = { ...rows[i], collapsed: false };
      }
      if (rows !== saved) editor.board.update(item.id, todoPatch(current, rows));
      if (advance && text) {
        if (i >= 0) {
          if (action === 'heading') {
            editor.startEditing(item.id, i, 'end', 'heading');
            return;
          }
          const child = action === 'child';
          const level = rows[i].depth ?? 0;
          // Shift+Tab starts an insertion run. Each new draft continues it at the same depth.
          const insertAfter = editor.todoPart === 'insertAfter' || !!draft || level > 0;
          const next = !child && (insertAfter || rows[i].collapsed) ? afterBranch(rows, i) : i + 1;
          const insert = child || insertAfter || next === rows.length;
          editor.finishTodo(next, insert ? { after: rows[next - 1].id, depth: child ? level + 1 : level } : undefined);
          return;
        }
      }
    }
    editor.finishTodo();
  };

  useLayoutEffect(() => {
    const commit = () => finish('save');
    window.addEventListener('planx:commit-edit', commit);
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange(value.length, value.length);
    return () => window.removeEventListener('planx:commit-edit', commit);
  }, [item.id, index]);
  useLayoutEffect(() => {
    if (!open) return;
    const box = button.current?.getBoundingClientRect(), el = menu.current;
    if (!box || !el) return;
    el.style.left = Math.max(8, Math.min(box.left, innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = Math.max(8, box.bottom + el.offsetHeight + 12 < innerHeight ? box.bottom + 4 : box.top - el.offsetHeight - 4) + 'px';
  });

  const style = todoBox(editor, item);
  const visibleRows = todoRows(todoView(editor, item));
  const canAddPage = pageMenu && canAddTodoPage(visibleRows);
  const page = pageMenu ? pageShown(item) : 0;
  const { lines, plusTop } = todoLayout(visibleRows, item.w);
  const line = lines.find(line => line.i === index);
  // Expand only the outline. The textarea needs its full width even on the first keystroke.
  const [fromWidth] = useState(() => {
    const box = heading ? line?.heading : line;
    if (!box || !value || editor.hotPlus !== `todo:${heading ? 'heading' : 'text'}:${item.id}:${index}`) return;
    return previewWidth(box.labels, heading);
  });
  const tabToTask = (back: boolean) => {
    // Find the destination before saving. An empty draft or a deleted task can shift its index.
    const step = back ? -1 : 1;
    const start = lines.findIndex(l => l.i === index);
    for (let n = heading && !back ? start : start + step; lines[n]; n += step) {
      const task = visibleRows[lines[n].i];
      if (!task?.text || !task.id) continue;
      finish('save');
      const current = editor.board.get(item.id);
      const next = current?.todo && todoRows(current).findIndex(row => row.id === task.id);
      if (next !== undefined && next >= 0) editor.startEditing(item.id, next, 'end', back ? 'insertAfter' : undefined);
      return;
    }
  };
  const box = pageMenu && (!line || !visibleRows.length) ? { top: plusTop, height: 32 } : heading ? line?.heading : line;
  if (!style || !box) return null;
  const label = heading ? 'Заголовок' : 'Сделать';
  return createPortal(
    <div className="todo-field" data-dark={todoDark(item, darkThemeOn())} style={style}
      onPointerDown={e => e.stopPropagation()}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget) && !menu.current?.contains(e.relatedTarget)) finish('save'); }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || (e.key === 'Tab' && e.target === button.current))) {
          e.preventDefault();
          const items = Array.from(menu.current!.querySelectorAll('button'));
          const from = items.indexOf(e.target as HTMLButtonElement);
          const prev = e.key === 'ArrowUp' || e.shiftKey;
          items[from < 0 ? (prev ? items.length - 1 : 0) : (from + (prev ? -1 : 1) + items.length) % items.length].focus();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (open && !pageMenu) { setOpen(false); input.current?.focus(); } else finish('cancel');
        } else if (e.key === 'Tab' && !open && e.target === input.current && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          tabToTask(e.shiftKey);
        } else if (e.key === 'Enter' && e.target === input.current) {
          if (pageMenu) {
            e.preventDefault();
            if (canAddPage) addTodoPage(editor, item.id);
            else menu.current?.querySelector('button')?.focus();
          } else if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            // Use native text insertion to preserve the selection and undo history.
            document.execCommand('insertText', false, '\n');
          } else if (!e.shiftKey && !e.altKey) {
            e.preventDefault();
            finish('next');
          }
        }
      }}>
      <div className={heading ? "todo-row todo-heading" : "todo-row"} data-expand={fromWidth ? true : undefined}
        style={{ top: box.top, height: box.height, left: TODO_LEFT + todoIndent(item.w, draft?.depth ?? original?.depth),
          ...fromWidth && { '--todo-from': fromWidth + 'px' } }}
        onDragStart={e => e.preventDefault()}
        onPointerDown={e => {
          if (e.button || e.shiftKey || e.metaKey || e.altKey || e.ctrlKey) return;
          press.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId };
          (e.target as Element).setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          const from = press.current;
          if (!from || from.pointer !== e.pointerId || !(e.buttons & 1)) return;
          const dx = Math.abs(e.clientX - from.x), dy = Math.abs(e.clientY - from.y);
          if (Math.hypot(dx, dy) < 4) return;
          press.current = undefined;
          // Keep horizontal text selection in the active field.
          if (e.target === input.current && dx > dy && input.current.selectionStart !== input.current.selectionEnd) return;
          editor.dragFromText(item.id, from, e.nativeEvent);
        }}
        onPointerUp={() => { press.current = undefined; }}
        onPointerCancel={() => { press.current = undefined; }}>
        <textarea rows={1} ref={input} className="form-field" value={value} data-canvas-hint={!visibleRows.length || undefined}
          placeholder={pageMenu ? undefined : interfaceText(label)} aria-label={interfaceText(label)}
          readOnly={pageMenu} onPointerDown={() => pageMenu ? editor.startEditing(item.id, index, 'end') : setOpen(false)}
          onChange={e => { editor.todoText = e.currentTarget.value; setValue(editor.todoText); setOpen(false); editor.requestRender(); }} />
        <button ref={button} className="todo-more" aria-label={menuLabel} aria-haspopup="menu" aria-expanded={open}
          disabled={!filled && !pageMenu} onPointerDown={e => e.preventDefault()} onClick={() => pageMenu ? finish('cancel') : setOpen(!open)}>
          <img alt="" src={more} />
        </button>
      </div>
      {open && createPortal(
        <div ref={menu} className="board-menu todo-menu" role="menu" aria-label={menuLabel} onPointerDown={e => e.preventDefault()}>
          {pageMenu ? <>
            {canAddPage && <button className="menu-row" role="menuitem" onClick={() => addTodoPage(editor, item.id)}>
              <PanelIcon name="plus" className="menu-icon" />Добавить страницу
            </button>}
            {page > 0 && <button className="menu-row" role="menuitem" onClick={() => deleteTodoPage(editor, item.id, page)}>
              <Glyph id="trashcan" className="menu-icon" />Удалить страницу
            </button>}
          </> : <>
            {!heading && !(draft?.depth ?? original?.depth) && <button className="menu-row" role="menuitem" onClick={() => finish('heading')}><Glyph id="text" className="menu-icon" />Заголовок</button>}
            {!heading && <button className="menu-row" role="menuitem" onClick={() => finish('child')}><Glyph id="branch-network" className="menu-icon" />Подпункт</button>}
            {heading && <button className="menu-row" role="menuitem" onClick={() => finish('duplicate')}><PanelIcon name="duplicate" className="menu-icon" />Дублировать</button>}
            <button className="menu-row" role="menuitem" onClick={() => finish('delete')}><Glyph id="trashcan" className="menu-icon" />Удалить</button>
          </>}
        </div>, layerRoot())}
    </div>, layerRoot());
}
