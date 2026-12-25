import { useLayoutEffect, useRef } from 'react';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { fontOf, DEFAULT_FONT, FONTS } from '../canvas/text';
import { remapLinkLabel, remapLinks, setRun, type TextRun } from '../model/textLinks';
import { formulaSlots } from './docFormulas';
import { DOC_LINE, docLines, docObjectIn, LIST_DEPTH, LIST_IN, OBJ_GAP, pagesOf, pageShown, setLivePages, showPage, textArea } from './docPage';
import { resumeDrawing } from './docInk';
import { trackDocMarks } from '../model/docMarks';
import { drawMarks, readTheme } from '../canvas/renderer';
import { docTableLook, objectsIn } from './docObjects';
import { newTable } from '../model/table';
import { cleanPaste, colorKey, cssColor, fromDom, fromMarkdown, headingStyle, looksLikeMarkdown, toHtml } from './richDoc';
import { labOn } from './labs';
import { localDocFragment } from './docLinks';
import { linkInk } from '../model/boardColors';
import { useDarkTheme } from './theme';
import { slideEditorTheme } from './slideScene';
import { openUrl } from './itemLink';
import { placeMdTables } from './mdFull';

/**
 * «Документ» typed in as it looks: a field the browser edits laid over the sheet's text (scaled with the
 * board), its words bold, italic… and its headings as the page draws them, all of it at once (no pages:
 * it scrolls). Kept as text and styles (richDoc.ts) once it's done with, as a sticker's text is. The text
 * panel's buttons work on what's picked in it (richStyle, richHeading), Cmd+B, Cmd+I, Cmd+U too.
 */

/** The field being typed in, and what was last picked in it (a press on the panel keeps it). */
let active: { el: HTMLDivElement; fs: number; range: Range | null; ed: Editor; id: string } | null = null;
export const richActive = (): boolean => !!active;

/** Snapshot the selected text before the link address field takes focus and commits the document. */
export function richPickedPart(id: string): { text: string; s: number; e: number } | null {
  if (!active || active.id !== id) return null;
  const { el } = active, sel = getSelection();
  const live = sel?.rangeCount ? sel.getRangeAt(0) : null;
  const range = live && el.contains(live.commonAncestorContainer) ? live : active.range;
  if (!range || range.collapsed || !el.contains(range.commonAncestorContainer)) return null;
  const { text, picked } = fromDom(el, getComputedStyle(el).color, range);
  return picked ? { text, ...picked } : null;
}

/** What's picked in it, back as it was (the field focused again). */
function restore(): boolean {
  if (!active) return false;
  active.el.focus({ preventScroll: true });
  const sel = getSelection();
  if (active.range && sel) { sel.removeAllRanges(); sel.addRange(active.range); }
  return true;
}

/** Bold, italic, underlined or struck through on what's picked (off again if it's so already), or its
 *  colour (none: the text's own). */
export function richStyle(key: 'b' | 'i' | 'u' | 'x' | 'c', value?: string): boolean {
  if (!restore()) return false;
  document.execCommand('styleWithCSS', false, 'true');
  if (key === 'c') document.execCommand('foreColor', false, value ? cssColor(value) : getComputedStyle(active!.el).color);
  else document.execCommand({ b: 'bold', i: 'italic', u: 'underline', x: 'strikeThrough' }[key]);
  return true;
}

/** Where character `i` of its text is in the field: its paragraphs one each, a line break between them. */
function domAt(root: HTMLElement, i: number, forward = false): [Node, number] | null {
  // (Where two pieces meet: the end of the first, or with `forward` the start of the next, as what's
  // picked from there starts in it.)
  let left = i;
  for (const para of root.children) {
    const len = (para.textContent ?? '').length;
    if (left <= len) {
      const w = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        const n = (t.textContent ?? '').length;
        if (left < n || (left === n && !(forward && seen + n < len))) return [t, left];
        left -= n;
        seen += n;
      }
      return [para, 0];
    }
    left -= len + 1;
  }
  return null;
}

/** The paragraph the caret's in (the field itself pointed at, its child there). */
function paragraphAt(root: HTMLElement): HTMLElement | null {
  const sel = getSelection();
  let n: Node | null = sel?.anchorNode ?? null;
  if (n === root) return (root.childNodes[Math.max(0, (sel?.anchorOffset ?? 1) - 1)] as HTMLElement) ?? null;
  while (n && n.parentNode !== root) n = n.parentNode;
  return n as HTMLElement | null;
}

/** The paragraphs what's picked is in (the caret's). */
function pickedParagraphs(): HTMLElement[] {
  const sel = getSelection(), root = active?.el;
  if (!root || !sel?.rangeCount) return [];
  // (A place in the field itself, between its paragraphs, as the caret put at its end is: the paragraph
  // before it, or the first.)
  const r = sel.getRangeAt(0), top = (n: Node | null, off: number) => {
    if (n === root) return (root.children[Math.max(0, Math.min(off, root.children.length) - 1)] as HTMLElement | undefined) ?? null;
    while (n && n.parentNode !== root) n = n.parentNode;
    return n as HTMLElement | null;
  };
  const a = top(r.startContainer, r.startOffset), b = top(r.endContainer, r.endOffset);
  if (!a) return root.firstElementChild ? [root.firstElementChild as HTMLElement] : [];
  const out: HTMLElement[] = [];
  for (let p: Element | null = a; p; p = p.nextElementSibling) { out.push(p as HTMLElement); if (p === b || !b) break; }
  return out;
}

/** The paragraphs what's picked is in made headings of `level` (0: plain text again). */
export function richHeading(level: number): boolean {
  if (!restore() || !active) return false;
  for (const p of pickedParagraphs()) {
    p.dataset.h = String(level);
    p.setAttribute('style', headingStyle(level, active.fs, p === active.el.firstElementChild, Number(p.dataset.z) || undefined, p.dataset.a));
  }
  return true;
}

/** Keep paragraph sizing for a caret or a whole paragraph. Partial selections
 * wrap only the selected characters, preserving links and other inline styles. */
export function richSize(size: number): boolean {
  if (!restore() || !active) return false;
  const sel = getSelection();
  if (!sel?.rangeCount) return false;
  const range = sel.getRangeAt(0);
  const parts: Range[] = [];
  const root = active.el;
  const paragraphs = [...root.childNodes].some(n => n.nodeType === Node.TEXT_NODE) ? [root] : pickedParagraphs();
  for (const p of paragraphs) {
    if (p.classList.contains('rich-obj')) continue;
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    const selected: Range[] = [];
    let length = 0;
    for (let t = walk.nextNode(); t && !range.collapsed; t = walk.nextNode()) {
      if (!range.intersectsNode(t)) continue;
      const start = t === range.startContainer ? range.startOffset : 0;
      const end = t === range.endContainer ? range.endOffset : t.textContent!.length;
      if (end <= start) continue;
      const part = document.createRange();
      part.setStart(t, start);
      part.setEnd(t, end);
      selected.push(part);
      length += end - start;
    }
    if (!range.collapsed && (length < p.textContent!.length || p === root)) {
      parts.push(...selected);
      continue;
    }
    if (p === root) continue;
    for (const span of p.querySelectorAll<HTMLElement>('[data-inline-size]')) {
      span.style.removeProperty('font-size');
      delete span.dataset.inlineSize;
    }
    p.dataset.z = String(size);
    p.setAttribute('style', headingStyle(Number(p.dataset.h) || 0, active.fs, p === root.firstElementChild, size, p.dataset.a));
  }
  const restored = range.cloneRange();
  for (const part of parts) {
    const starts = part.compareBoundaryPoints(Range.START_TO_START, range) === 0;
    const ends = part.compareBoundaryPoints(Range.END_TO_END, range) === 0;
    const span = document.createElement('span');
    span.dataset.inlineSize = '';
    span.style.fontSize = size + 'px';
    part.surroundContents(span);
    if (starts) restored.setStart(span.firstChild!, 0);
    if (ends) restored.setEnd(span.firstChild!, span.textContent!.length);
  }
  sel.removeAllRanges();
  sel.addRange(restored);
  active.range = restored.cloneRange();
  root.dispatchEvent(new Event('input'));
  return true;
}

