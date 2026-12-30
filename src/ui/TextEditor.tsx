import { useLayoutEffect, useRef, useState } from 'react';
import { pressFeedback } from '../labs/feedbackArrow';
import type { Editor } from '../editor/editor';
import { alignOf, TEXT_COLORS, textInsets, type Item } from '../model/types';
import { fittedSize, font, fontOf, FONTS, LINE_HEIGHT, textBlockHeight, withList } from '../canvas/text';
import { FOLD_FS, FOLD_ICON, FOLD_PAD, FOLD_RIGHT, FOLD_TITLE_GAP, FRAME_TITLE_FS, FRAME_TITLE_H, FRAME_TITLE_PAD, frameTitlePaint, frameTitleBox, frameTitleMaxWidth, frameTitleScale } from '../model/frame';
import { center, instanceBounds } from '../canvas/geometry';
import { COMPONENT_COLOR, freeInstanceText } from '../model/components';
import { descLook, oneLineTitle, TASK_FONT, taskFieldBox } from '../canvas/task';
import { headerFieldBox, headerFieldText } from '../labs/header';
import { addChild } from '../model/mind';
import { autoInk } from '../model/color';
import { colsOf, rowsOf } from '../model/table';
import { linkedTexts } from '../labs/textPush';
import { addSub, closeTask, setView } from '../model/task';
import { taskOpen } from '../labs/taskFull';
import { copySelection, ordinaryText, pasteSelection, showInline, styleInline, takeInlineSelection, textSelection, typedRuns } from '../labs/inlineText';
import { labOn } from '../labs/labs';
import { contrastInk, textContrastOn } from '../labs/textContrast';
import { readTheme } from '../canvas/renderer';
import { useDarkTheme } from '../labs/theme';
import { slideEditorTheme } from '../labs/slideScene';
import { linkInk } from '../model/boardColors';
import { CODE_BOTTOM, CODE_FS, CODE_LEFT, CODE_LINE, CODE_PAD, CODE_TOP, codeScroll, setLiveCode, setLiveScroll } from '../labs/codeBlock';

let frameMeasure: CanvasRenderingContext2D | null = null;

const frameTextWidth = (text: string): number => {
  frameMeasure ??= document.createElement('canvas').getContext('2d');
  if (!frameMeasure) return text.length * 8;
  frameMeasure.font = font(FRAME_TITLE_FS, 500);
  return frameMeasure.measureText(text).width;
};

const fitFrameTitle = (el: HTMLTextAreaElement, maxWidth: number, pad: number): void => {
  const scale = parseFloat(el.style.fontSize) / FRAME_TITLE_FS;
  const text = frameTextWidth(el.value) * scale;
  el.style.width = `${Math.min(maxWidth, Math.ceil(text + 2 * pad + 1))}px`;
};

/**
 * A textarea laid over the item being edited, scaled with the board so the
 * text stays where it will be drawn.
 */
