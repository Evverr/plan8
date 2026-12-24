import { opacityKey } from './opacity';
import { styleActions } from './styleClipboard';
import type { Tool } from './tools';
import { readPictures } from '../canvas/pictures';
import type { Editor } from './editor';
import { heldInPlace, isLocked, labOn } from '../labs/labs';
import { holdZoomBox } from '../labs/zoomBox';
import { zoomKey } from '../labs/zoomKeys';
import { pageArrow } from '../labs/pageSwipe';
import { pinBeforeMove } from '../labs/contourLinks';
import { cancelNib, finishNib, nibPoints, undoNibCorner } from '../labs/nib';
import { nodeEditing, stopNodeEdit } from '../labs/paths';
import { cutLines } from '../labs/tableCut';
import { withTies } from '../labs/header';
import { explainColumnMove, sequenceColumns } from '../labs/sequence';
import { objectText, readText, textLook } from '../labs/pasteTypography';

/** Keys a tool is picked with. */
const TOOL_KEYS: Record<string, Tool> = { KeyV: 'select', KeyH: 'hand', KeyN: 'sticky', KeyS: 'sticky', KeyT: 'text', KeyR: 'rect', KeyO: 'ellipse', KeyC: 'comment', KeyL: 'lasso', KeyF: 'frame', KeyP: 'pen', KeyM: 'marker', KeyE: 'eraser' };

