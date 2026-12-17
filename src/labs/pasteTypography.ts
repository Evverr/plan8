import { DEFAULT_FONT, FONTS } from '../canvas/text';
import { DEFAULTS, type Item } from '../model/types';
import type { TextRun } from '../model/textLinks';

type Face = Pick<TextRun, 'ff' | 'fs'>;
export type PastedText = { text: string; runs: TextRun[] };
const families = new Map(Object.entries(FONTS).map(([key, f]) => [f.label.toLowerCase(), key]));

// Only Plan's installed fonts and numeric sizes can cross the clipboard boundary.
export function readFace(family: string, size: string, parent: Face = {}): Face {
  const face = { ...parent };
  if (family) {
    face.ff = family.split(',').map(f => families.get(f.trim().replace(/^['"]|['"]$/g, '').toLowerCase())).find(Boolean);
  }
  const match = /^(\d+(?:\.\d+)?)(px|pt|em|rem|%)$/i.exec(size);
  if (match) {
    const unit = match[2].toLowerCase(), base = parent.fs ?? 16;
    const scale = unit === 'pt' ? 4 / 3 : unit === 'em' ? base : unit === 'rem' ? 16 : unit === '%' ? base / 100 : 1;
    const px = Math.round(Number(match[1]) * scale);
    if (px > 0 && px <= 512) face.fs = px;
  }
  return face;
}

function append(runs: TextRun[], s: number, e: number, { ff, fs }: Face) {
  if (s >= e || (!ff && !fs)) return;
  const prev = runs.at(-1);
  if (prev && prev.e === s && prev.ff === ff && prev.fs === fs) prev.e = e;
  else runs.push({ s, e, ...(ff && { ff }), ...(fs && { fs }) });
}

/** Copy an ordinary text selection, including textareas whose native copy is plain only. */
export function copyText(data: DataTransfer, item: Item, text: string, start: number, end: number) {
  const root = document.createElement('span');
  root.style.whiteSpace = 'pre-wrap';
  const add = (from: number, to: number, face: Face) => {
    if (to <= from) return;
    const span = document.createElement('span');
    span.style.fontFamily = FONTS[face.ff ?? item.ff ?? DEFAULT_FONT]?.css ?? FONTS[DEFAULT_FONT].css;
    span.style.fontSize = (face.fs ?? item.fs ?? DEFAULTS.text.fs) + 'px';
    span.textContent = text.slice(from, to);
    root.append(span);
  };
  let at = start;
  for (const r of item.rs ?? []) {
    if (r.e <= start || r.s >= end) continue;
    add(at, r.s, item);
    at = Math.min(r.e, end);
    add(Math.max(r.s, start), at, r);
  }
  add(at, end, item);
  data.setData('text/plain', text.slice(start, end));
  data.setData('text/html', root.outerHTML);
}

/** Use the clipboard's plain characters verbatim. The detached HTML only supplies
 * typography. Ignore a mismatching representation rather than styling unrelated words. */
export function readText(text: string, html: string): PastedText {
  const runs: TextRun[] = [];
  if (!html || !text) return { text, runs };
  const template = document.createElement('template');
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const faces = new WeakMap<Element, Face>();
  const faceOf = (el: HTMLElement | null): Face => {
    if (!el) return {};
    const cached = faces.get(el);
    if (cached) return cached;
    const face = readFace(el.style.fontFamily || el.getAttribute('face') || '', el.style.fontSize, faceOf(el.parentElement));
    faces.set(el, face);
    return face;
  };
  let at = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (el?.closest('style,script,head,title,svg,noscript,[hidden]')) continue;
    const face = faceOf(el);
    const start = at;
    for (const ch of node.nodeValue ?? '') {
      if (/\s/.test(ch)) {
        // Keep a space with its source span even if the following word has a different font.
        if (at < text.length && /\s/.test(text[at])) at++;
        continue;
      }
      while (at < text.length && /\s/.test(text[at])) at++;
      if (!text.startsWith(ch, at)) return { text, runs: [] };
      at += ch.length;
    }
    append(runs, start, at, face);
  }
  if (text.slice(at).trim()) return { text, runs: [] };
  if (runs.length && runs.at(-1)!.e === at) runs.at(-1)!.e = text.length;
  return { text, runs };
}

/** A Plan text object copied as a whole has no HTML representation. */
export function objectText(json: string, plain: boolean): PastedText | null {
  try {
    const items = JSON.parse(json)?.items, item = items?.[0];
    if (items?.length !== 1 || item?.type !== 'text' || typeof item.text !== 'string') return null;
    const text: string = item.text, runs: TextRun[] = [];
    if (!plain) {
      const add = (s: number, e: number, face: Face) => {
        const ff = face.ff ?? item.ff ?? DEFAULT_FONT, fs = face.fs ?? item.fs ?? DEFAULTS.text.fs;
        append(runs, s, e, { ff: Object.hasOwn(FONTS, ff) ? ff : undefined, fs: Number.isFinite(fs) && fs > 0 && fs <= 512 ? fs : undefined });
      };
      let at = 0;
      for (const r of item.rs ?? []) {
        if (!Number.isInteger(r.s) || !Number.isInteger(r.e) || r.s < at || r.e <= r.s || r.e > text.length) continue;
        add(at, r.s, item);
        add(r.s, r.e, r);
        at = r.e;
      }
      add(at, text.length, item);
    }
    return { text, runs };
  } catch { return null; }
}

// A uniform paste becomes the new object's own font and size, editable as usual.
export function textLook({ text, runs }: PastedText): Pick<Item, 'ff' | 'fs' | 'rs'> {
  const full = runs.length && runs[0].s === 0 && runs.at(-1)!.e === text.length && runs.every((r,i) => !i || runs[i-1].e === r.s);
  const ff = full && runs.every(r => r.ff === runs[0].ff) ? runs[0].ff : undefined;
  const fs = full && runs.every(r => r.fs === runs[0].fs) ? runs[0].fs : undefined;
  const rs: TextRun[] = [];
  for (const r of runs) append(rs, r.s, r.e, { ff: ff ? undefined : r.ff, fs: fs ? undefined : r.fs });
  return { ...(ff && { ff }), ...(fs && { fs }), ...(rs.length && { rs }) };
}

/** Keep surrounding runs, splitting the one at the insertion point when necessary. */
export function insertText(item: Item, start: number, end: number, paste: PastedText): Partial<Item> & { text: string } {
  const before = item.text ?? '';
  const text = before.slice(0, start) + paste.text + before.slice(end);
  const runs = item.rs ?? [];
  if (start === 0 && end === before.length) return { text, rs: undefined, ...textLook(paste) };
  const shift = paste.text.length - (end - start);
  const rs: TextRun[] = [];
  for (const r of runs) if (r.s < start) rs.push({ ...r, e: Math.min(r.e, start) });
  const here = runs.find(r => r.s <= start && r.e > start) ?? runs.find(r => r.e === start);
  const add = (s: number, e: number, face?: Face) => {
    if (s >= e) return;
    const run = { ...here, ...face, s: start + s, e: start + e };
    if (run.ff === (item.ff ?? DEFAULT_FONT)) delete run.ff;
    if (run.fs === (item.fs ?? DEFAULTS.text.fs)) delete run.fs;
    if (Object.keys(run).length > 2) rs.push(run);
  };
  let at = 0;
  for (const r of paste.runs) {
    add(at, r.s);
    add(r.s, r.e, r);
    at = r.e;
  }
  add(at, paste.text.length);
  for (const r of runs) if (r.e > end) rs.push({ ...r, s: Math.max(r.s, end) + shift, e: r.e + shift });
  return { text, rs: rs.length ? rs : undefined };
}
