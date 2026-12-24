import type { Board } from '../model/board';
import { type Item, type Link, uid } from '../model/types';
import { SLIDE_WHITE } from '../model/frame';
import { mindJoints } from '../model/mindLinks';
import type { Editor } from '../editor/editor';
import { copiesOf } from '../editor/copies';
import { interfaceText as tr } from '../i18n/english';
import { heldInPlace, labOn } from './labs';

export const chartsAsImages = (deck: Item) => deck.pptxChartsAsImages !== false;

export function presentationFrame(key: string) {
  return { w: 800, h: 450, text: tr('Презентация'), slides: [key], members: [],
    color: SLIDE_WHITE, frameExactFill: true, sc: 'gray', so: .22, rad: 0 };
}

// Slide order and each item's slide key travel with the board. Navigation never writes to Yjs.
const views = new WeakMap<Board, { keys: Map<string, string>; version: number }>();
export const presentationVersion = (board: Board) => views.get(board)?.version ?? 0;
export function activeSlide(board: Board, deck: Item): string {
  const key = views.get(board)?.keys.get(deck.id);
  return key && deck.slides?.includes(key) ? key : deck.slides?.[0] ?? '';
}

export function showSlide(ed: Editor, id: string, key: string) {
  const deck = ed.board.get(id);
  if (!deck?.slides?.includes(key)) return;
  ed.stopEditing();
  const view = views.get(ed.board) ?? { keys: new Map<string, string>(), version: 0 };
  view.keys.set(id, key);
  view.version++;
  views.set(ed.board, view);
  ed.setSelection([id]);
}

// Visibility, links and thumbnails all need the same membership during one board revision.
const membership = new WeakMap<Item, { version: number; groups: Map<string, Set<string>> }>();
export function slideGroups(board: Board, deck: Item) {
  const version = board.getVersion(), cached = membership.get(deck);
  if (cached?.version === version) return cached.groups;
  const groups = collectGroups(board, deck);
  membership.set(deck, { version, groups });
  return groups;
}

