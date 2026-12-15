import { useEscape } from '../ui/useEscape';
import { Switch } from '../ui/Switch';
import { useCallback, useLayoutEffect, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import type { Editor } from '../editor/editor';
import { hugsContents, instanceBounds, type Point } from '../canvas/geometry';
import { Glyph } from '../ui/glyphs';
import { ago } from '../shelf/boards';
import { commentTarget, addComment, catOf, comments, mine, onComments, pinAt, removeComment, updateComment, type Comment, type Note } from './comments';
import { myId } from './labs';
import { setCommentsHidden, useCommentsHidden } from './commentVisibility';
import { layersVersion, subscribeLayers } from './layers';
import { zoomShows, zoomSize } from './zoomFade';

/** A new comment being written: where, and on what. */
interface Draft { at: Point; on?: string }

/**
 * "Комментарии": every comment's pin over the board (its author's cat, a tick once solved), and the one
 * opened: what it says, its answer or a way to write one, solved or not; a new one being written.
 * Esc or a press elsewhere closes it.
 */
export function CommentsLayer({ editor, name }: { editor: Editor; name: string }) {
  const board = editor.board;
  const { tool } = useSyncExternalStore(editor.subscribeUI, editor.getUI);
  const hidePreference = useCommentsHidden();
  const hidden = hidePreference && tool !== 'comment';
  useSyncExternalStore(board.subscribe, board.getVersion);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onComments(board, redraw), [board]);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  useEscape(!!open || !!draft, () => { setOpen(null); setDraft(null); });
  // The action row determines the width. Keep the popup inside the viewport as fonts load.
  const draftCard = useRef<HTMLDivElement>(null);
  const [draftWidth, setDraftWidth] = useState(0);
  useLayoutEffect(() => {
    const el = draftCard.current;
    if (!el) return;
    const measure = () => setDraftWidth(el.offsetWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [draft]);
  const [multiple, setMultiple] = useState(false);
  useEffect(() => {
    if (tool !== 'comment' && !draft) setMultiple(false);
  }, [tool, draft]);
  const highlight = useCallback((id?: string, active = true) => setOutlines(previous => {
    const fading = previous.filter(o => o.id !== id).map(o => ({ ...o, active: false }));
    return id ? [...fading, { id, active }] : fading;
  }), []);
  const commentCursor = useRef<HTMLSpanElement>(null);
  const placing = tool === 'comment' && !draft;
  useLayoutEffect(() => {
    const canvas = editor.canvas;
    const pin = commentCursor.current;
    if (!placing || !canvas || !pin) return;
    let hovered: string | undefined;
    const preview = (id?: string) => {
      if (id === hovered) return;
      hovered = id;
      highlight(id);
    };
    const hide = () => {
      preview();
      pin.style.display = 'none';
      canvas.classList.remove('placing-comment');
    };
    const show = (x: number, y: number) => {
      const rect = canvas.getBoundingClientRect();
      preview(commentTarget(editor, editor.toWorld(x - rect.left, y - rect.top))?.id);
      pin.style.left = x + 'px';
      pin.style.top = y + 'px';
      pin.style.display = 'block';
      canvas.classList.add('placing-comment');
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.buttons) hide();
      else show(e.clientX, e.clientY);
    };
    // C can activate the tool while the pointer is stationary.
    if (editor.pointerAt && canvas.matches(':hover')) {
      const rect = canvas.getBoundingClientRect();
      show(rect.left + editor.pointerAt.x, rect.top + editor.pointerAt.y);
    } else hide();
    canvas.addEventListener('pointerenter', move);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', move);
    canvas.addEventListener('pointerleave', hide);
    canvas.addEventListener('pointercancel', hide);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      canvas.removeEventListener('pointerenter', move);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', move);
      canvas.removeEventListener('pointerleave', hide);
      canvas.removeEventListener('pointercancel', hide);
      window.removeEventListener('blur', hide);
    };
  }, [editor, placing, highlight]);
  // Keep previous targets mounted while their outlines fade out.
  const [outlines, setOutlines] = useState<{ id: string; active: boolean }[]>([]);
  // A pin just dragged: the click that ends it doesn't open it.
  const dragged = useRef(false);

  // Only switching visibility off ends the tool. Selecting it while hidden is a temporary preview.
  const previousPreference = useRef(hidePreference);
  useEffect(() => {
    if (hidePreference && !previousPreference.current) {
      setOpen(null);
      setDraft(null);
      if (editor.tool === 'comment') editor.setTool('select');
    }
    previousPreference.current = hidePreference;
  }, [hidePreference, editor]);
  useEffect(() => { if (hidden) setOpen(null); }, [hidden]);
  useEffect(() => {
    const start = (e: Event) => { const d = (e as CustomEvent<Draft>).detail; setOpen(null); setDraft(d); };
    window.addEventListener('planx:comment', start);
    return () => window.removeEventListener('planx:comment', start);
  }, []);
  useEffect(() => {
    if (!open && !draft) return;
    const away = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('.comment-card, .comment-pin')) { setOpen(null); setDraft(null); } };
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('pointerdown', away, true); };
  }, [open, draft]);

  useSyncExternalStore(subscribeLayers, layersVersion);
  const shown = editor.shown();
  const visibleIds = useMemo(() => new Set(shown.map(item => item.id)), [shown]);
  const canvas = editor.canvas?.getBoundingClientRect();
  if (!canvas || (hidden && !draft && !open)) return null;
  /** A pin taken and moved (more than a twitch): it follows the pointer, and let go, it's pinned there,
   *  on the item there if any. A click without moving opens it. */
  const grab = (e: React.PointerEvent, c: Comment, at: Point) => {
    if (e.button !== 0) return;
    if (editor.selectedComments.size) editor.setSelection([]);
    const from = { x: e.clientX, y: e.clientY }, off = { x: e.clientX - at.x, y: e.clientY - at.y };
    const pointAt = (ev: PointerEvent) => editor.toWorld(ev.clientX - off.x - canvas.left, ev.clientY - off.y - canvas.top);
    let hoveredId: string | undefined;
    const move = (ev: PointerEvent) => {
      if (!dragged.current && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return;
      dragged.current = true;
      const w = pointAt(ev);
      const id = commentTarget(editor, w)?.id;
      if (id !== hoveredId) {
        hoveredId = id;
        highlight(id);
      }
      updateComment(board, c.id, { on: undefined, dx: undefined, dy: undefined, x: Math.round(w.x), y: Math.round(w.y) });
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', finish);
      if (hoveredId) highlight();
    };
    const up = (ev: PointerEvent) => {
      finish();
      if (!dragged.current) return;
      const w = pointAt(ev), on = commentTarget(editor, w);
      updateComment(board, c.id, on ? { on: on.id, dx: Math.round(w.x - on.x), dy: Math.round(w.y - on.y), x: Math.round(w.x), y: Math.round(w.y) } : { x: Math.round(w.x), y: Math.round(w.y) });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', finish);
  };
  const get = (id: string) => board.get(id);
  const screen = (p: Point) => { const s = editor.toScreen(p); return { x: canvas.left + s.x, y: canvas.top + s.y }; };
  const list = comments(board).filter(c => (!hidden || c.id === open) && (!c.on || visibleIds.has(c.on)));
  const opened = list.find((c) => c.id === open);
  const scale = zoomSize('comments', editor.cam.z);
  const visible = zoomShows('comments', editor.cam.z);
  const transform = `translateY(-100%) scale(${scale})`;
  const pinStyle = (p: Point) => ({ left: p.x, top: p.y, transform });
  const card = (p: Point, width = 280) => ({ left: Math.max(8, Math.min(p.x + 32 * scale + 12, innerWidth - width - 20)), top: Math.max(8, Math.min(p.y - 32 * scale - 8, innerHeight - 260)) });

  return (
    <div className="comments-layer" data-pins-hidden={!visible}>
      {placing && <span ref={commentCursor} className="comment-pin ghost comment-cursor"
        style={{ transform }} aria-hidden="true" />}
      {outlines.map(({ id, active }) => {
        const target = get(id);
        if (!target || !visibleIds.has(id)) return null;
        const bounds = hugsContents(target) ? instanceBounds(target, editor.shown()) : target;
        const corner = screen(bounds);
        return (
          <div key={id} className={active ? 'comment-attach' : 'comment-attach fading'} aria-hidden="true"
            style={{ left: corner.x, top: corner.y, width: bounds.w * editor.cam.z, height: bounds.h * editor.cam.z,
              transform: target.rot && !hugsContents(target) ? `rotate(${target.rot}deg)` : undefined }}
            onAnimationEnd={() => setOutlines(rows => rows.filter(o => o.id !== id || o.active))} />
        );
      })}
      {list.map((c) => {
        const p = screen(pinAt(c, get));
        if (p.x < -40 || p.y < -40 || p.x > innerWidth + 40 || p.y > innerHeight + 40) return null;
        return (
          <button key={c.id} className={`comment-pin ${open === c.id || editor.selectedComments.has(c.id) ? 'on' : ''}`} style={pinStyle(p)} disabled={!visible} title={c.by}
            aria-label={`Комментарий: ${c.by}`} onPointerDown={(e) => grab(e, c, p)}
            onClick={() => { if (dragged.current) { dragged.current = false; return; } setDraft(null); setOpen(open === c.id ? null : c.id); }}>
            <img src={catOf(c)} alt="" draggable={false} />
            {c.done && <i className="comment-done" aria-hidden="true" />}
          </button>
        );
      })}
      {draft && (!draft.on || visibleIds.has(draft.on)) && (() => {
        const p = screen(draft.at);
        return (
          <>
            <span className="comment-pin ghost" style={pinStyle(p)} aria-hidden="true" />
            <div ref={draftCard} className="comment-card comment-new" style={card(p, draftWidth)} role="dialog" aria-label="Новый комментарий">
              <Writer placeholder="Комментарий" action="Отправить" repeat={{ multiple, setMultiple }} onCancel={() => {
                setDraft(null);
                if (editor.tool === 'comment') editor.setTool('select');
              }} onSend={(text) => {
                const on = draft.on ? board.get(draft.on) : undefined;
                addComment(board, draft.at, on, text, name);
                setCommentsHidden(false);
                editor.setTool(multiple ? 'comment' : 'select');
                if (on) highlight(on.id, false);
                setDraft(null);
              }} />
            </div>
          </>
        );
      })()}
      {opened && <Card key={opened.id} c={opened} style={card(screen(pinAt(opened, get)))} name={name} editor={editor} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** A comment opened: it, solved or not, and its one answer (or the way to write it). */
function Card({ c, style, name, editor, onClose }: { c: Comment; style: React.CSSProperties; name: string; editor: Editor; onClose: () => void }) {
  const board = editor.board;
  const [answering, setAnswering] = useState(false);
  useEscape(answering, () => setAnswering(false));
  const remove = useCallback(() => {
    removeComment(board, c.id);
    onClose();
  }, [board, c.id, onClose]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return;
      // The open thread takes precedence over any selection behind it.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat && mine(c)) remove();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [c, remove]);
  return (
    <div className="comment-card" style={style} role="dialog" aria-label="Комментарий">
      <Entry note={c} solved={c.done} onSolved={() => updateComment(board, c.id, { done: c.done ? undefined : true })}
        onEdit={(text) => updateComment(board, c.id, { text })} onDelete={remove} />
      {c.reply ? (
        <>
          <div className="comment-line" />
          <Entry note={c.reply} onEdit={(text) => updateComment(board, c.id, { reply: { ...c.reply!, text } })} onDelete={() => updateComment(board, c.id, { reply: undefined })} />
        </>
      ) : answering ? (
        <>
          <div className="comment-line" />
          <Writer placeholder="Ответ" action="Ответить" onCancel={() => setAnswering(false)} onSend={(text) => {
            updateComment(board, c.id, { reply: { text, author: myId(), by: name, at: Date.now() } });
            setAnswering(false);
          }} />
        </>
      ) : (
        <button className="comment-answer" onClick={() => setAnswering(true)}>Ответить</button>
      )}
    </div>
  );
}

/** One note: who, when, what; solved (a tick, on the comment itself); its "…" for its own author. */
function Entry({ note, solved, onSolved, onEdit, onDelete }: {
  note: Note; solved?: boolean; onSolved?: () => void; onEdit: (text: string) => void; onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  useEscape(menu, () => setMenu(false));
  const [editing, setEditing] = useState(false);
  useEscape(editing, () => setEditing(false));
  return (
    <div className="comment-entry">
      <div className="comment-head">
        <img className="comment-cat" src={catOf(note)} alt="" draggable={false} />
        <b translate={note.by ? "no" : undefined}>{note.by || 'Гость'}</b>
        <span className="comment-when">{ago(note.at)}</span>
        {onSolved && (
          <button className={`comment-solve ${solved ? 'on' : ''}`} title={solved ? 'Решено (снять)' : 'Отметить решённым'} aria-label="Решено" aria-pressed={!!solved} onClick={onSolved}>
            <Glyph id={solved ? 'circle-check-solid' : 'circle-check'} />
          </button>
        )}
        {mine(note) && (
          <span className="comment-more-wrap">
            <button className="comment-more" title="Ещё" aria-label="Ещё" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Glyph id="more-l" /></button>
            {menu && (
              <span className="board-menu plain comment-menu" role="menu">
                <span className="menu-item">
                  <button className="menu-row" role="menuitem" onClick={() => { setMenu(false); setEditing(true); }}><span>Изменить</span></button>
                </span>
                <span className="menu-item">
                  <button className="menu-row danger" role="menuitem" onClick={() => { setMenu(false); onDelete(); }}><span>Удалить</span></button>
                </span>
              </span>
            )}
          </span>
        )}
      </div>
      {editing
        ? <Writer initial={note.text} placeholder="Комментарий" action="Сохранить" onCancel={() => setEditing(false)} onSend={(text) => { onEdit(text); setEditing(false); }} />
        : <p className="comment-text">{note.text}</p>}
    </div>
  );
}

/** A field to write in: Enter sends (Shift+Enter, a new line), Esc gives up. */
function Writer({ initial = '', placeholder, action, repeat, onSend, onCancel }: { repeat?: { multiple: boolean; setMultiple: (value: boolean) => void }; initial?: string; placeholder: string; action: string; onSend: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const send = () => { if (text.trim()) onSend(text.trim()); };
  return (
    <div className="comment-writer">
      <textarea autoFocus rows={2} placeholder={placeholder} aria-label={placeholder} value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
          if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
        }} />
      <div className="comment-actions">
        {repeat && (
          <button type="button" className="comment-repeat" role="switch" aria-checked={repeat.multiple}
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => repeat.setMultiple(!repeat.multiple)}>
            <Switch on={repeat.multiple} decorative />
            Несколько
          </button>
        )}
        <div className="comment-buttons">
          <button className="btn" onClick={onCancel}>Отмена</button>
          <button className="btn primary" disabled={!text.trim()} onClick={send}>{action}</button>
        </div>
      </div>
    </div>
  );
}
