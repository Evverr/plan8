import type { Item } from '../model/types';
import { docLines, pageCount } from './docPage';

// Older links entered by hand could be saved with an extra https:// before the fragment.
export function docFragment(url: string): string | null {
  const match = /^(?:https:\/\/)?#(.*)$/i.exec(url.trim());
  if (!match) return null;
  // A browser's "Copy link to highlight" can include a prefix, an end and a suffix.
  const quote = /:~:text=(?:[^,&]*-,)?([^,&]+)/.exec(match[1]);
  const value = quote ? 'text=0:' + quote[1] : match[1];
  try { return decodeURIComponent(value); } catch { return value; }
}

/** A pasted anchor or a full link copied from this document, including a browser text fragment. */
export function localDocFragment(doc: Item, url: string): string | null {
  if (doc.type !== 'page' || !url.includes('#')) return null;
  const fragment = docFragment(url);
  if (fragment !== null) return fragment;
  try {
    const link = new URL(url, location.href);
    if (link.origin !== location.origin || link.pathname !== location.pathname ||
        link.searchParams.get('board') !== new URLSearchParams(location.search).get('board')) return null;
    const item = link.searchParams.get('item');
    return item && item !== doc.id ? null : docFragment(link.hash);
  } catch { return null; }
}

/** Remember which occurrence was selected, even when the same words appear in the contents. */
export function selectedTextAnchor(part: { text: string; s: number; e: number }): string {
  const selected = part.text.slice(part.s, part.e).trim();
  if (!selected) return '';
  const start = part.text.indexOf(selected, part.s);
  const quote = Array.from(selected).slice(0, 64).join('');
  // Parentheses would close a Markdown link early on export.
  return '#text=' + start + ':' + encodeURIComponent(quote).replace(/\(/g, '%28').replace(/\)/g, '%29');
}

function textPage(it: Item, quote: string, near: number): number | null {
  const text = it.text ?? '';
  if (!quote) return null;
  let match = -1;
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) {
    if (i !== near && it.links?.some(l => i >= l.s && i < l.e)) continue;
    if (match < 0 || Math.abs(i - near) < Math.abs(match - near)) match = i;
    if (i >= near) break;
  }
  if (match < 0) return null;
  return docLines(it).find(line => match >= line.s && match < line.e)?.page ?? null;
}

const slug = (title: string) => title.normalize('NFC').trim().toLowerCase()
  .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-');

/** Use the same Markdown anchors for HTML headings and the live document. */
export function headingAnchor(title: string, used: Set<string>): string {
  const base = slug(title);
  if (!base) return '';
  let id = base;
  for (let i = 1; used.has(id); i++) id = base + '-' + i;
  used.add(id);
  return id;
}

/** Resolve against the current layout so edits, page margins and embedded tables can move a heading. */
export function docLinkPage(it: Item, fragment: string): number | null {
  if (!fragment) return 0;
  const position = /^text=(\d+):([\s\S]+)$/.exec(fragment);
  if (position) return textPage(it, position[2], Number(position[1]));
  const page = /^page=(\d+)$/i.exec(fragment);
  if (page) {
    const n = Number(page[1]);
    return n > 0 && n <= pageCount(it) ? n - 1 : null;
  }
  const target = slug(fragment);
  if (!target) return null;
  const text = it.text ?? '', used = new Set<string>();
  let fallback: number | null = null;
  for (const line of docLines(it)) {
    // A heading can wrap over several lines or even pages. Only its first line is the target.
    if (!line.h || (line.s > 0 && text[line.s - 1] !== '\n')) continue;
    const end = text.indexOf('\n', line.s);
    const id = headingAnchor(text.slice(line.s, end < 0 ? undefined : end), used);
    if (id === target) return line.page;
    // Some Markdown editors collapse consecutive spaces and hyphens in a fragment.
    if (fallback === null && id.replace(/-+/g, '-') === target.replace(/-+/g, '-')) fallback = line.page;
  }
  return fallback;
}