/** A slide owns the frame members on that slide, including the children of compound objects. */
function collectGroups(board: Board, deck: Item) {
  const groups = new Map<string, Set<string>>();
  for (const key of deck.slides ?? []) groups.set(key, new Set());
  if (!deck.slides?.length || !deck.members?.length) return groups;
  const children = new Map<string, string[]>();
  for (const it of board.list()) {
    const parent = it.host || it.parent || it.tie || it.inDoc || it.calendarOwner;
    if (!parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(it.id);
  }
  for (const id of deck.members) {
    const it = board.get(id);
    if (!it || id === deck.id) continue;
    const key = it.slideId && groups.has(it.slideId) ? it.slideId : deck.slides[0];
    groups.get(key)!.add(id);
  }
  for (const group of groups.values()) {
    // Set iteration includes newly discovered descendants and tolerates cyclic legacy data.
    for (const id of group) {
      for (const child of board.get(id)?.members ?? []) if (child !== deck.id) group.add(child);
      for (const child of children.get(id) ?? []) if (child !== deck.id) group.add(child);
    }
    for (const joint of mindJoints(board.linkList(), group)) group.add(joint);
  }
  return groups;
}

export function hideOtherSlides(board: Board, deck: Item, hidden: Set<string>) {
  if (!deck.slides || deck.slides.length < 2 || deck.fold) return;
  const current = activeSlide(board, deck);
  for (const [key, ids] of slideGroups(board, deck)) {
    if (key !== current) for (const id of ids) hidden.add(id);
  }
}

function internalLink(members: Set<string>, link?: Link) {
  return !!link && members.has(link.from) && members.has(link.to);
}

/** Keep the slide in focus without including its frame in move, edit or delete commands. */
export function activePresentation(ed: Editor, items: readonly Item[] = ed.shown(), selection = ed.selection) {
  if (!selection.size || ed.looking || !labOn('presentation')) return;
  return items.find(deck => {
    if (deck.type !== 'frame' || !deck.slides?.length || deck.host || deck.fold) return false;
    if (selection.size === 1 && selection.has(deck.id)) return true;
    const members = slideGroups(ed.board, deck).get(activeSlide(ed.board, deck));
    if (!members?.size) return false;
    for (const id of selection) {
      if (!members.has(id) && !internalLink(members, ed.board.getLink(id))) return false;
    }
    return true;
  });
}

/** A slide opens for picking while its deck or any of its contents is selected.
 * Use membership, not the frame's bounds: unrelated items can overlap a slide. */
export function presentationToPick(ed: Editor, hit?: Item | null, link?: Link | null) {
  if ((!hit && !link) || !labOn('presentation')) return;
  for (const deck of ed.shown()) {
    if (!deck.slides?.length || deck.host || deck.fold || (!link && deck.id === hit?.id)) continue;
    const members = slideGroups(ed.board, deck).get(activeSlide(ed.board, deck));
    if (!members) continue;
    if (link ? !internalLink(members, link) : !hit || !members.has(hit.id)) continue;
    if (ed.selection.has(deck.id)) return;
    for (const id of ed.selection) {
      if (members.has(id) || internalLink(members, ed.board.getLink(id))) return;
    }
    return deck;
  }
}

export function canEditSlides(ed: Editor, deck: Item) {
  return !!deck.slides?.length && !deck.fold && !deck.host && !ed.looking && labOn('presentation')
    && !heldInPlace(deck, ed.board.list());
}

type SlideSelection = string | readonly string[];

// A backwards Shift selection still travels in presentation order.
function orderedSlides(slides: string[], selection: SlideSelection) {
  const wanted = new Set(typeof selection === 'string' ? [selection] : selection);
  const keys = slides.filter(k => wanted.has(k));
  return keys.length === wanted.size ? keys : [];
}

// Legacy members with no slide key implicitly belong to the original first slide.
function keepFirstSlide(board: Board, deck: Item, slides: string[]) {
  if (slides[0] === deck.slides![0]) return;
  const known = new Set(deck.slides!);
  for (const id of deck.members ?? []) {
    const it = board.get(id);
    if (it && (!it.slideId || !known.has(it.slideId))) board.update(id, { slideId: deck.slides![0] });
  }
}

export function addSlide(ed: Editor, id: string, duplicate: boolean | { source: SlideSelection; at: number } = false) {
  ed.stopEditing();
  const board = ed.board, deck = board.get(id);
  if (!deck?.slides || !canEditSlides(ed, deck)) return;
  const slides = [...deck.slides], active = activeSlide(board, deck);
  const sources = typeof duplicate === 'object' ? orderedSlides(slides, duplicate.source) : [active];
  const at = typeof duplicate === 'object' ? duplicate.at : slides.indexOf(active) + 1;
  if (!sources.length || at < 0 || at > slides.length) return;
  const inserted = sources.map(() => uid());
  slides.splice(at, 0, ...inserted);
  board.transact(() => {
    keepFirstSlide(board, deck, slides);
    if (!duplicate) { board.update(id, { slides }); return; }
    // One ID map for the entire range keeps links, nested objects and chart
    // references attached to their copies, including across slides.
    const groups = slideGroups(board, deck);
    const ids = new Set<string>(), members = [...(deck.members ?? [])];
    const slideMap = new Map(sources.map((source, i) => [source, inserted[i]]));
    for (const source of sources) for (const member of groups.get(source)!) ids.add(member);
    const copies = copiesOf(board.list().filter(it => ids.has(it.id)),
      board.linkList().filter(l => ids.has(l.from) && ids.has(l.to)), 0, board.maxZ());
    const roots = new Set(members.map(old => copies.map.get(old)));
    for (const it of copies.items) {
      if (roots.has(it.id)) {
        it.slideId = slideMap.get(it.slideId ?? '') ?? slideMap.get(deck.slides![0]);
        members.push(it.id);
      }
      board.add(it);
    }
    for (const link of copies.links) board.addLink(link);
    board.update(id, { slides, members });
  });
  showSlide(ed, id, inserted[Math.max(0, sources.indexOf(active))]);
  return inserted;
}

// "to" is the insertion index after lifting the selected thumbnails out.
export function moveSlide(ed: Editor, id: string, selection: SlideSelection, to: number) {
  const deck = ed.board.get(id);
  if (!deck?.slides || !canEditSlides(ed, deck)) return;
  const keys = orderedSlides(deck.slides, selection), picked = new Set(keys);
  const slides = deck.slides.filter(key => !picked.has(key));
  if (!keys.length || to < 0 || to > slides.length) return;
  slides.splice(to, 0, ...keys);
  if (slides.every((key, i) => deck.slides![i] === key)) return;
  const active = activeSlide(ed.board, deck);
  ed.board.transact(() => {
    keepFirstSlide(ed.board, deck, slides);
    ed.board.update(id, { slides });
  });
  showSlide(ed, id, picked.has(active) ? active : keys[0]);
}

export function removeSlide(ed: Editor, id: string, selection: SlideSelection) {
  ed.stopEditing();
  const board = ed.board, deck = board.get(id);
  if (!deck?.slides?.length || !canEditSlides(ed, deck)) return;
  const keys = new Set(typeof selection === 'string' ? [selection] : selection);
  const slides = deck.slides.filter(k => !keys.has(k));
  if (!slides.length || slides.length === deck.slides.length) return;
  const ids = new Set<string>();
  for (const [key, group] of slideGroups(board, deck))
    if (keys.has(key)) for (const member of group) ids.add(member);
  const members = deck.members?.filter(k => !ids.has(k));
  const current = activeSlide(board, deck);
  const next = deck.slides.slice(deck.slides.indexOf(current) + 1).find(k => !keys.has(k)) ?? slides[slides.length - 1];
  board.transact(() => {
    board.remove(ids);
    board.update(id, { slides, members });
  });
  showSlide(ed, id, keys.has(current) ? next : current);
}