/** The keyboard on the board (not while typing in a field). */
export function onKeyDown(ed: Editor, e: KeyboardEvent): void {
  const t = e.target as HTMLElement | null;
  if (e.key === 'Escape' && (e.repeat || e.isComposing || e.defaultPrevented)) return;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  const mod = e.ctrlKey || e.metaKey;
  if (e.code === 'Space') { e.preventDefault(); ed.setSpace(true); return; }
  // A point in the history being looked at ("История", src/labs): nothing to do on it.
  if (ed.looking) return;
  if (e.key.startsWith('Arrow') && labOn('pageKeys') && !t?.closest?.('[role="dialog"], [role="menu"]') && pageArrow(ed, e)) return;
  // Physical Slash also works with a Russian keyboard layout. Leave Shift+? for help.
  if (!mod && !e.altKey && !e.isComposing && !e.defaultPrevented && !ed.editingId && !ed.gesture
    && (e.key === '/' || (e.code === 'Slash' && !e.shiftKey))) {
    e.preventDefault();
    if (!e.repeat) window.dispatchEvent(new Event('planx:cursor-reply'));
    return;
  }
  // A figure being drawn with "Перо" (src/labs): Enter or Esc finishes a line, Backspace removes its last corner.
  if (nibPoints() && !mod) {
    if (e.key === 'Enter') { e.preventDefault(); finishNib(ed); return; }
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); undoNibCorner(ed); return; }
    if (e.key === 'Escape') {
      e.preventDefault();
      if ((nibPoints()?.length ?? 0) >= 2) finishNib(ed);
      else { cancelNib(ed); ed.setTool('select'); }
      return;
    }
  }
  // A path's nodes being changed: Esc or Enter, done.
  if (nodeEditing() && !mod && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); stopNodeEdit(ed); return; }
  if (mod) {
    if (e.altKey && !e.shiftKey && (e.code === 'KeyC' || e.code === 'KeyV')) {
      // Keep the object clipboard untouched even when no style can be applied.
      e.preventDefault();
      if (!e.repeat) {
        const actions = styleActions(ed);
        if (e.code === 'KeyC') actions?.copy?.();
        else actions?.paste?.();
      }
      return;
    }
    switch (e.code) {
      case 'KeyZ': e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); return;
      case 'KeyY': e.preventDefault(); ed.redo(); return;
      case 'KeyC': ed.copy(); return;
      case 'KeyX': if (ed.copy(false)) ed.deleteSelection(); return;
      // Ctrl+V comes as the browser's paste (see onPaste): a picture copied anywhere, or what was copied here.
      case 'KeyV': return;
      case 'KeyK':
        if (e.shiftKey && !e.altKey && ed.canMakeComponent()) {
          e.preventDefault();
          if (!e.repeat) ed.makeComponent();
        }
        return;
      case 'KeyD': e.preventDefault(); if (ed.tool !== 'smart') ed.duplicate(); return;
      // Cmd+Enter while a component's being changed: done with it.
      case 'Enter': case 'NumpadEnter': if (ed.finishComponent()) e.preventDefault(); return;
      // Ctrl+↑ / Ctrl+↓: a layer up or down.
      case 'ArrowUp': e.preventDefault(); ed.shiftZ(1); return;
      case 'ArrowDown': e.preventDefault(); ed.shiftZ(-1); return;
      case 'KeyA': {
        e.preventDefault();
        // Include visible editable branches just like a mixed marquee.
        const ids = ed.shown().map(i => i.id);
        for (const link of ed.shownLinks()) if (!link.mind || !isLocked(ed.board.get(link.mind))) ids.push(link.id);
        ed.setSelection(ids);
        return;
      }
      case 'KeyG':
        e.preventDefault();
        if (e.repeat) return;
        if (e.shiftKey) {
          // Release one level only, even if the group contains a frame.
          if (!ed.ungroup()) ed.unframe();
        } else if (labOn('groups')) ed.group();
        else if (!ed.selectedItems().some((i) => i.gp?.length)) ed.frameSelection();
        return;
      // Ctrl+Alt+B, as in Figma: the selected instances cut loose from their components.
      case 'KeyB': if (e.altKey) { e.preventDefault(); ed.detachInstances(); ed.detachHeaders(); } return;
      // Cmd+Shift+F: the picked frames taken away, what they held left on the board as it is, picked.
      case 'KeyF': if (e.shiftKey) { e.preventDefault(); ed.unframe(); } return;
    }
    return;
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && ed.cells.length) {
    // With cells picked, their text goes, not the table; pressed again with whole rows or columns
    // picked, those go ("Удаление строк и столбцов", src/labs).
    e.preventDefault();
    if (labOn('tableCut') && !e.repeat && cutLines(ed)) return;
    const it = ed.selectedItems()[0];
    if (it?.type === 'table') ed.board.update(it.id, { cells: (it.cells ?? []).map((c, i) => (ed.cells.includes(i) ? '' : c)) });
    return;
  }
  // Z held: a box drawn zooms to it ("Зум рамкой", src/labs).
  if (e.code === 'KeyZ' && !e.altKey) { holdZoomBox(true); return; }
  // Held down, it deletes once: what's left picked (a mind map node's parent) waits for the next press.
  if (e.key === 'Delete' || e.key === 'Backspace') { if (ed.selection.size || ed.selectedComments.size) { e.preventDefault(); if (!e.repeat) ed.deleteSelection(); } return; }
  if (e.key === 'Escape' && ed.pickForLink) {
    e.preventDefault();
    ed.pickForLink = null;
    ed.requestRender();
    return;
  }
  if (e.key === 'Escape' && !ed.gesture && ed.finishComponent('local')) {
    e.preventDefault();
    ed.setTool('select');
    return;
  }
  if (e.key === 'Escape' && ed.cells.length) { e.preventDefault(); ed.cells = []; ed.emit(); ed.requestRender(); return; }
  // A table's cell picked, a letter (or any character) pressed: typed into it, at the end of its text, not a
  // tool's key (F framing the table, say). (The key goes into the field it opens.)
  if (ed.cells.length && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const t = ed.selectedItems()[0];
    if (t?.type === 'table') { ed.startEditing(t.id, ed.cells[0], 'end'); return; }
  }
  if (e.key === 'Escape') {
    if (ed.tool !== 'select' || ed.selection.size || ed.selectedComments.size || ed.pickedLines.length
      || ed.revealedLock || ed.gesture || ed.editingId) e.preventDefault();
    if (ed.tool !== 'lasso') { ed.pickedLines = []; ed.setSelection([]); }
    ed.setTool('select');
    window.dispatchEvent(new CustomEvent('planx:close-popovers'));
    return;
  }
  // On a mind map node, Tab adds a branch to it (Shift+Tab types in its parent) and Enter one beside it (to
  // the centre: a branch).
  const one = ed.selection.size === 1 ? ed.board.get([...ed.selection][0]) : undefined;
  if (one?.type === 'mind' && (e.key === 'Tab' || e.key === 'Enter')) {
    e.preventDefault();
    if (e.key === 'Tab' && e.shiftKey) { if (one.parent) { ed.setSelection([one.parent]); ed.startEditing(one.parent, null, 'end'); } return; }
    ed.addMindNode(one.id, e.key === 'Enter' && one.parent ? 'below' : 'child');
    return;
  }
  if (e.key === 'Enter' && ed.selection.size === 1) { e.preventDefault(); ed.startEditing([...ed.selection][0]); return; }
  if (ed.selection.size && !ed.editingId && !e.isComposing && opacityKey(e, value => {
    if (!e.repeat) ed.setSelectionOpacity(value);
  })) return;
  if (e.shiftKey && e.code === 'Digit1') { ed.fit(); return; }
  // 1: everything, 2: what's picked ("Зум на 1 и 2", src/labs).
  if (labOn('zoomKeys') && zoomKey(ed, e)) return;
  // Keep Shift+0 available for people used to the previous shortcut.
  if ((!e.shiftKey && !e.altKey && (e.code === 'Digit3' || (e.code === 'Numpad3' && e.key === '3'))) ||
      (e.shiftKey && e.code === 'Digit0')) {
    e.preventDefault();
    ed.zoomCenter(1 / ed.cam.z);
    return;
  }
  if (e.key === '+' || e.key === '=') { ed.zoomCenter(1.2); return; }
  if (e.key === '-' || e.key === '_') { ed.zoomCenter(1 / 1.2); return; }
  if (e.key.startsWith('Arrow') && ed.selection.size) {
    e.preventDefault();
    const all = ed.board.list(), moved = withTies(all, ed.selection);
    const columns = sequenceColumns(all, moved);
    const copy = !columns && e.altKey && labOn('arrowCopy');
    const s = copy ? 1 : e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0;
    const dy = e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0;
    // «Копия стрелками» (src/labs): with Alt, a copy that way instead.
    if (copy) { if (ed.tool !== 'smart') ed.duplicateArrow(dx, dy); return; }
    if (columns && dy && !e.altKey) { explainColumnMove(); return; }
    // (No panel then, its frame faint, as dragged: see Editor.nudged.)
    ed.setNudged(true);
    // (A header tied to one, src/labs/header.ts, with it.)
    ed.board.transact(() => {
      const targets = all.filter(it => moved.has(it.id) && !heldInPlace(it, all));
      if (!targets.length) return;
      pinBeforeMove(ed.board, new Set(targets.map(it => it.id)));
      const lanes = new Set<string>();
      for (const it of targets) {
        ed.board.update(it.id, { x: it.x + dx, y: it.y + dy });
        if (it.sequence?.role === 'lane') lanes.add(it.id);
      }
      if (lanes.size) for (const l of ed.board.linkList()) {
        if (l.via?.length && lanes.has(l.from) && lanes.has(l.to)) ed.board.updateLink(l.id, { via: l.via.map(p => ({ x: p.x + dx, y: p.y + dy })) });
      }
    });
    return;
  }
  if (e.code === 'KeyI') { window.dispatchEvent(new CustomEvent('planx:toggle-icons')); return; }
  if (e.code === 'KeyC' && (!labOn('comments') || e.altKey || e.shiftKey)) return;
  if (e.code === 'KeyL' && (!labOn('lasso') || e.altKey || e.shiftKey || e.isComposing)) return;
  // (The key itself not typed into what the tool opens for typing: F, what's picked framed, its title.)
  if (TOOL_KEYS[e.code]) { e.preventDefault(); ed.setTool(TOOL_KEYS[e.code]); }
}