export function TextEditor({ editor, item: source }: { editor: Editor; item: Item }) {
  const [draft, setDraft] = useState<string>();
  const freeLabel = freeInstanceText(source);
  const feedback = source.host && editor.feedbackView().cards.has(source.host);
  const projected = feedback && editor.viewItem(source.id);
  const zoom = feedback ? editor.feedbackView().zoom : 1;
  const item = projected ? { ...source, w: projected.w * zoom, h: projected.h * zoom }
    : freeLabel && draft !== undefined ? editor.instanceTextDraft(source, draft) : source;
  const ref = useRef<HTMLTextAreaElement>(null);
  const rich = useRef<HTMLDivElement>(null);
  const plainText = ordinaryText(editor, item);
  // Keep the same editing surface after the last style is removed, until editing finishes.
  const [started, setStarted] = useState(false);
  const inline = plainText && (started || !!item.rs?.length);
  const boardDark = useDarkTheme();
  const paper = boardDark ? slideEditorTheme(editor.board, item.id) : undefined;
  const dark = boardDark && !paper;
  const textColor = item.url && item.tc === 'blue'
    ? linkInk(dark)
    : item.tc && (item.tc.startsWith('#') ? item.tc : TEXT_COLORS[item.tc]);
  const automatic = plainText && textContrastOn(dark)
    ? contrastInk(item, editor.shown(), readTheme(), id => editor.board.get(id)) : undefined;
  const done = useRef(false);
  const id = item.id;

  const commit = (event?: React.FocusEvent) => {
    if (event?.relatedTarget?.matches?.('.tf-size-input')) return;
    if (done.current || (!ref.current && !rich.current)) return;
    done.current = true;
    if (code) setLiveCode(null);
    const value = rich.current?.textContent ?? ref.current?.value ?? '';
    const cell = editor.editingCell;
    const unchanged = item.hd && value === headerFieldText(item, cell);
    editor.commitText(id, unchanged ? (cell === 0 ? item.desc : item.text) ?? '' : value);
  };

  // Filled in before the overlay is sized below, so it opens as tall as its text.
  useLayoutEffect(() => {
    const onCommit = () => commit();
    window.addEventListener('planx:commit-edit', onCommit);
    const el = ref.current;
    if (!el) return () => {
      window.removeEventListener('planx:commit-edit', onCommit);
      commit();
    };
    // A task's part: its description, a subtask, or its title.
    const cell = editor.editingCell;
    el.value = (item.hd ? headerFieldText(item, cell) : item.type === 'task' && cell === 0 ? item.desc
      : item.type === 'task' && cell ? item.subs?.[cell - 1]?.t : item.text) ?? '';
    if (code) setLiveCode(id, el.value);
    el.focus();
    const label = editor.editLinkLabel;
    if (label) el.setSelectionRange(label.s, label.e);
    else if (editor.editCaret === 'end') el.setSelectionRange(el.value.length, el.value.length);
    else el.select();
    // A block of code bigger than it is scrolls: from where it was, after the caret, and by the wheel
    // (Shift: across), the code drawn under it with it.
    const onScroll = () => { setLiveScroll(id, el.scrollLeft, el.scrollTop); editor.requestRender(); };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const z = editor.cam.z;
      el.scrollLeft += (e.shiftKey ? e.deltaX || e.deltaY : e.deltaX) / z;
      if (!e.shiftKey) el.scrollTop += e.deltaY / z;
    };
    if (code) {
      // (Once it's as big as the block: sized below.)
      const sc = codeScroll(item);
      requestAnimationFrame(() => { el.scrollLeft = sc.x; el.scrollTop = sc.y; onScroll(); });
      el.addEventListener('scroll', onScroll);
      el.addEventListener('wheel', onWheel, { passive: false });
    }
    return () => {
      window.removeEventListener('planx:commit-edit', onCommit);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
      commit();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Only rebuild the spans for an explicit formatting change. Native typing keeps its caret and IME.
  const runKey = inline && JSON.stringify(item.rs);
  useLayoutEffect(() => {
    const el = rich.current;
    if (!el) return;
    const label = !el.hasChildNodes() ? editor.editLinkLabel : undefined;
    const range = el.hasChildNodes() ? textSelection() : takeInlineSelection(editor);
    const text = range?.text ?? item.text ?? '';
    showInline(el, text, editor.textRanges(item, text).rs,
      label?.s ?? range?.s ?? (editor.editCaret === 'end' ? text.length : 0), label?.e ?? range?.e ?? text.length, dark);
    setStarted(true);
  }, [inline, runKey, dark, !!automatic]); // eslint-disable-line react-hooks/exhaustive-deps

  const z = editor.cam.z / zoom;
  const dragCard = feedback ? (e: React.PointerEvent) => pressFeedback(editor, e.nativeEvent, item.host) : undefined;
  const isFrame = item.type === 'frame';
  // A block of code ("Код", src/labs): typed in see-through over the code drawn coloured, no line broken.
  const code = !!item.code;
  // A folded frame's title is typed in where it stands, inside the bar.
  const folded = isFrame && !!item.fold;
  // A component or instance keeps its existing red name over the contents.
  const named = isFrame && !folded && (item.inst || item.comp) ? instanceBounds(item, editor.board.list()) : null;
  const plainFrame = isFrame && !folded && !named;
  const titleBox = plainFrame ? frameTitleBox(item, frameTextWidth(item.text ?? ''), z) : null;
  const titlePaint = plainFrame ? frameTitlePaint(item, paper ?? readTheme()) : null;
  const titleScale = plainFrame ? frameTitleScale(z) : 1, titlePad = FRAME_TITLE_PAD * titleScale;
  // A task: its title, description or a subtask, where the card has it (see canvas/task.ts).
  // A header («Титул в объектах», src/labs): its title or its description, so too.
  const field: (ReturnType<typeof taskFieldBox> & { family?: string }) | null = item.type === 'task' ? taskFieldBox(item, editor.editingCell)
    : item.hd ? headerFieldBox(item, editor.editingCell) : null;
  const desc = item.type === 'task' && field && editor.editingCell === 0 ? descLook(item) : null;
  // A task's title: on one line, scrolled across as it's typed past its end (its subtasks wrap, as drawn).
  const sub = item.type === 'task' && editor.editingCell === null;
  // A sticker or a shape: its text shrinks to fit it as it's typed, as the canvas draws it.
  const boxed = ['sticky', 'rect', 'ellipse', 'polygon'].includes(item.type) && !code;
  const fs = field ? field.fs : folded ? FOLD_FS : plainFrame ? FRAME_TITLE_FS * titleScale : isFrame ? FRAME_TITLE_FS : item.fs ?? (code ? CODE_FS : 16);
  const { left: pad, top: padY, bottom: padB, right: padR } = code
    ? { left: CODE_LEFT, top: CODE_TOP, bottom: CODE_BOTTOM, right: CODE_PAD } : textInsets(item);
  const width = field ? field.w : folded ? Math.max(160, item.w - FOLD_PAD - FOLD_TITLE_GAP - FOLD_ICON - FOLD_RIGHT)
    : titleBox ? titleBox.w : isFrame ? Math.max(160, item.w * 0.6) : item.w - pad - padR;
  const top = field ? field.y : folded ? item.y + (item.h - 26) / 2 : named ? named.y - 3 - 24 : titleBox ? titleBox.y : item.y + padY;
  const mind = item.type === 'mind';
  const p = editor.toScreen(projected || (mind ? item : { x: field ? field.x : named ? named.x + 17 : titleBox ? titleBox.x : item.x + (folded ? FOLD_PAD : isFrame ? 0 : pad), y: top }));

  /** A field as tall as what's typed in it takes (a task's title wrapping, «Заголовок задачи в три строки»:
   *  three lines at most). */
  const fieldHeight = (v: string): number => {
    const tall = textBlockHeight(v, width, fs, { weight: field?.weight, family: desc?.family ?? field?.family ?? TASK_FONT, italic: desc?.italic });
    return sub ? Math.min(tall, fs * LINE_HEIGHT * 3) : tall;
  };

  // Keep the text in the same place, but let the entire mind node accept a native text selection.
  const sizeBoxEditor = (el: HTMLTextAreaElement): number => {
    const textRoomH = item.h - padY - padB;
    const size = boxed ? fittedSize(withList(el.value, item.ls), width, textRoomH, fs, fontOf(item)) : fs;
    el.style.fontSize = `${size}px`;
    const content = Math.min(textBlockHeight(el.value, width, size, fontOf(item)), textRoomH);
    const offset = item.va === 'top' ? 0 : (textRoomH - content) / (item.va === 'bottom' ? 1 : 2);
    if (mind) {
      el.style.paddingTop = `${padY + offset}px`;
      return 0;
    }
    el.style.height = `${content}px`;
    el.style.marginTop = `${offset * z}px`;
    return offset * z;
  };

  // Centre the text vertically in stickers and shapes, like the canvas does; and turn it with a
  // turned item, about the item's centre.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let top = 0;
    if (plainFrame) fitFrameTitle(el, frameTitleMaxWidth(item, z), titlePad);
    if (code) el.style.height = `${Math.max(0, item.h - CODE_TOP - CODE_BOTTOM)}px`;
    else if (field) el.style.height = `${sub && oneLineTitle(item) ? field.h : fieldHeight(el.value)}px`;
    else if (item.type !== 'text' && !isFrame) top = sizeBoxEditor(el);
    const c = editor.toScreen(center(item)), dx = c.x - p.x, dy = c.y - p.y - top;
    el.style.transform = item.rot ? `translate(${dx}px, ${dy}px) rotate(${item.rot}deg) translate(${-dx}px, ${-dy}px) scale(${z})` : `scale(${z})`;
  });

  const typography = fontOf(item);
  const style: React.CSSProperties = {
    ...(paper && { '--ink': paper.ink, '--sticky-ink': paper.stickyInk, '--muted': paper.muted }),
    left: p.x, top: p.y, width,
    height: item.type === 'text' ? item.h : plainFrame ? titleBox?.h : isFrame ? FRAME_TITLE_H : undefined,
    // Only the active text editor reveals the content beyond a fixed-height box.
    ...(inline && item.tb && { overflow: 'visible' }),
    transform: `scale(${z})`,
    fontSize: fs,
    lineHeight: plainFrame ? `${FRAME_TITLE_H * titleScale}px` : isFrame ? '26px' : code ? CODE_LINE : typography.lineHeight ?? LINE_HEIGHT,
    fontWeight: isFrame || code ? 500 : typography.weight,
    ...(named && { color: COMPONENT_COLOR, background: 'transparent' }),
    ...(titlePaint && {
      color: titlePaint.text,
      background: titlePaint.background,
      ...(titlePaint.border && { boxShadow: 'inset 0 0 0 1px ' + titlePaint.border }),
      boxSizing: 'border-box',
      // Transparent sides keep the inset even when a long title scrolls to the caret.
      borderInline: `${titlePad}px solid transparent`,
      whiteSpace: 'pre',
      overflowWrap: 'normal',
    }),
    ...(automatic && { '--auto-text': automatic }),
    ...(!isFrame && {
      fontFamily: item.ff ? FONTS[item.ff]?.css : undefined,
      fontStyle: item.fi ? 'italic' : undefined,
      textAlign: alignOf(item),
      textDecoration: [item.fu && 'underline', item.fx && 'line-through'].filter(Boolean).join(' ') || undefined,
      color: textColor || automatic || autoInk(item, id => editor.board.get(id), 'var(--sticky-ink)', dark) || undefined,
    }),
    padding: plainFrame ? 0 : isFrame ? '0 4px' : 0,
    ...(mind && { width: item.w, height: item.h, boxSizing: 'border-box', paddingLeft: pad, paddingRight: padR, paddingBottom: padB, cursor: 'text' }),
    ...((item.autoWidth || item.lineLabel) && { whiteSpace: 'pre', overflowWrap: 'normal' }),
    ...(code && { color: 'transparent', caretColor: '#E6E7EC', whiteSpace: 'pre', overflowWrap: 'normal', tabSize: 2 }),
    ...(field && { fontFamily: FONTS[field.family ?? TASK_FONT].css, fontWeight: field.weight, fontStyle: undefined, textAlign: 'left', textDecoration: undefined, color: 'var(--ink)',
      // (Its title on one line, or wrapping as drawn, «Заголовок задачи в три строки».)
      ...(sub && oneLineTitle(item) && { whiteSpace: 'pre', overflowWrap: 'normal' }) }),
    // Its description as the text panel sets it (see descLook).
    ...(desc && { fontFamily: FONTS[desc.family]?.css, fontStyle: desc.italic ? 'italic' : undefined, textAlign: desc.align,
      textDecoration: [desc.under && 'underline', desc.strike && 'line-through'].filter(Boolean).join(' ') || undefined, color: desc.color ?? 'var(--ink)' }),
  };
  const textKey = (e: React.KeyboardEvent) => {
    if (item.type !== 'text' || e.nativeEvent.isComposing) return false;
    if (e.key === 'Tab') {
      const group = linkedTexts(editor.board.get(id) ?? item, editor.board.list());
      if (group.length < 2) return false;
      e.preventDefault();
      const i = group.findIndex(t => t.id === id);
      const next = group[(i + (e.shiftKey ? -1 : 1) + group.length) % group.length];
      commit();
      editor.setSelection([next.id]);
      editor.startEditing(next.id, null, 'end');
      return true;
    }
    if (!plainText || !labOn('inlineText') || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return false;
    const key = e.code === 'KeyB' ? 'b' : e.code === 'KeyI' ? 'i' : e.code === 'KeyU' ? 'u' : null;
    if (!key) return false;
    e.preventDefault();
    if (!styleInline(editor, item, key)) {
      if (key === 'b') editor.setTextStyle({ fw: fontOf(item).weight === 700 ? 500 : 700 });
      else if (key === 'i') editor.setTextStyle({ fi: item.fi ? undefined : true });
      else editor.setTextStyle({ fu: item.fu ? undefined : true });
    }
    return true;
  };

  const clipboard = plainText && labOn('pasteTypography') ? {
    onCopy(e: React.ClipboardEvent) {
      if (copySelection(editor, item, e.clipboardData)) e.preventDefault();
    },
    onPaste(e: React.ClipboardEvent) {
      if (!pasteSelection(editor, item, e.clipboardData, dark)) return;
      e.preventDefault();
      if (freeLabel) setDraft(ref.current?.value ?? rich.current?.textContent ?? '');
    },
  } : {};
  if (inline) {
    const c = editor.toScreen(center(item)), dx = c.x - p.x, dy = c.y - p.y;
    if (item.rot) style.transform = `translate(${dx}px, ${dy}px) rotate(${item.rot}deg) translate(${-dx}px, ${-dy}px) scale(${z})`;
    return <div ref={rich} {...clipboard} onPointerDown={dragCard} className="text-edit text" role="textbox" aria-label="Текст" aria-multiline
      spellCheck={false} contentEditable="plaintext-only" style={style} onBlur={commit}
      onInput={e => {
        const text = e.currentTarget.textContent ?? '';
        editor.previewText(id, text, typedRuns(e.currentTarget));
        if (freeLabel || feedback) setDraft(text);
      }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing || textKey(e)) return;
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          commit();
          if (e.key === 'Escape') editor.finishComponent('local');
          else if (!editor.finishComponent()) editor.setSelection([]);
        }
      }} />;
  }

  return (
    <textarea
      ref={ref}
      {...clipboard}
      className={`text-edit ${item.type} ${code ? 'code' : ''} ${folded ? 'folded' : ''} ${plainFrame ? 'frame-title' : ''} ${item.color === 'none' ? 'nofill' : ''}`}
      aria-label="Текст"
      spellCheck={false}
      wrap={code || sub || plainFrame || item.autoWidth || item.lineLabel ? 'off' : undefined}
      style={style}
      onPointerDown={code ? (e) => {
        // A block of code ("Код", src/labs) pressed off its text (under its last line, or past a line's end):
        // done typing, the block picked.
        const el = e.currentTarget, cs = getComputedStyle(el), r = el.getBoundingClientRect();
        if (!el.value) return;
        const x = (e.clientX - r.left) / z + el.scrollLeft, y = (e.clientY - r.top) / z + el.scrollTop;
        const lines = el.value.split('\n'), row = Math.floor(y / (fs * CODE_LINE));
        const ctx = document.createElement('canvas').getContext('2d')!;
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        if (row < lines.length && x <= ctx.measureText(lines[row].replace(/\t/g, ' '.repeat(+cs.tabSize || 8))).width + fs) return;
        e.preventDefault();
        editor.stopEditing();
        editor.setSelection([id]);
      } : dragCard}
      onInput={(e) => {
        if (code) { setLiveCode(id, e.currentTarget.value); editor.previewText(id, e.currentTarget.value); editor.requestRender(); return; }
        if (plainFrame) { fitFrameTitle(e.currentTarget, frameTitleMaxWidth(item, z), titlePad); return; }
        if (item.type === 'sticky' || item.type === 'text' || item.type === 'task' || item.type === 'mind' || item.hd) editor.previewText(id, e.currentTarget.value);
        if (freeLabel || feedback) setDraft(e.currentTarget.value);
        if (field) {
          if (!sub || !oneLineTitle(item)) e.currentTarget.style.height = `${fieldHeight(e.currentTarget.value)}px`;
        } else if (item.type !== 'text' && !isFrame) sizeBoxEditor(e.currentTarget);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (textKey(e)) return;
        if (item.hd && !item.tie && editor.editingCell === null && e.key === 'Tab' && !e.shiftKey) {
          // A header's title done with on Tab: its description typed in next (Enter a new line in it, the
          // description pushed down).
          e.preventDefault();
          commit();
          editor.startEditing(id, 0, 'end');
        } else if (item.type === 'task' && field && ((e.key === 'Enter' && (e.metaKey || e.ctrlKey)) || e.key === 'Escape')) {
          // A task's part done with on Cmd+Enter (Ctrl+Enter) or Esc (Enter a new line in its description):
          // the task closed, unless it's to stay open («Не сворачивать»).
          e.preventDefault();
          commit();
          closeTask(editor.board, id);
          if (e.key === 'Escape') editor.finishComponent('local');
        } else if (item.type === 'mind' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          // In a mind map node, Cmd+Enter (Ctrl+Enter) a new line, as Shift+Enter (Enter making one beside it).
          e.preventDefault();
          document.execCommand('insertText', false, '\n');
        } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          // Cmd+Enter is done with it: the text kept and nothing left picked; in a component being changed,
          // done with that too.
          e.preventDefault();
          commit();
          if (!editor.finishComponent()) editor.setSelection([]);
        } else if (item.type === 'task' && field && editor.editingCell === null && (e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
          // A task's title done with on Enter or Tab: its description typed in next (opened to it, if closed).
          e.preventDefault();
          commit();
          const it = editor.board.get(id);
          // (Its description not shown, «Описание» unticked: done with it.)
          if (!it || it.nd) return;
          if (!it.tv) setView(editor.board, it, taskOpen());
          editor.startEditing(id, 0, 'end');
        } else if (item.type === 'task' && field && editor.editingCell && e.key === 'Enter' && !e.shiftKey) {
          // A subtask done with on Enter, the next one after it begun.
          e.preventDefault();
          const cell = editor.editingCell, typed = e.currentTarget.value.trim();
          commit();
          const it = editor.board.get(id);
          if (cell && typed && it) editor.startEditing(id, addSub(editor.board, it, cell - 1) + 1, 'end');
        } else if (e.key === 'Escape' || (e.key === 'Enter' && (isFrame || item.tie))) {
          // (A header tied to a kanban or timeline: a line of title, Enter done with it.)
          e.preventDefault();
          commit();
          if (e.key === 'Escape') editor.finishComponent('local');
        } else if (item.type === 'mind' && item.parent && (e.metaKey || e.ctrlKey) && !e.shiftKey && e.code === 'KeyZ' && !e.currentTarget.value) {
          // Nothing typed in a new branch yet: Ctrl+Z takes it away, as the step that added it.
          e.preventDefault();
          done.current = true;
          editor.undoMindNode(id);
        } else if (code && (e.key === 'Backspace' || e.key === 'Delete') && !e.currentTarget.value) {
          // An empty block of code (a click types in it at once): Delete or Backspace pressed anew, not held
          // on from erasing its code, takes it away.
          e.preventDefault();
          if (e.repeat) return;
          commit();
          editor.setSelection([id]);
          editor.deleteSelection();
        } else if (item.type === 'mind' && item.parent && (e.key === 'Backspace' || e.key === 'Delete') && !e.currentTarget.value) {
          // An empty mind map node goes on Delete or Backspace pressed anew, not held on from erasing its text.
          e.preventDefault();
          if (e.repeat) return;
          done.current = true;
          editor.removeMindNode(id);
        } else if (code && e.key === 'Tab' && !e.shiftKey) {
          // In code, Tab indents by two spaces.
          e.preventDefault();
          document.execCommand('insertText', false, '  ');
        } else if (e.key === 'Tab' && editor.board.get(id)?.type === 'table' && editor.editingCell !== null) {
          // In a table, Tab goes on typing in the next cell (along the row, then the next row), Shift+Tab
          // the one before; not past the first or the last.
          e.preventDefault();
          const t = editor.board.get(id)!, next = editor.editingCell + (e.shiftKey ? -1 : 1);
          if (next < 0 || next >= colsOf(t).length * rowsOf(t).length) return;
          commit();
          editor.startEditing(id, next);
        } else if (item.type === 'mind' && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) {
          // In a mind map, Tab goes on typing in a new branch of it (a child), Shift+Tab back in its parent
          // (typed in, at its end); Enter in a new one beside it (a central topic's: a branch of it), typed in at once, and
          // so on while the typing goes on from one to the next, standing centred on their node as they come
          // (see commitText). Shift+Enter starts a new line.
          e.preventDefault();
          commit();
          if (e.key === 'Tab' && e.shiftKey) { if (item.parent) { editor.setSelection([item.parent]); editor.startEditing(item.parent, null, 'end'); } return; }
          if (e.key === 'Enter' && item.parent) {
            editor.tabRun = item.parent;
            editor.tabStep = true;
            editor.addMindNode(id, 'below');
            // (Laid out already as by «+»s, «Ровная ветка после плюсов»: see addMindNode.)
            if (editor.editingId && !labOn('mindSpread')) editor.glide(addChild(editor.editingId, editor.board.list()));
            return;
          }
          editor.addMindNode(id, 'child');
        }
      }}
    />
  );
}
