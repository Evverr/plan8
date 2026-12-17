import { linkFrozen } from './freezeTextLink';
import type { Item } from '../model/types';
import { hitItem, type Point } from '../canvas/geometry';
import { linkRectAt } from '../canvas/renderer';
import { remapLinks, setLink, type TextLink } from '../model/textLinks';
import { isLocked, labOn } from './labs';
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
  // Keep the portable links in starter boards intact when the address is edited.
  if (/^\?(?:board=[\w-]+|wishlist)?$/.test(t)) return t;
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
}

/** Target the linked copy, including when an overlapping part of its instance took the hit. */
export function instanceLinkAt(editor: Editor, hit: Item | null, w: Point): Item | null {
  return hit && labOn('linkAddress') ? linkedCopyAt(editor, hit, w) : null;
}

function linkedCopyAt(editor: Editor, hit: Item, w: Point): Item | null {
  if (isLocked(hit)) return null;
  const owner = hit.host ? editor.board.get(hit.host) : hit;
  if (!owner?.inst || owner.inst.startsWith('@') || isLocked(owner)) return null;
  if (hit.host && (hit.url || (hit.links?.length && linkRectAt(w, hit.id)))) return hit;
  const candidates = editor.shown().filter(it => it.host === owner.id && !isLocked(it)
    && (it.url || (it.links?.length && linkRectAt(w, it.id))));
  return hitItem(candidates, w, editor.cam.z);
}

/** A first click can follow a child link even when selection would target the whole instance. */
export function componentLinkAt(ed: Editor, hit: Item | null, w: Point) {
  if (!hit || isLocked(hit) || !labOn('textLink')) return null;
  let source: Item | null = null;
  if (hit.host || hit.inst) {
    source = linkedCopyAt(ed, hit, w);
  } else if (hit.comp && hit.members?.length) {
    const members = new Set(hit.members);
    source = hitItem(ed.shown().filter(it => members.has(it.id) && !isLocked(it)), w, ed.cam.z);
  } else if ((hit.url || hit.links?.length) && ed.shown().some(it => it.comp && !isLocked(it) && it.members?.includes(hit.id))) {
    source = hit;
  }
  if (!source || ed.editingId === source.id) return null;
  const url = activeLinkAt(source, w, true);
  return url ? { source, url } : null;
}

/** Preserve formatting, the frozen state and any other occurrences of the same address. */
export function changeLinkAddress(it: Item, part: TextLink | undefined, old: string, url: string): Partial<Item> {
  if (!url || url === old) return {};
  if (!part) return it.url === old ? { url } : {};
  const links = it.links;
  if (!links) return {};
  const i = links.findIndex(l => l.s === part.s && l.e === part.e && l.url === old);
  if (i < 0) return {};
  return { links: links.map((l, index) => index === i ? { ...l, url } : l) };
}

/** What setting the link (or taking it off, for '') does to the item: blue text with it, the usual
 *  without (unless another colour was given). */
export function linkPatch(it: Item, typed: string): Partial<Item> {
  const url = normalUrl(typed, it.type === 'page');
  const reset = it.urlFrozen && url !== it.url ? { urlFrozen: undefined } : {};
  if (url) return { url, ...reset, tc: it.tc ?? 'blue' };
  return { url: undefined, ...reset, ...(it.tc === 'blue' && { tc: undefined }) };
}

/** Opens the link in text at the board point, or else the item's address, when the feature is on;
 *  whether it did. */
export function openLink(ed: Editor, it: Item | null | undefined, w: Point): boolean {
  const url = activeLinkAt(it, w, true);
  if (!url) return false;
  // (To something on the board, «Ссылка на объект»: there.)
  openUrl(ed, url, it);
  return true;
}

/** The address of a link on a part of the item's text, at the board point, when the feature is on. */
export const linkPartAt = (it: Item | null | undefined, w: Point): string | null =>
  activeLinkAt(it, w, false);

function activeLinkAt(it: Item | null | undefined, w: Point, includeWhole: boolean): string | null {
  if (!it || !labOn('textLink')) return null;
  const rect = it.links?.length ? linkRectAt(w, it.id) : null;
  if (rect) {
    const link = it.links?.[rect.index];
    return link && !linkFrozen(link.frozen) ? visibleLink(it, link.url) : null;
  }
  return includeWhole && !linkFrozen(it.urlFrozen) ? it.url ?? null : null;
}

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
