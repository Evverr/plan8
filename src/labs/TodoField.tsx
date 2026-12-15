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
import { addTodoPage, canAddTodoPage, todoRows, afterBranch, todoDark, editTodo, editTodoHeading, todoIndex, todoIndent, todoPatch, RING_ALPHA, TODO_LEFT, todoLayout, todoView } from './todo';
import circle from './todo/circle.svg';
import more from './todo/more.svg';
import './todo/field.css';

function todoBox(editor: Editor, item: Item) {
  const z = editor.cam.z;
  const r = editor.canvas?.getBoundingClientRect();
  if (!r) return null;
  return {
    left: r.left + editor.cam.x + (item.x + item.w / 2) * z, top: r.top + editor.cam.y + (item.y + item.h / 2) * z,
    color: todoDark(item, darkThemeOn()) ? '#e7eaf0' : '#333',
    width: item.w, height: item.h, transform: `translate(-50%, -50%) scale(${z}) rotate(${item.rot ?? 0}deg)`,
  };
}

// Leave pointer handling to the board so hover never steals focus or blocks a drag.
export function TodoHover({ editor }: { editor: Editor }) {
  const hit = editor.hotPlus?.match(/^todo:(add|pageMore|text|more|heading|headingMore):(.+):(\d+)$/);
  if (!hit || editor.byFinger || editor.tool !== 'select' || editor.gesture) return null;
  const [, part, id, pos] = hit;
  const item = editor.board.get(id);
  if (!item?.todo) return null;
  const index = Number(pos), adding = part === 'add' || part === 'pageMore';
  const heading = part === 'heading' || part === 'headingMore';
  if (id === editor.editingId && index === editor.editingCell && editor.editingTodoHeading === heading) return null;
  const rows = todoRows(todoView(editor, item)), layout = todoLayout(rows, item.w);
  const line = layout.lines.find(line => line.i === index);
  const box = heading ? line?.heading : line;
  const top = box?.top ?? (adding ? layout.plusTop : undefined);
  const maxWidth = adding || !box ? undefined
    : Math.ceil(box.labels.reduce((w, label) => Math.max(w, widthOf(label, heading ? 18 : 14, 400)), 0)) + 14;
  const row = rows[index], style = todoBox(editor, item);
  if (!style || top === undefined) return null;
  return createPortal(
    <div className="todo-field todo-hover" data-dark={todoDark(item, darkThemeOn())} style={style} aria-hidden="true">
      <div className={heading ? "todo-row todo-heading" : "todo-row"} style={{ top, height: box?.height, left: TODO_LEFT + todoIndent(item.w, row?.depth) }}>
        <textarea rows={1} className="form-field" readOnly tabIndex={-1} style={{ maxWidth }} value={(heading ? row?.heading : row?.text) ?? ''} placeholder={adding ? interfaceText('Сделать') : ''} />
        {(adding ? canAddTodoPage(rows) : row) && <span className={`todo-more ${part === 'more' || part === 'headingMore' || part === 'pageMore' ? 'hot' : ''}`}><img alt="" src={more} /></span>}
      </div>
    </div>, layerRoot());
}

export function TodoField({ editor, item, index }: { editor: Editor; item: Item; index: number }) {
  const draft = editor.todoDraft;
  const pageMenu = editor.todoPart === 'pageMore';
  const original = useRef(draft || pageMenu ? undefined : todoRows(item)[index]).current;
  const heading = editor.editingTodoHeading;
  const menuLabel = pageMenu ? interfaceText('Добавить страницу') : heading ? interfaceText('Действия с заголовком') : interfaceText('Действия с пунктом');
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
  const { lines, plusTop } = todoLayout(visibleRows, item.w);
  const line = lines.find(line => line.i === index);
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
  const box = heading ? line?.heading : line ?? (pageMenu ? { top: plusTop, height: 32 } : undefined);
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
            addTodoPage(editor, item.id);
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
      <div className={heading ? "todo-row todo-heading" : "todo-row"} style={{ top: box.top, height: box.height, left: TODO_LEFT + todoIndent(item.w, draft?.depth ?? original?.depth) }}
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
        {!heading && !pageMenu && (original?.done ? <Glyph id="circle-check-solid" className="todo-done" />
          : <img className="todo-ring" alt="" src={circle} style={{ opacity: RING_ALPHA }} />)}
        <textarea rows={1} ref={input} className="form-field" value={value} placeholder={interfaceText(label)} aria-label={interfaceText(label)}
          readOnly={pageMenu} onPointerDown={() => pageMenu ? editor.startEditing(item.id, index, 'end') : setOpen(false)}
          onChange={e => { editor.todoText = e.currentTarget.value; setValue(editor.todoText); setOpen(false); editor.requestRender(); }} />
        <button ref={button} className="todo-more" aria-label={menuLabel} aria-haspopup="menu" aria-expanded={open}
          disabled={!filled && !pageMenu} onPointerDown={e => e.preventDefault()} onClick={() => pageMenu ? finish('cancel') : setOpen(!open)}>
          <img alt="" src={more} />
        </button>
      </div>
      {open && createPortal(
        <div ref={menu} className="board-menu todo-menu" role="menu" aria-label={menuLabel} onPointerDown={e => e.preventDefault()}>
          {pageMenu ? <button className="menu-row" role="menuitem" onClick={() => addTodoPage(editor, item.id)}>
            <PanelIcon name="plus" className="menu-icon" />Добавить страницу
          </button> : <>
            {!heading && !(draft?.depth ?? original?.depth) && <button className="menu-row" role="menuitem" onClick={() => finish('heading')}><Glyph id="text" className="menu-icon" />Заголовок</button>}
            {!heading && <button className="menu-row" role="menuitem" onClick={() => finish('child')}><Glyph id="branch-network" className="menu-icon" />Подпункт</button>}
            {heading && <button className="menu-row" role="menuitem" onClick={() => finish('duplicate')}><PanelIcon name="duplicate" className="menu-icon" />Дублировать</button>}
            <button className="menu-row" role="menuitem" onClick={() => finish('delete')}><Glyph id="trashcan" className="menu-icon" />Удалить</button>
          </>}
        </div>, layerRoot())}
    </div>, layerRoot());
}
