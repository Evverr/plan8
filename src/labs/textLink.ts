import type { Item } from '../model/types';
import type { Point } from '../canvas/geometry';
import { linkInTextAt } from '../canvas/renderer';
import { remapLinks, setLink } from '../model/textLinks';
import { labOn } from './labs';
import { openUrl } from './itemLink';
import { localDocFragment } from './docLinks';
import type { Editor } from '../editor/editor';

/**
 * "Ссылка в тексте": text, a sticker, a shape or a task can lead to an address. Its text turns blue;
 * Cmd+click (Ctrl+click) on it opens the address in a new tab. Or a part of its text, picked while
 * typing, can: just that part blue (see model/textLinks.ts), opened by a plain click on it (pressed and
 * let go without dragging: dragged, the item moves).
 */

/** An address as typed, made one a browser opens: "example.com" -> "https://example.com". */
export function normalUrl(typed: string, inDocument = false): string {
  const t = typed.trim();
  if (!t) return '';
  if (inDocument && t.startsWith('#')) return t;
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
}

/** What setting the link (or taking it off, for '') does to the item: blue text with it, the usual
 *  without (unless another colour was given). */
export function linkPatch(it: Item, typed: string): Partial<Item> {
  const url = normalUrl(typed, it.type === 'page');
  if (url) return { url, tc: it.tc ?? 'blue' };
  return { url: undefined, ...(it.tc === 'blue' && { tc: undefined }) };
}

/** Opens the link in text at the board point, or else the item's address, when the feature is on;
 *  whether it did. */
export function openLink(ed: Editor, it: Item | null | undefined, w: Point): boolean {
  if (!labOn('textLink')) return false;
  const url = linkInTextAt(w) ?? it?.url;
  if (!url) return false;
  // (To something on the board, «Ссылка на объект»: there.)
  openUrl(ed, url, it);
  return true;
}

/** The address of a link on a part of the item's text, at the board point, when the feature is on. */
export const linkPartAt = (it: Item | null | undefined, w: Point): string | null =>
  labOn('textLink') && it?.links?.length ? visibleLink(it, linkInTextAt(w)) : null;

function visibleLink(it: Item, url: string | null): string | null {
  return url && it.type === 'page' && !labOn('docLinks') && localDocFragment(it, url) !== null ? null : url;
}

/** What linking the typed text's s…e to an address (or unlinking it, for '') does: the text as typed
 *  so far goes in with it, the links there before moved along with it. */
export function linkPartPatch(it: Item, typedText: string, s: number, e: number, typed: string): Partial<Item> {
  if (it.type === 'page') {
    // The address field has committed the document. Apply only the link, keeping newer edits and other links.
    const [range] = remapLinks(typedText, it.text ?? '', [{ s, e }]) ?? [];
    if (!range || range.e <= range.s) return {};
    const url = normalUrl(typed, true);
    return { ...(url && it.url === url ? linkPatch(it, '') : {}), links: setLink(it.links, range.s, range.e, url) };
  }
  // (A task's links are on its description.)
  const task = it.type === 'task', links = remapLinks((task ? it.desc : it.text) ?? '', typedText, it.links);
  return { [task ? 'desc' : 'text']: typedText, links: setLink(links, s, e, normalUrl(typed)) };
}