/** The paragraphs what's picked is in aligned on their own (left, centre or right). */
export function richAlign(a: string): boolean {
  if (!restore() || !active) return false;
  for (const p of pickedParagraphs()) {
    p.dataset.a = a;
    p.setAttribute('style', headingStyle(Number(p.dataset.h) || 0, active.fs, p === active.el.firstElementChild, Number(p.dataset.z) || undefined, a));
  }
  return true;
}

/** The paragraphs what's picked is in made a list (`kind` 'bullet', 'number' or a checklist's 'todo'),
 *  or not one any more (all of them that list already: a checklist's ticked or not). */
export function richList(kind: string): boolean {
  if (!restore() || !active) return false;
  const ps = pickedParagraphs(), has = (p: HTMLElement) => p.dataset.l === kind || (kind === 'todo' && p.dataset.l === 'done');
  const off = ps.length > 0 && ps.every(has);
  for (const p of ps) { if (off) { delete p.dataset.l; delete p.dataset.d; } else if (!has(p)) p.dataset.l = kind; }
  return true;
}

/** The paragraphs what's picked is in made a quote, or not one any more (all of them quotes already). */
export const richQuote = (): boolean => richKind('quote');
/** The paragraphs what's picked is in made a quote or a block of code (`kind`), or not any more (all of
 *  them that already). A line of code is just that: no heading, list or size of its own. */
export function richKind(kind: 'quote' | 'code'): boolean {
  if (!restore() || !active) return false;
  const ps = pickedParagraphs(), off = ps.length > 0 && ps.every((p) => p.dataset.k === kind);
  for (const p of ps) {
    if (off) { delete p.dataset.k; continue; }
    if (p.dataset.k === 'hr') continue;
    p.dataset.k = kind;
    if (kind === 'code') codeLine(p);
  }
  return true;
}
/** A paragraph made a line of code: no heading, list or size of its own. */
function codeLine(p: HTMLElement): void {
  p.dataset.h = '0';
  for (const k of ['z', 'l', 'd', 'a'] as const) delete p.dataset[k];
  p.removeAttribute('style');
}

/** The numbers of numbered lists, each at its depth, on their paragraphs (`data-m`, as their markers), as
 *  the page counts them (docLines). */
function numberLists(root: HTMLElement): void {
  let nums: number[] = [];
  for (const p of root.children as HTMLCollectionOf<HTMLElement>) {
    const l = p.dataset.k === 'code' || p.dataset.k === 'hr' ? undefined : p.dataset.l, d = Math.min(LIST_DEPTH, Number(p.dataset.d) || 0);
    if (l) { nums.length = d + 1; nums[d] = l === 'number' ? (nums[d] ?? 0) + 1 : 0; } else nums = [];
    const m = l === 'number' ? `${nums[d]}.` : undefined;
    if (m && p.dataset.m !== m) p.dataset.m = m;
    else if (!m && p.dataset.m) delete p.dataset.m;
  }
}

/** The list items what's picked is in one deeper (`by` 1) or one shallower (−1), as Tab and Shift+Tab. */
function deepen(ps: HTMLElement[], by: 1 | -1): void {
  for (const p of ps) {
    if (!p.dataset.l) continue;
    const d = Math.max(0, Math.min(LIST_DEPTH, (Number(p.dataset.d) || 0) + by));
    if (d) p.dataset.d = String(d); else delete p.dataset.d;
  }
}

/** A plain paragraph, empty. */
function emptyPara(): HTMLDivElement {
  const d = document.createElement('div');
  d.dataset.h = '0';
  d.appendChild(document.createElement('br'));
  return d;
}
/** The caret at the start of a paragraph. */
function caretTo(p: HTMLElement): void {
  const r = document.createRange();
  r.setStart(p, 0);
  r.collapse(true);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(r);
}
/** The caret off a table's picture («Таблица в документе»), as it's put by it (a click past it, the caret at
 *  the field's end): in the paragraph after it, or before it, one made for it if there's none to type in. */
