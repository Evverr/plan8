import type { Editor } from '../editor/editor';
import { DEFAULTS, itemWeight, TEXT_COLORS, type Item } from '../model/types';
import { shade } from '../model/color';
import { boardTones } from '../model/boardColors';
import { runsHave, setRun, type TextRun } from '../model/textLinks';
import { labOn } from './labs';

type Toggle = 'b' | 'i' | 'u' | 'x';
const fields = { b: 'fw', i: 'fi', u: 'fu', x: 'fx', c: 'tc', fs: 'fs' } as const;
type Part = { s: number; e: number; text: string };

// A toolbar click can replace the textarea before React dispatches its selection event.
const pending = new WeakMap<Editor, Part>();
export function takeInlineSelection(editor: Editor) {
  const part = pending.get(editor);
  pending.delete(editor);
  return part;
}

export function ordinaryText(editor: Editor, it: Item) {
  return it.type === 'text' && !it.hd && !it.lineLabel && !it.inDoc && !it.code &&
    !(it.host && editor.cardParts(editor.board.get(it.host))?.text.id === it.id);
}

export function inlinePart(editor: Editor, it: Item): Part | null {
  if (editor.editingId !== it.id || !ordinaryText(editor, it) || !labOn('inlineText')) return null;
  const part = textSelection();
  return part && part.s !== part.e && (part.s > 0 || part.e < part.text.length) ? part : null;
}

/** Text offsets, like those used by links and the plain textarea, even across several spans. */
export function textSelection(): Part | null {
  const el = document.querySelector('.text-edit');
  if (el instanceof HTMLTextAreaElement) return { s: el.selectionStart, e: el.selectionEnd, text: el.value };
  const sel = document.getSelection();
  if (!el || !sel?.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!el.contains(range.commonAncestorContainer)) return null;
  const before = range.cloneRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  const s = before.toString().length;
  return { s, e: s + range.toString().length, text: el.textContent ?? '' };
}

export function baseToggle(it: Item, key: Toggle) {
  return key === 'b' ? itemWeight(it) >= 600 : !!it[fields[key]];
}

/** Keep the typed words, their links and their new style together. */
export function styleInline(editor: Editor, it: Item, key: Toggle | 'c' | 'fs', value?: string | number): boolean {
  const part = inlinePart(editor, it);
  if (!part) return false;
  const { s, e, text } = part;
  const patch = editor.textRanges(it, text);
  // Runs add emphasis. To remove inherited emphasis from just one word, move it onto its neighbours.
  if (key !== 'c' && key !== 'fs' && baseToggle(it, key)) {
    patch.rs = setRun(patch.rs, 0, text.length, key, true);
    if (key === 'b') patch.fw = 500;
    else patch[fields[key]] = undefined;
  }
  const on = key === 'fs' ? value !== (it.fs ?? DEFAULTS.text.fs)
    : key === 'c' ? value !== undefined && value !== it.tc : !runsHave(patch.rs, s, e, key);
  patch.rs = setRun(patch.rs, s, e, key, on, value);
  if (patch.rs?.length && document.querySelector('textarea.text-edit')) pending.set(editor, part);
  editor.board.update(it.id, { ...patch, text });
  editor.previewText(it.id, text);
  return true;
}

/** Updating the entire object supersedes just that attribute on its fragments. */
export function clearInlineOverrides(it: Item, patch: Partial<Item>): Partial<Item> {
  if (it.type !== 'text' || !it.rs?.length) return patch;
  let rs = it.rs;
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    if (fields[key] in patch && rs?.some(r => r[key])) {
      const next = setRun(rs, 0, it.text?.length ?? 0, key, false);
      if (!next) return { ...patch, rs: undefined };
      rs = next;
    }
  }
  return rs === it.rs ? patch : { ...patch, rs };
}

// Browser typing at a span boundary can go on either side. Keep exactly what the user saw.
const spanStyles = new WeakMap<Node, TextRun>();
export function typedRuns(root: HTMLElement) {
  const runs: TextRun[] = [];
  let s = 0;
  for (const node of root.childNodes) {
    const e = s + (node.textContent?.length ?? 0);
    const style = spanStyles.get(node);
    if (style && e > s) runs.push({ ...style, s, e });
    s = e;
  }
  return runs;
}

/** Plain text nodes only. The browser handles typing, selection and IME inside the styled spans. */
export function showInline(root: HTMLElement, text: string, runs: TextRun[] | undefined, s: number, e: number, dark: boolean) {
  const nodes: Node[] = [];
  let at = 0;
  for (const r of runs ?? []) {
    if (r.s > at) nodes.push(document.createTextNode(text.slice(at, r.s)));
    const span = document.createElement('span');
    spanStyles.set(span, r);
    if (r.fs) span.style.fontSize = r.fs + 'px';
    if (r.b) span.style.fontWeight = '700';
    if (r.i) span.style.fontStyle = 'italic';
    span.style.textDecoration = [r.u && 'underline', r.x && 'line-through'].filter(Boolean).join(' ');
    const color = r.c && (r.c.startsWith('#') ? r.c : TEXT_COLORS[r.c]);
    if (color) span.style.color = shade(color, boardTones(dark).text);
    span.textContent = text.slice(r.s, r.e);
    nodes.push(span);
    at = r.e;
  }
  if (at < text.length) nodes.push(document.createTextNode(text.slice(at)));
  root.replaceChildren(...nodes);
  root.focus({ preventScroll: true });
  const point = (offset: number): [Node, number] => {
    for (const node of nodes) {
      const length = node.textContent?.length ?? 0;
      if (offset <= length && length) return [node.firstChild ?? node, offset];
      offset -= length;
    }
    return [root, nodes.length];
  };
  document.getSelection()?.setBaseAndExtent(...point(s), ...point(e));
}