/** What's copied on a board goes on the system's clipboard as text after this mark, to be pasted on
 *  any board, in any window. */
export const CLIP_MARK = 'planx-copy:';

/** Pasting on the board: a picture copied anywhere (a screenshot, from a page or the Finder) goes on it
 *  as one added from the panel does; otherwise what was copied on the board. Not while typing. */
export function onPaste(ed: Editor, e: ClipboardEvent): void {
  const t = e.target as HTMLElement | null;
  // (Nor what's been pasted already where it was typed in: a document's field, say.)
  if (e.defaultPrevented || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) return;
  const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
  const text = e.clipboardData?.getData('text/plain') ?? '';
  e.preventDefault();
  if (text.startsWith(CLIP_MARK)) {
    const json = text.slice(CLIP_MARK.length);
    const plain = ed.plainPaste && labOn('pasteTypography') && objectText(json, true);
    if (plain) ed.pasteText(plain.text);
    else ed.pasteHere(json);
  }
  else if (files.length) void readPictures(files).then((pics) => ed.addPictures(pics));
  // Text copied anywhere else: put on the board as text (not what was last copied on a board, long
  // ago maybe); that only with nothing on the clipboard to go by.
  else if (text.trim()) {
    const value = text.replace(/\r\n?/g, '\n').trim();
    const html = !ed.plainPaste && labOn('pasteTypography') && e.clipboardData?.getData('text/html');
    ed.pasteText(value, html ? textLook(readText(value, html)) : {});
  }
  else ed.pasteHere();
}