function caretOffObject(root: HTMLElement): void {
  const s = getSelection();
  if (!s?.rangeCount || !s.isCollapsed || !root.contains(s.anchorNode)) return;
  const isObj = (e: Element | null | undefined): e is HTMLElement => !!e?.classList.contains('rich-obj');
  let before: Element | null = null, after: Element | null = null;
  if (s.anchorNode === root) { before = root.children[s.anchorOffset - 1] ?? null; after = root.children[s.anchorOffset] ?? null; }
  else {
    let n: Node | null = s.anchorNode;
    while (n && n.parentNode !== root) n = n.parentNode;
    if (!isObj(n as Element)) return;
    before = n as Element;
    after = before.nextElementSibling;
  }
  const plain = (e: Element | null): e is HTMLElement => !!e && !isObj(e) && (e as HTMLElement).dataset.k !== 'hr';
  if (isObj(before)) {
    const to = plain(after) ? after : emptyPara();
    if (to !== after) before.after(to);
    caretTo(to);
  } else if (isObj(after)) {
    if (plain(before)) { const r = document.createRange(); r.selectNodeContents(before); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
    else { const to = emptyPara(); after.before(to); caretTo(to); }
  }
}

/** A table's place copied by the browser (as a paragraph's attributes are, Enter by it): a plain empty
 *  paragraph, the place where it was first kept. */
function oneObjectEach(root: HTMLElement): void {
  const seen = new Set<string>();
  for (const d of [...root.children] as HTMLElement[]) {
    const o = d.dataset.o;
    if (!o) continue;
    if (!seen.has(o) && d.classList.contains('rich-obj')) { seen.add(o); continue; }
    delete d.dataset.o;
    d.removeAttribute('contenteditable');
    d.removeAttribute('class');
    d.removeAttribute('style');
    if (!d.textContent) d.innerHTML = '<br>';
  }
}

/** A divider: `para` made one (empty), or one put after it; the caret in a paragraph after it. */
function divider(para: HTMLElement, replace: boolean): void {
  let hr: HTMLElement = para;
  if (replace) {
    para.innerHTML = '<br>';
    para.dataset.h = '0';
    para.removeAttribute('style');
    delete para.dataset.l;
  } else { hr = emptyPara(); para.after(hr); }
  hr.dataset.k = 'hr';
  const next = hr.nextElementSibling as HTMLElement | null;
  const to = next && !next.textContent && next.dataset.k !== 'hr' ? next : emptyPara();
  if (to !== next) hr.after(to);
  caretTo(to);
}

/** A divider where the caret is (its paragraph, if empty, made one). */
export function richDivider(): boolean {
  if (!restore() || !active) return false;
  const p = pickedParagraphs().pop();
  if (!p) return false;
  divider(p, !p.textContent);
  return true;
}

/** A new table put in its text after the caret's paragraph («Таблица в документе»): 3 by 3, as wide as
 *  the text, a paragraph after it to type on in; the text kept on the board as it is now, for the table
 *  to stand where its room is. */
export function richTable(): boolean {
  if (!restore() || !active) return false;
  const { ed, id, el } = active, doc = ed.board.get(id), p = pickedParagraphs().pop();
  if (!doc || !p) return false;
  const area = textArea(doc), n = 3, cw = Math.floor((area.w / n) * 10) / 10, cols = Array<number>(n).fill(cw);
  const it = ed.newItem('table', doc.x + area.x, doc.y + area.y, { ...newTable(n, 3), ...docTableLook(n), cols, w: cw * n, inDoc: id });
  ed.addItem(it);
  const box = document.createElement('div');
  box.dataset.h = '0';
  box.dataset.o = it.id;
  p.after(box);
  // (Its look as the field has it, toHtml's: from the text with it.)
  const now = fromDom(el, getComputedStyle(el).color);
  const tpl = document.createElement('div');
  tpl.innerHTML = toHtml({ id, text: now.text, rs: now.rs, fs: active.fs } as Item);
  const made = [...tpl.children].find((c) => (c as HTMLElement).dataset.o === it.id);
  if (made) box.replaceWith(made);
  const placed = (made ?? box) as HTMLElement, next = placed.nextElementSibling as HTMLElement | null;
  const to = next && !next.textContent && !next.dataset.o && !next.dataset.k ? next : emptyPara();
  if (to !== next) placed.after(to);
  caretTo(to);
  const after = fromDom(el, getComputedStyle(el).color);
  ed.board.update(id, { text: after.text, rs: after.rs, links: remapLinks(doc.text ?? '', after.text, doc.links) });
  return true;
}

/** Where a place in the field is in its text (its paragraphs one each, a line break between: see fromDom). */
function indexAt(root: HTMLElement, node: Node, off: number): number {
  // (Not counting the gap put after code to type past it: see rewrite.)
  let base = 0;
  const paras = [...root.children], len = (s: string | null) => (s ?? '').replace(/\u200B/g, '').length;
  if (node === root) { for (const p of paras.slice(0, off)) base += len(p.textContent) + 1; return Math.max(0, base - (off >= paras.length ? 1 : 0)); }
  for (const para of paras) {
    if (para === node || para.contains(node)) {
      const r = document.createRange();
      r.setStart(para, 0);
      r.setEnd(node, off);
      return base + len(r.toString());
    }
    base += len(para.textContent) + 1;
  }
  return Math.max(0, base - 1);
}

/** The field remade from its text and styles changed by `fn` (on what's picked, s…e), what it gives back
 *  picked then. */
function rewrite(fn: (text: string, rs: TextRun[] | undefined, s: number, e: number) => { text: string; rs: TextRun[] | undefined; s: number; e: number } | null): boolean {
  if (!active) return false;
  const el = active.el, sel = getSelection();
  if (!sel?.rangeCount || !el.contains(sel.anchorNode)) return false;
  const r = sel.getRangeAt(0), s = indexAt(el, r.startContainer, r.startOffset), e = indexAt(el, r.endContainer, r.endOffset);
  const was = fromDom(el, getComputedStyle(el).color), out = fn(was.text, was.rs, s, e);
  if (!out) return false;
  el.innerHTML = toHtml({ id: active.id, text: out.text, rs: out.rs, fs: active.fs } as Item);
  const a = domAt(el, out.s, out.e > out.s), b = domAt(el, out.e);
  if (a && b) {
    const q = document.createRange();
    q.setStart(a[0], a[1]);
    q.setEnd(b[0], b[1]);
    // (The caret at the end of code: past it, what's typed next not code.)
    const code = out.s === out.e && a[0].nodeType === Node.TEXT_NODE && a[1] === (a[0].textContent ?? '').length ? (a[0].parentElement as HTMLElement | null) : null;
    if (code && code !== el && (code.dataset.code !== undefined || code.style.fontFamily.includes('JetBrains Mono'))) {
      const gap = document.createTextNode('\u200B');
      code.after(gap);
      q.setStart(gap, 1);
      q.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(q);
  }
  return true;
}

/** Code on what's picked (off again if it's code already). */
export function richCode(): boolean {
  if (!restore()) return false;
  // (Any of it code already: none of it code any more.)
  return rewrite((text, rs, s, e) => (e > s ? { text, rs: setRun(rs, s, e, 'm', !(rs ?? []).some((r) => r.m && r.s < e && r.e > s)), s, e } : null));
}

/** What's on what's picked: bold, italic, underlined, struck through, code; the caret's paragraph's level,
 *  list, size, alignment and kind. */
export function richState() {
  if (!active) return null;
  const q = (c: string) => { try { return document.queryCommandState(c); } catch { return false; } };
  const root = active.el, paragraphs = pickedParagraphs(), p = paragraphs[0];
  const sel = getSelection(), range = sel?.rangeCount ? sel.getRangeAt(0) : null;
  const anchor = sel?.anchorNode;
  const here = anchor instanceof Element ? anchor : anchor?.parentElement;
  // Read the styled span itself, including when the selection starts at a paragraph boundary.
  const selected = new Set<Element>();
  if (range && !range.collapsed) for (const para of paragraphs) {
    const walk = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (!range.intersectsNode(t) || (t === range.startContainer && range.startOffset === t.textContent?.length) ||
          (t === range.endContainer && range.endOffset === 0)) continue;
      if (t.parentElement) selected.add(t.parentElement);
    }
  }
  if (!selected.size) selected.add(here && here !== root && root.contains(here) ? here : p ?? root);
  const elements = [...selected];
  const styles = elements.map(el => getComputedStyle(el));
  const first = styles[0], rootColor = getComputedStyle(root).color;
  const mixedColor = styles.some(s => s.color !== first.color);
  const mixedFont = styles.some(s => s.fontFamily !== first.fontFamily);
  const z = styles.every(s => s.fontSize === first.fontSize) ? parseFloat(first.fontSize) : 0;
  const family = first.fontFamily.split(',')[0].replace(/["']/g, '');
  const ff = Object.keys(FONTS).find(key => FONTS[key].label === family);
  const h = Number(p?.dataset.h) || 0;
  // A browser command can report just the first word's state for a mixed selection.
  const typing = !range || range.collapsed;
  // At a caret the browser keeps the next character's colour before it has created a styled span.
  let color = first.color;
  if (range?.collapsed && root.contains(range.startContainer)) {
    try { color = document.queryCommandValue('foreColor') || color; } catch { /* Use the surrounding span. */ }
  }
  const decorated = (line: string) => elements.every(el => {
    for (let node: Element | null = el; node && node !== root; node = node.parentElement) {
      if (getComputedStyle(node).textDecorationLine.includes(line)) return true;
    }
    return false;
  });
  return {
    b: typing ? q('bold') : styles.every(s => parseInt(s.fontWeight) >= 600),
    i: typing ? q('italic') : styles.every(s => s.fontStyle === 'italic'),
    u: typing ? q('underline') : decorated('underline'),
    x: typing ? q('strikeThrough') : decorated('line-through'),
    m: elements.every(el => !!el.closest('[data-code]') || !!el.closest('span')?.style.fontFamily.includes('JetBrains Mono')),
    h, mixedStyle: paragraphs.some(el => (Number(el.dataset.h) || 0) !== h || el.dataset.k !== p?.dataset.k),
    l: paragraphs.every(el => el.dataset.l === p?.dataset.l) ? p?.dataset.l : undefined,
    a: styles.every(s => s.textAlign === first.textAlign) ? first.textAlign : 'mixed',
    k: p?.dataset.k, d: Number(p?.dataset.d) || 0, z, ff, mixedFont, mixedColor,
    color: color === rootColor ? undefined : colorKey(color) };
}

/** Markdown typed at a paragraph's start, before a space («Markdown в документе»): what it makes it. */
function markdownStart(before: string): { h?: number; l?: string; k?: string } | null {
  if (/^#{1,6}$/.test(before)) return { h: before.length };
  if (before === '>') return { k: 'quote' };
  if (/^[-*+–•]$/.test(before)) return { l: 'bullet' };
  if (/^\d+\.$/.test(before)) return { l: 'number' };
  // (As GitHub has it too, «- [ ] »; «[х]» typed in Russian.)
  if (/^([-*+–] ?)?\[ ?\]$/.test(before)) return { l: 'todo' };
  if (/^([-*+–] ?)?\[[xх]\]$/i.test(before)) return { l: 'done' };
  return null;
}

/** Typed in a paragraph alone, made so at once: «[]» a checklist's item, «---» a divider (dashes the Mac
 *  joins as they're typed, «–-», «—-», as well; one «—» alone a dash: a divider by Enter, see dashLine). */
function markdownWhole(t: string): { l?: string; hr?: boolean; code?: boolean } | null {
  if (t === '```') return { code: true };
  if (/^\[ ?\]$/.test(t)) return { l: 'todo' };
  if (/^\[[xх]\]$/i.test(t)) return { l: 'done' };
  if (t.length >= 2 && /^[-–—]+$/.test(t) && [...t].reduce((n, c) => n + (c === '—' ? 3 : c === '–' ? 2 : 1), 0) >= 3) return { hr: true };
  if (/^(\*{3,}|_{3,})$/.test(t)) return { hr: true };
  return null;
}
/** A paragraph that's a divider by Enter: dashes, stars or underscores, two or more (or one long dash). */
const dashLine = (t: string) => /^([-–—]{2,}|—|\*{3,}|_{3,})$/.test(t);

/** Keep separate non-editable paragraphs for the caret and deletion. Members
 * after the first share its vertical space, each with its own click target. */
function arrangeFormulas(el: HTMLElement, doc: Item) {
  if (!el.querySelector(':scope > .rich-obj[data-o]')) return;
  const entries = [...el.children].flatMap((node, at) => {
    const block = node as HTMLElement, id = block.dataset.o;
    const item = id && docObjectIn(doc, id);
    return item && item.type === 'formula' ? [{ at, item, block }] : [];
  });
  const area = textArea(doc);
  const slots = formulaSlots(entries, { w: area.w, h: area.h - OBJ_GAP * 2 });
  for (const { item, block } of entries) {
    const slot = slots.get(item.id)!;
    const height = slot.row.height + OBJ_GAP * 2;
    block.style.width = item.w + 'px';
    block.style.height = height + 'px';
    block.style.marginLeft = slot.x + 'px';
    block.style.marginTop = slot.first ? '' : -height + 'px';
    block.style.maskPosition = '0 ' + (slot.y + OBJ_GAP) + 'px';
    // Limit hit testing too when two formulas share the same horizontal space.
    block.style.clipPath = `inset(${slot.y}px 0 ${Math.max(0, slot.row.height - item.h - slot.y)}px 0)`;
  }
}

/** Keep ink out of the editable DOM, including its clipboard and undo stack. */
function paintEditingMarks(canvas: HTMLCanvasElement, doc: Item, page: number, theme = readTheme()) {
  const scale = Math.min(2, 4096 / Math.max(doc.w, doc.h));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = Math.ceil(doc.w * scale);
  canvas.height = Math.ceil(doc.h * scale);
  ctx.setTransform(scale, 0, 0, scale, -doc.x * scale, -doc.y * scale);
  // The opaque backing of the text field moves here, underneath the ink.
  // It also hides the old position of a table while typing moves it.
  const area = textArea(doc);
  ctx.fillStyle = theme.surface;
  ctx.fillRect(doc.x + area.x, doc.y + area.y, area.w, area.h);
  drawMarks(ctx, doc, theme, page);
}

export function RichEditor({ editor, item }: { editor: Editor; item: Item }) {
  const boardDark = useDarkTheme();
  const paper = boardDark ? slideEditorTheme(editor.board, item.id) : undefined;
  const dark = boardDark && !paper;
  const marks = useRef<HTMLCanvasElement>(null);
  const ref = useRef<HTMLDivElement>(null), done = useRef(false), plain = useRef(false), added = useRef<HTMLElement | null>(null), id = item.id, fs = item.fs ?? 16;

  /** Done with it: its text and styles kept (as typed text is, see commitText). */
  const commit = (event?: React.FocusEvent) => {
    if (event?.relatedTarget?.matches?.('.tf-size-input')) return;
    const el = ref.current;
    if (done.current || !el) return;
    done.current = true;
    // (The line put over it or under it for a double click there, left empty: not kept.)
    if (added.current?.isConnected && !added.current.textContent && el.children.length > 1) added.current.remove();
    const { text, rs, urls } = fromDom(el, getComputedStyle(el).color);
    // (A table put in it whose place was taken out as it was typed in: gone with it, «Таблица в документе».)
    const was = editor.board.get(id), kept = new Set((rs ?? []).filter((r) => r.o).map((r) => r.o));
    // (And one pasted in it, Markdown's, whose place went before it was kept.)
    const gone = was ? [...new Set([...objectsIn(was), ...editor.board.list().filter((i) => i.inDoc === id).map((i) => i.id)])].filter((o) => !kept.has(o)) : [];
    // (Its links moved with what was typed before them, as its styles are: commitText's own remapping
    // finds the text changed already. And those pasted with their addresses, «Markdown полностью».)
    const label = editor.editLinkLabel;
    const moved = was?.links && label ? remapLinkLabel(was.text ?? '', text, was.links, label)
      : remapLinks(was?.text ?? '', text, was?.links);
    const pasted = urls.filter((u) => !moved?.some((k) => k.s < u.e && k.e > u.s));
    const links = pasted.length ? [...(moved ?? []), ...pasted] : moved;
    editor.board.update(id, { text, rs, ...((was?.links || links) && { links }) });
    if (gone.length) editor.board.remove(gone);
    editor.commitText(id, text);
  };

  useLayoutEffect(() => {
    const el = ref.current!;
    el.innerHTML = toHtml(item);
    arrangeFormulas(el, item);
    active = { el, fs, range: null, ed: editor, id };
    document.execCommand('defaultParagraphSeparator', false, 'div');
    // (Not scrolled by the browser to what's picked: to where its page starts, see below.)
    el.focus({ preventScroll: true });
    // The caret at its end (or all of the page shown picked, as text opened for typing has all of it: of
    // several pages, that one's alone).
    const sel = getSelection(), r = document.createRange(), page = pageShown(item);
    r.selectNodeContents(el);
    const label = editor.editLinkLabel;
    if (label) {
      const a = domAt(el, label.s, true), b = domAt(el, label.e);
      if (a && b) { r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]); }
    } else if (editor.editCaret !== 'all') r.collapse(editor.editCaret === 'above');
    else {
      const on = docLines(item).filter((l) => l.page === page), a = on.length ? domAt(el, on[0].s) : null, b = on.length ? domAt(el, on[on.length - 1].e) : null;
      if (a && b) { r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]); }
    }
    sel?.removeAllRanges();
    sel?.addRange(r);
    // (At its end, a table last in it: on a line of its own under it.)
    if (editor.editCaret === 'end') caretOffObject(el);
    // Double-clicked under its text or over it: on a plain line there, a new one past a list, a checklist, a
    // quote, code or a table (not going on with it), else the last or first one there.
    const special = (p: Element | null) => !!p && (!!(p as HTMLElement).dataset.l || !!(p as HTMLElement).dataset.k || !!(p as HTMLElement).dataset.o);
    const caret = editor.editCaret;
    if (typeof caret === 'object' && 'afterDrawing' in caret) {
      const block = [...el.children].find(p => (p as HTMLElement).dataset.o === caret.afterDrawing);
      if (block) {
        const next = block.nextElementSibling as HTMLElement | null;
        if (next && !next.textContent && !special(next)) caretTo(next);
        else {
          const p = emptyPara();
          block.after(p);
          added.current = p;
          caretTo(p);
        }
      }
    } else if (editor.editCaret === 'below') {
      const last = el.lastElementChild;
      if (special(last) || !last) { const p = emptyPara(); el.append(p); caretTo(p); added.current = p; }
    } else if (editor.editCaret === 'above') {
      const first = el.firstElementChild as HTMLElement | null;
      if (special(first) || !first) { const p = emptyPara(); el.prepend(p); caretTo(p); added.current = p; } else caretTo(first);
    }
    // Opened on a page past the first (its pager turned): scrolled to where that page starts, not the top,
    // its first line at the top; again a frame on, past anything the browser did to show what's picked.
    // (The page shown in it, as it was opened on, or as the caret's gone on to, see follow below.)
    let shownNow = page;
    const toPage = (lines = docLines(item), n = shownNow) => {
      const first = lines.find((l) => l.page === n), at = first && domAt(el, first.s);
      if (!at) return;
      // (Its first letter's box: where a line wraps, the place before it is the end of the line above.)
      const q = document.createRange();
      q.setStart(at[0], at[1]);
      if (at[0].nodeType === Node.TEXT_NODE && at[1] < (at[0].textContent ?? '').length) q.setEnd(at[0], at[1] + 1);
      const top = (q.getClientRects()[0] ?? (at[0].nodeType === Node.TEXT_NODE ? at[0].parentElement : at[0] as Element)?.getBoundingClientRect())?.top;
      if (top !== undefined) el.scrollTop += (top - el.getBoundingClientRect().top) / editor.cam.z;
    };
    // Kept on its page while it's typed in: scrolled back there whatever scrolls it (the browser bringing
    // what's picked into sight, a selection dragged past its top or bottom, a wheel).
    // (One of a single page too: typed on past its end, the next one shown, its pager turned, see follow.)
    const paged = true;
    let target = 0, last = page === pagesOf(item).length - 1;
    const settle = () => { if (paged && Math.abs(el.scrollTop - target) > 1) el.scrollTop = target; };
    if (page > 0) {
      toPage();
      target = el.scrollTop;
      requestAnimationFrame(() => { toPage(); target = el.scrollTop; });
    }
    el.addEventListener('scroll', settle);
    // Numbered lists counted at each depth as they're changed (numberLists).
    numberLists(el);
    const counted = new MutationObserver(changes => {
      numberLists(el);
      if (changes.some(c => c.target === el)) arrangeFormulas(el, item);
    });
    counted.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-l', 'data-d', 'data-k'] });
    // And a selection dragged with the mouse past its first or last line held there (`span` follows the text
    // as it's typed in, see Range; the last page's to the end of it all).
    const span = document.createRange();
    let spanSet = false;
    const setSpan = (lines: ReturnType<typeof docLines>, n: number) => {
      const on = lines.filter((l) => l.page === n), a = on.length ? domAt(el, on[0].s) : null, b = on.length ? domAt(el, on[on.length - 1].e) : null;
      spanSet = !!(a && b);
      if (a && b) { span.setStart(a[0], a[1]); span.setEnd(b[0], b[1]); }
    };
    setSpan(docLines(item), page);
    let dragging = false;
    const down = () => { dragging = true; }, up = () => { dragging = false; };
    el.addEventListener('pointerdown', down);
    // (Clicked on a table's picture, or by it: the caret in a paragraph next to it, see caretOffObject.)
    const offObject = () => requestAnimationFrame(() => caretOffObject(el));
    el.addEventListener('click', offObject);
    window.addEventListener('pointerup', up);
    const clamp = () => {
      const s = getSelection();
      if (!paged || !dragging || !spanSet || !s?.rangeCount || !el.contains(s.anchorNode) || !s.focusNode) return;
      if (last) span.setEnd(el, el.childNodes.length);
      const fit = (n: Node, o: number): [Node, number] => { const c = span.comparePoint(n, o); return c < 0 ? [span.startContainer, span.startOffset] : c > 0 ? [span.endContainer, span.endOffset] : [n, o]; };
      const [an, ao] = fit(s.anchorNode!, s.anchorOffset), [fn, fo] = fit(s.focusNode, s.focusOffset);
      if (an !== s.anchorNode || ao !== s.anchorOffset || fn !== s.focusNode || fo !== s.focusOffset) s.setBaseAndExtent(an, ao, fn, fo);
    };
    // The caret gone off the page shown (typed on past its end, taken up or down past it by the keys): the
    // page it's on shown now, its first line at the top as ever, the pager under the sheet turned with it.
    const follow = () => {
      const s = getSelection();
      if (!paged || dragging || !s?.rangeCount || !s.isCollapsed || !el.contains(s.focusNode)) return;
      const r = s.getRangeAt(0), box = r.getClientRects()[0] ?? (s.focusNode!.nodeType === Node.TEXT_NODE ? s.focusNode!.parentElement : (s.focusNode as Element))?.getBoundingClientRect();
      const f = el.getBoundingClientRect();
      if (!box || (box.top >= f.top - 1 && box.bottom <= f.bottom + 1)) return;
      // (Not with text straight in the field, as when all of it was taken away: fromDom would remake it.)
      if ([...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent)) return;
      const now = fromDom(el, getComputedStyle(el).color), at = indexAt(el, s.focusNode!, s.focusOffset);
      const lines = docLines({ ...item, text: now.text, rs: now.rs } as Item), line = lines.find((l) => at >= l.s && at <= l.e) ?? lines[lines.length - 1];
      if (!line || line.page === shownNow) return;
      shownNow = line.page;
      showPage(id, shownNow);
      last = shownNow === Math.max(...lines.map((l) => l.page));
      setSpan(lines, shownNow);
      target = 0;
      el.scrollTop = 0;
      toPage(lines, shownNow);
      target = el.scrollTop;
      editor.requestRender();
      if (marks.current) count();
    };
    document.addEventListener('selectionchange', follow);
    el.addEventListener('input', follow);
    // Its pages counted as it's typed (a moment after), its pager under the sheet showing them, the page the
    // caret's on its number.
    let counting = 0;
    const count = () => {
      clearTimeout(counting);
      counting = window.setTimeout(() => {
        if ([...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent)) return;
        const now = fromDom(el, getComputedStyle(el).color), draft = { ...item, text: now.text, rs: now.rs };
        const lines = docLines(draft);
        setLivePages(id, Math.max(1, ...lines.map((l) => l.page + 1)));
        if (marks.current && item.docMarks) {
          draft.docMarks = trackDocMarks(item.docMarks, item.text ?? '', draft.text);
          paintEditingMarks(marks.current, draft, shownNow, paper);
        }
        editor.requestRender();
      }, 120);
    };
    el.addEventListener('input', count);
    const inkChanges = marks.current ? new MutationObserver(count) : null;
    if (marks.current) {
      paintEditingMarks(marks.current, item, page, paper);
      inkChanges?.observe(el, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['style', 'data-l', 'data-h', 'data-d', 'data-k'] });
      if (added.current) count();
    }
    document.addEventListener('selectionchange', clamp);
    // A selection dragged with the mouse: picked here, not by the browser, from where it's pressed to the
    // place in the text nearest the pointer, along the line it's level with when it's past the text's left
    // or right edge (in the sheet's margin: the browser's own took the lines over it there, if only for a
    // moment). A press on a table's picture is left to the browser.
    let from: [Node, number] | null = null;
    const placeAt = (x: number, y: number): Range | null => {
      // (Over the text: from its first line's start; under it, to its last line's end.)
      const r = el.getBoundingClientRect(), cx = y < r.top ? r.left + 1 : y > r.bottom ? r.right - 1 : Math.max(r.left + 1, Math.min(r.right - 1, x));
      const at = document.caretRangeFromPoint?.(cx, Math.max(r.top + 1, Math.min(r.bottom - 1, y)));
      return at && el.contains(at.startContainer) && !(at.startContainer as Element).closest?.('.rich-obj') && !at.startContainer.parentElement?.closest('.rich-obj') ? at : null;
    };
    // The first two clicks may land on the canvas. Continue the sequence in the new field.
    let lastClick: { x: number; y: number; time: number; count: number } | undefined;
    const pick = (at: Range, count: number, s: Selection) => {
      dragging = false;
      from = null;
      s.collapse(at.startContainer, at.startOffset);
      const para = paragraphAt(el);
      if (count >= 5) s.selectAllChildren(el);
      else if (count === 4 && para) s.selectAllChildren(para);
      else if (count === 3) {
        // Use the browser's visual line, including soft wraps and mixed font sizes.
        s.modify('move', 'backward', 'lineboundary');
        s.modify('extend', 'forward', 'lineboundary');
      } else if (para) {
        const text = para.textContent ?? '';
        const pos = at.cloneRange();
        pos.setStart(para, 0);
        const offset = pos.toString().length;
        const words = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text);
        const here = words.containing(offset), prev = words.containing(offset - 1);
        const word = here?.isWordLike ? here : prev?.isWordLike ? prev : here;
        if (!word) return;
        const base = indexAt(el, para, 0) + word.index;
        const a = domAt(el, base, true), b = domAt(el, base + word.segment.length);
        if (a && b) s.setBaseAndExtent(a[0], a[1], b[0], b[1]);
      }
    };
    const initial = editor.editCaret;
    if (typeof initial === 'object' && 'x' in initial && sel) {
      const at = placeAt(initial.x, initial.y);
      if (at) {
        pick(at, 2, sel);
        lastClick = { ...initial, time: performance.now(), count: 2 };
      }
    }
    const press = (e: MouseEvent) => {
      if (e.button !== 0 || e.defaultPrevented) return;
      const at = placeAt(e.clientX, e.clientY), s = getSelection();
      if (!at || !s) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      const x = e.clientX, y = e.clientY, time = performance.now();
      const repeats = lastClick && time - lastClick.time < 450 && Math.hypot(x - lastClick.x, y - lastClick.y) <= 5;
      const count = e.shiftKey ? 1 : repeats && lastClick ? lastClick.count + 1 : e.detail === 2 ? 2 : 1;
      lastClick = e.shiftKey || count === 5 ? undefined : { x, y, time, count };
      if (count > 1) { pick(at, count, s); return; }
      if (e.shiftKey && s.rangeCount && el.contains(s.anchorNode)) s.setBaseAndExtent(s.anchorNode!, s.anchorOffset, at.startContainer, at.startOffset);
      else s.setBaseAndExtent(at.startContainer, at.startOffset, at.startContainer, at.startOffset);
      from = [s.anchorNode!, s.anchorOffset];
    };
    const drag = (e: MouseEvent) => {
      if (!from || !(e.buttons & 1)) return;
      const at = placeAt(e.clientX, e.clientY), s = getSelection();
      if (!at || !s || !el.contains(from[0])) return;
      if (s.anchorNode !== from[0] || s.anchorOffset !== from[1] || s.focusNode !== at.startContainer || s.focusOffset !== at.startOffset) s.setBaseAndExtent(from[0], from[1], at.startContainer, at.startOffset);
    };
    const letGo = () => { from = null; };
    el.addEventListener('mousedown', press);
    window.addEventListener('mousemove', drag);
    window.addEventListener('mouseup', letGo);
    // What's picked in it kept, for the panel's buttons to work on after a press there.
    const keep = () => { const s = getSelection(); if (active && s?.rangeCount && el.contains(s.anchorNode)) active.range = s.getRangeAt(0).cloneRange(); };
    document.addEventListener('selectionchange', keep);
    // Typed over, or taken out (Backspace, Delete, cut), what's picked with a table in it («Таблица в
    // документе»: a selection can include a table along with text): the text alone taken out (and
    // typed in anew), the table kept, after it. A table goes by Backspace or Delete by it, nothing picked.
    const typedOver = (e: InputEvent) => {
      const s = getSelection(), t = e.inputType;
      const typing = t === 'insertText' || t === 'insertParagraph' || t === 'insertLineBreak', taking = t.startsWith('delete');
      if ((!typing && !taking) || !s?.rangeCount || s.isCollapsed) return;
      const r = s.getRangeAt(0), objs = [...el.querySelectorAll<HTMLElement>('.rich-obj')].filter((o) => r.intersectsNode(o));
      if (!objs.length) return;
      e.preventDefault();
      const kept = objs.map((o) => o.cloneNode(true) as HTMLElement);
      if (t === 'deleteByCut') void navigator.clipboard?.writeText?.(s.toString()).catch(() => {});
      document.execCommand('delete');
      if (t === 'insertText') document.execCommand('insertText', false, e.data ?? '');
      else if (typing) document.execCommand('insertParagraph');
      const at = paragraphAt(el);
      if (at) at.after(...kept);
      else el.append(...kept);
      // (The caret where the text was, not on the table: see caretOffObject.)
      caretOffObject(el);
    };
    el.addEventListener('beforeinput', typedOver);
    const onCommit = () => commit();
    window.addEventListener('planx:commit-edit', onCommit);
    return () => {
      el.removeEventListener('beforeinput', typedOver);
      el.removeEventListener('scroll', settle);
      counted.disconnect();
      inkChanges?.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('click', offObject);
      window.removeEventListener('pointerup', up);
      el.removeEventListener('mousedown', press);
      window.removeEventListener('mousemove', drag);
      window.removeEventListener('mouseup', letGo);
      document.removeEventListener('selectionchange', clamp);
      document.removeEventListener('selectionchange', follow);
      el.removeEventListener('input', follow);
      el.removeEventListener('input', count);
      clearTimeout(counting);
      setLivePages(id, null);
      document.removeEventListener('selectionchange', keep);
      window.removeEventListener('planx:commit-edit', onCommit);
      commit();
      if (active?.el === el) active = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const wide = item.rs?.some(r => r.o && editor.board.get(r.o)?.inkFull);
  const area = textArea(item), z = editor.cam.z, p = editor.toScreen({ x: item.x + (wide ? 0 : area.x), y: item.y + area.y }), st = fontOf(item);
  return (
    <>
    {!!item.docMarks?.length && <canvas ref={marks} aria-hidden style={{
      position: 'fixed', pointerEvents: 'none', zIndex: 4, left: p.x - (wide ? 0 : area.x) * z,
      top: p.y - area.y * z, width: item.w * z, height: item.h * z,
    }} />}
    <div ref={ref} className="rich-edit" contentEditable suppressContentEditableWarning spellCheck={false} role="textbox" aria-multiline aria-label="Текст документа"
      style={{
        // (Room under its text a page tall: a last page half full scrolled to its first line at the top too.)
        ...{ '--text-link': linkInk(dark) },
        ...(paper && { '--ink': paper.ink, '--surface': paper.surface }),
        left: p.x, top: p.y, width: wide ? item.w : area.w, height: area.h, paddingBottom: area.h,
        backgroundColor: item.docMarks?.length ? 'transparent' : undefined,
        paddingLeft: wide ? area.x : undefined, paddingRight: wide ? item.w - area.x - area.w : undefined, transform: `scale(${z})`,
        fontSize: fs, lineHeight: DOC_LINE, fontWeight: st.weight, fontStyle: st.italic ? 'italic' : undefined,
        fontFamily: FONTS[st.family ?? DEFAULT_FONT]?.css, color: item.tc ? cssColor(item.tc) : undefined, textAlign: item.ta ?? 'left',
      }}
      onBlur={commit}
      onDoubleClick={e => {
        const oid = (e.target as HTMLElement).closest<HTMLElement>('.rich-obj')?.dataset.o;
        const block = oid && editor.board.get(oid);
        if (!block || block.inDoc !== id || block.lock) return;
        if (block.type === 'formula' && labOn('formula')) {
          e.preventDefault();
          commit();
          editor.openFormula(block.id);
          return;
        }
        if (!block.docInk || !labOn('docInk')) return;
        e.preventDefault();
        commit();
        resumeDrawing(editor, block);
      }}
      onClick={e => {
        if (e.button !== 0 || e.shiftKey || e.altKey || !getSelection()?.isCollapsed ||
            !labOn('docLinks') || !labOn('textLink')) return;
        const link = (e.target as Element).closest<HTMLElement>('[data-link]');
        const url = link?.dataset.url || link?.dataset.link;
        if (!url || localDocFragment(item, url) === null) return;
        // Resolve after saving, so newly pasted headings and changed page breaks are included.
        commit();
        const doc = editor.board.get(id);
        if (doc) openUrl(editor, url, doc);
      }}
      onPaste={(e) => {
        // Pasted with what a document has of its styling (cleanPaste); Cmd+Shift+V (or nothing but text
        // copied) as plain text.
        // (Taken here alone: not on to the board, which would paste it there too.)
        e.preventDefault();
        e.stopPropagation();
        const asIs = plain.current, html = asIs ? '' : e.clipboardData.getData('text/html'), plainText = e.clipboardData.getData('text/plain');
        plain.current = false;
        // (Plain text written in Markdown, «Markdown в документе»: as what it marks, a heading, a list…)
        // («Markdown полностью»: its tables ours, put in it, its links kept as links.)
        let md = '';
        // Editors often also put a syntax-coloured HTML copy of the Markdown source on the clipboard.
        const internalMd = labOn('docLinks') && /\[[^\]\n]+\]\(#[^)\n]*\)|\[\[#/.test(plainText);
        if (!asIs && (!html || internalMd) && labOn('docMd') && looksLikeMarkdown(plainText)) {
          const parsed = fromMarkdown(plainText), doc = editor.board.get(id);
          const t = parsed.tables?.length && doc ? placeMdTables(editor, { ...doc, text: parsed.text, rs: parsed.rs, links: parsed.links }, parsed.tables) : parsed;
          md = toHtml({ id, text: t.text, rs: t.rs, links: t.links, fs } as Item, true);
        }
        const clean = md || (html && cleanPaste(html, fs)), tpl = document.createElement('div');
        tpl.innerHTML = clean || '';
        const blocks = [...tpl.children] as HTMLElement[];
        if (blocks.length === 1 && blocks[0].dataset.h === '0' && !blocks[0].dataset.l && !blocks[0].dataset.k) document.execCommand('insertHTML', false, blocks[0].innerHTML);
        else if (blocks.length && ref.current) {
          // Paragraphs, or a heading: put in as paragraphs of their own where the caret is (the paragraph
          // it's in split there), the caret after them.
          const root = ref.current;
          if (!getSelection()?.isCollapsed) document.execCommand('delete');
          document.execCommand('insertParagraph');
          const after = paragraphAt(root), before = after?.previousElementSibling;
          blocks.forEach((b) => root.insertBefore(b, after ?? null));
          if (before && !before.textContent) before.remove();
          if (after && !after.textContent) after.remove();
          const last = blocks[blocks.length - 1], r = document.createRange();
          r.selectNodeContents(last);
          r.collapse(false);
          getSelection()?.removeAllRanges();
          getSelection()?.addRange(r);
        }
        else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
      onInput={() => {
        if (ref.current) oneObjectEach(ref.current);
        // A new paragraph after a heading (Enter at its end): plain text.
        const s = getSelection(), el = ref.current;
        let n: Node | null = s?.anchorNode ?? null;
        while (n && n.parentNode !== el) n = n.parentNode;
        const para = n as HTMLElement | null;
        if (!para?.dataset) return;
        const prev = para.previousElementSibling as HTMLElement | null;
        if (para.dataset.h !== '0' && !para.textContent && prev) { para.dataset.h = '0'; para.removeAttribute('style'); }
        // Typed in a divider: text again. A new paragraph after one (Enter on it): plain, and after a ticked
        // item of a checklist, one not ticked.
        if (para.dataset.k === 'hr' && (para.textContent || prev?.dataset.k === 'hr')) delete para.dataset.k;
        if (para.dataset.l === 'done' && !para.textContent && prev?.dataset.l) para.dataset.l = 'todo';
        // «[]» or «---» typed in a paragraph alone («Markdown в документе»): a checklist's item, a divider, at once.
        const md = labOn('docMd') && para.dataset.k !== 'hr' ? markdownWhole((para.textContent ?? '').replace(/\u200B/g, '')) : null;
        if (md?.hr) divider(para, true);
        else if (md?.l) { para.innerHTML = '<br>'; para.dataset.l = md.l; caretTo(para); }
        // («```»: a block of code started there.)
        else if (md?.code) { para.innerHTML = '<br>'; para.dataset.k = 'code'; codeLine(para); caretTo(para); }
      }}
      onPointerDown={(e) => {
        // Clicked under a table last in it («Таблица в документе»): a line under it to type on.
        const el = ref.current, t = e.target as HTMLElement, last = el?.lastElementChild as HTMLElement | null;
        if (last?.classList.contains('rich-obj') && e.clientY > last.getBoundingClientRect().bottom) {
          e.preventDefault();
          const p = emptyPara();
          last.after(p);
          caretTo(p);
          return;
        }
        // A checklist's box clicked: ticked, or not any more (the caret where it was).
        const para = el && t.parentElement === el ? t : null;
        if (!para || (para.dataset.l !== 'todo' && para.dataset.l !== 'done')) return;
        const box = parseFloat(getComputedStyle(para).paddingLeft) * editor.cam.z, x = e.clientX - para.getBoundingClientRect().left;
        if (x < box - 4 * editor.cam.z && x > box - LIST_IN * editor.cam.z) {
          e.preventDefault();
          para.dataset.l = para.dataset.l === 'done' ? 'todo' : 'done';
        }
      }}
      onKeyDown={(e) => {
        // (Typed by a table's picture: in a paragraph next to it, not on it, see caretOffObject.)
        if (ref.current && (e.key.length === 1 || e.key === 'Enter') && !e.metaKey && !e.ctrlKey) caretOffObject(ref.current);
        // In a list: Enter in an empty item ends the list there, Backspace at an item's start takes it out
        // of the list (as in Word). In a quote, the same: out of the quote.
        const para = ref.current && paragraphAt(ref.current), sel = getSelection();
        const atStart = !!para && !!sel?.isCollapsed && (() => { const r = document.createRange(); r.selectNodeContents(para); r.setEnd(sel.anchorNode!, sel.anchorOffset); return !r.toString(); })();
        const out = (e.key === 'Enter' && !e.shiftKey && !para?.textContent) || (e.key === 'Backspace' && atStart);
        if (para?.dataset.l && out) {
          e.preventDefault();
          // (An item of a list in a list: one shallower first, by Enter or Backspace, as in Word.)
          if (Number(para.dataset.d) > 0) { deepen([para], -1); return; }
          delete para.dataset.l;
          delete para.dataset.d;
          return;
        }
        if (para?.dataset.k === 'quote' && out) {
          e.preventDefault();
          delete para.dataset.k;
          return;
        }
        // A block of code: Enter in an empty line at its end, or Backspace at its first line's start, out of it.
        const next = para?.nextElementSibling as HTMLElement | null, before0 = para?.previousElementSibling as HTMLElement | null;
        if (para?.dataset.k === 'code' && ((e.key === 'Enter' && out && next?.dataset.k !== 'code') || (e.key === 'Backspace' && atStart && before0?.dataset.k !== 'code'))) {
          e.preventDefault();
          delete para.dataset.k;
          return;
        }
        // Tab in a block of code: two spaces; in a list, its items one deeper (Shift+Tab, one shallower).
        if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey && labOn('docMd') && para) {
          const ps = pickedParagraphs();
          if (para.dataset.k === 'code') { e.preventDefault(); if (!e.shiftKey) document.execCommand('insertText', false, '  '); return; }
          if (ps.some((p) => p.dataset.l)) { e.preventDefault(); deepen(ps, e.shiftKey ? -1 : 1); return; }
        }
        const prev = para?.previousElementSibling as HTMLElement | null;
        // An empty line by a table («Таблица в документе»): Backspace or Delete on one over it, the line gone
        // (the table up to the top of the text, if it was the first); Backspace on one under it, the line
        // gone too (the last one kept, the table not taken with it).
        const isObj = (n: Element | null | undefined) => !!n?.classList.contains('rich-obj');
        if ((e.key === 'Backspace' || e.key === 'Delete') && para && !isObj(para) && !para.textContent && sel?.isCollapsed) {
          if (isObj(next)) {
            e.preventDefault();
            para.remove();
            if (prev && !isObj(prev)) { const r = document.createRange(); r.selectNodeContents(prev); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
            else { const r = document.createRange(); r.setStartAfter(next!); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); caretOffObject(ref.current!); }
            return;
          }
          if (e.key === 'Backspace' && isObj(prev)) {
            e.preventDefault();
            if (next) { para.remove(); caretTo(next); }
            return;
          }
        }
        // Backspace just after a divider: the divider gone.
        if (e.key === 'Backspace' && atStart && prev?.dataset.k === 'hr') {
          e.preventDefault();
          prev.remove();
          return;
        }
        // Markdown as it's typed («Markdown в документе»): at a paragraph's start «# » a heading (to six
        // #s), «> » a quote, «- » a list, «1. » a numbered one, «[] » a checklist; «---» and Enter a
        // divider; `code` in a line.
        if (labOn('docMd') && para && sel?.isCollapsed && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const r = document.createRange();
          r.selectNodeContents(para);
          r.setEnd(sel.anchorNode!, sel.anchorOffset);
          const before = r.toString().replace(/\u200B/g, '');
          // (A space after «[]», which made it a checklist's item at once: nothing.)
          if (e.key === ' ' && para.dataset.l && !before) { e.preventDefault(); return; }
          const md = e.key === ' ' ? markdownStart(before) : null;
          if (md) {
            e.preventDefault();
            getSelection()?.removeAllRanges();
            getSelection()?.addRange(r);
            document.execCommand('delete');
            if (md.h) { para.dataset.h = String(md.h); para.setAttribute('style', headingStyle(md.h, fs, para === ref.current!.firstElementChild, Number(para.dataset.z) || undefined, para.dataset.a)); }
            if (md.l) para.dataset.l = md.l;
            if (md.k) para.dataset.k = md.k;
            return;
          }
          if (e.key === 'Enter' && !e.shiftKey && dashLine((para.textContent ?? '').replace(/\u200B/g, '').trim())) {
            e.preventDefault();
            divider(para, true);
            return;
          }
          // (The closing `: what's between it and the one before it, code; the two of them gone.)
          const open = before.lastIndexOf('`');
          if (e.key === '`' && open >= 0 && open < before.length - 1) {
            e.preventDefault();
            rewrite((text, rs, s) => {
              const o = s - before.length + open;
              const t = text.slice(0, o) + text.slice(o + 1);
              return { text: t, rs: setRun(remapLinks(text, t, rs), o, s - 1, 'm', true), s: s - 1, e: s - 1 };
            });
            return;
          }
        }
        if (e.key === 'Escape') { e.preventDefault(); commit(); }
        else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); commit(); editor.setSelection([]); }
        else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'KeyX') { e.preventDefault(); richStyle('x'); }
        // (Cmd+Shift+V: the paste that comes next as plain text.)
        else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'KeyV') plain.current = true;
      }}
    />
    </>
  );
}
