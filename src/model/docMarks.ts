import type { Item } from './types';
import { remapLinks } from './textLinks';

export type MarkAnchor = { s: number; e: number } | { row: number; col: number } | { page: number };
export interface DocMark {
  id: string;
  anchor: MarkAnchor;
  pts: number[];
  sw: number;
  color?: string;
  fo?: number;
  hl?: boolean;
  rawInk?: boolean;
}

/** A word being corrected can gain letters at either end. Whitespace and
 * punctuation separate a neighbouring insertion from the marked word. */
export function wordRange(text: string, s: number, e: number) {
  const letter = /[\p{L}\p{M}\p{N}_]/u;
  while (s > 0 && letter.test(text[s - 1]) && letter.test(text[s])) s--;
  while (e < text.length && letter.test(text[e - 1]) && letter.test(text[e])) e++;
  return { s, e };
}

/** A single save can replace several words and add a paragraph elsewhere.
 * Narrow such a replacement to the marked words between surviving neighbours. */
function replacement(before: string, after: string, old: { s: number; e: number }, s: number, e: number) {
  const next = wordRange(after, s, e);
  const prior = wordRange(before, next.s, next.e + before.length - after.length);
  if (prior.s >= old.s && prior.e <= old.e) return next;
  const words = (text: string, r: typeof next) =>
    Array.from(text.slice(r.s, r.e).matchAll(/\S+/gu), m =>
      ({ value: m[0], s: r.s + m.index, e: r.s + m.index + m[0].length }));
  const a = words(before, prior), b = words(after, next);
  const first = a.findIndex(w => w.e > old.s), last = a.filter(w => w.s < old.e).length - 1;
  if (first < 0 || last < first || !b.length) return next;
  const len = last - first + 1;
  let start = first;
  if (first > 0) {
    const left = b.findIndex(w => w.value === a[first - 1].value);
    if (left >= 0) start = left + 1;
    else if (last + 1 < a.length) {
      const right = b.map(w => w.value).lastIndexOf(a[last + 1].value);
      if (right >= len) start = right - len;
    } else start = b.length - len;
  }
  start = Math.max(0, Math.min(b.length - 1, start));
  return { s: b[start].s, e: b[Math.min(b.length, start + len) - 1].e };
}

/** Text and its anchors are committed together, including undo and remote
 * updates. Positions use UTF-16 offsets, as do the document's rich text runs. */
export function trackDocMarks(marks: DocMark[], before: string, after: string) {
  if (before === after) return marks;
  const spans = marks.flatMap((mark, index) => 's' in mark.anchor ? [{ ...mark.anchor, index }] : []);
  if (!spans.length) return marks;
  const positions = new Map<number, MarkAnchor>();
  for (const { s, e, index } of remapLinks(before, after, spans) ?? []) {
    const old = marks[index].anchor;
    if (!('s' in old)) continue;
    // Several edits can be committed at once by the document editor. Preserve
    // an unchanged word between those edits instead of covering the whole edit.
    const original = before.slice(old.s, old.e), changed = after.slice(s, e);
    const at = changed.indexOf(original);
    if (at >= 0 && changed.lastIndexOf(original) === at)
      positions.set(index, wordRange(after, s + at, s + at + original.length));
    else if (changed.trim()) positions.set(index, replacement(before, after, old, s, e));
  }
  const next = marks.flatMap((mark, i) => {
    if (!('s' in mark.anchor)) return [mark];
    const anchor = positions.get(i);
    return anchor ? [{ ...mark, anchor }] : [];
  });
  return next.length ? next : undefined;
}

/** The same row or column permutation as the table's cell contents. */
export function moveCellMarks(it: Item, axis: 'row' | 'col', position: (old: number) => number): Partial<Item> {
  if (!it.docMarks?.length) return {};
  const docMarks = it.docMarks.flatMap(mark => {
    if (!('row' in mark.anchor)) return [mark];
    const at = position(mark.anchor[axis]);
    return at < 0 ? [] : [{ ...mark, anchor: { ...mark.anchor, [axis]: at } }];
  });
  return { docMarks: docMarks.length ? docMarks : undefined };
}
