import { useSyncExternalStore } from 'react';
import type { Board } from '../model/board';
import type { Editor } from '../editor/editor';
import { uid, type Item } from '../model/types';
import { boardIdFromUrl } from '../collab/connection';
import { readJSON, writeJSON } from '../storage';
import { labOn } from './labs';

/**
 * Layers (src/labs): the board's items in named sets, shared with everyone; each shown or hidden for
 * oneself alone (kept per board in this browser), the hidden ones neither seen nor picked. New items
 * go in the layer picked (shown again if it was hidden); "Сюда" puts the picked items in a layer.
 * Every item is in a layer: the first one ("Слой 1", 'base') holds everything from before there were
 * layers (items without `ly`); an item whose layer isn't on this board (pasted from another) is in the
 * top one. Any layer can be deleted with all it holds; the last one gone, a new empty "Слой 1" is there.
 */
export interface Layer { id: string; name: string; n: number }
export const BASE = 'base';
const DEFAULT_LAYERS: Layer[] = [
  { id: BASE, name: 'Слой 1', n: 1 },
  { id: 'default-2', name: 'Слой 2', n: 2 },
  { id: 'default-3', name: 'Слой 3', n: 3 },
];
const DEFAULT_HIDDEN = DEFAULT_LAYERS.slice(1).map((l) => l.id);

// (The first layer is there until it's written down as gone.)
const map = (b: Board) => b.doc.getMap<{ name: string; n: number; gone?: boolean }>('layers');

/** The layers in their shared stack order, topmost first. */
export function layersOf(b: Board): Layer[] {
  if (!map(b).size) return DEFAULT_LAYERS;
  const out: Layer[] = [];
  map(b).forEach((l, id) => { if (!l.gone) out.push({ id, name: l.name, n: l.n }); });
  if (!map(b).has(BASE)) out.push({ id: BASE, name: 'Слой 1', n: 1 });
  return out.sort((a, c) => a.n - c.n);
}

/** A board which has never used layers starts with three, deterministically for collaborators. */
export function ensureDefaultLayers(b: Board): void {
  const m = map(b);
  if (!m.size) {
    b.transact(() => DEFAULT_LAYERS.forEach((l) => m.set(l.id, { name: l.name, n: l.n })));
    return;
  }
  // The short-lived four-layer default is removed only while its fourth layer is still untouched and empty.
  const fourth = m.get('default-4');
  if (fourth?.name === 'Слой 4' && fourth.n === 4 && !b.list().some((it) => it.ly === 'default-4')) {
    b.transact(() => m.delete('default-4'));
  }
}

/** A new layer, "Слой" with the next number; gives back its id. */
export function addLayer(b: Board): string {
  if (!map(b).size) ensureDefaultLayers(b);
  const n = Math.max(0, ...layersOf(b).map((l) => l.n)) + 1, id = uid();
  map(b).set(id, { name: `Слой ${n}`, n });
  return id;
}

export function renameLayer(b: Board, id: string, name: string): void {
  const l = layersOf(b).find((l) => l.id === id);
  if (l && name.trim()) map(b).set(id, { name: name.trim(), n: l.n });
}

/** A layer and everything in it gone, at once (one undo step brings both back); the last one, a new
 *  empty "Слой 1" in its place. */
export function deleteLayer(ed: Editor, id: string): void {
  const m = map(ed.board), at = placing(ed.board);
  ed.board.undoManager.addToScope(m);
  const gone = ed.board.list().filter((it) => at(it) === id).map((it) => it.id);
  ed.board.transact(() => {
    ed.board.remove(gone);
    if (id === BASE) m.set(BASE, { name: '', n: 1, gone: true }); else m.delete(id);
    if (!layersOf(ed.board).length) m.set(uid(), { name: 'Слой 1', n: 1 });
  });
  ed.setSelection([...ed.selection].filter((s) => !gone.includes(s)));
  if (mine.active === id || mine.hidden.includes(id)) setMine({ ...mine, hidden: mine.hidden.filter((h) => h !== id), active: mine.active === id ? '' : mine.active });
}

/** Which layer each item is in, by this board's layers now. */
function placing(b: Board): (it: Item) => string {
  const layers = layersOf(b), ids = new Set(layers.map((l) => l.id)), first = layers[0]?.id ?? BASE;
  return (it) => (it.ly && ids.has(it.ly) ? it.ly : !it.ly && ids.has(BASE) ? BASE : first);
}

/** All board items assigned to one layer, including items in a layer hidden on this client. */
export function itemsInLayer(b: Board, id: string): Item[] {
  const at = placing(b);
  return b.list().filter((it) => at(it) === id);
}

/* What's hidden and which layer is picked, here alone. */
const KEY = `planx-layers-${boardIdFromUrl() ?? ''}`;
interface LayerMine { hidden: string[]; active: string; fourDefaults?: boolean; threeDefaults?: boolean }
const storedMine = readJSON<LayerMine>(KEY);
let mine: LayerMine = storedMine ?? { hidden: DEFAULT_HIDDEN, active: BASE, threeDefaults: true };
// One-time migration: the first of the three default layers is on, the other two are off.
if (storedMine && !storedMine.threeDefaults) {
  mine = { ...storedMine, hidden: [...new Set([...storedMine.hidden.filter((id) => id !== BASE), ...DEFAULT_HIDDEN])], active: BASE, threeDefaults: true };
  writeJSON(KEY, mine);
}
let version = 0;
const listeners = new Set<() => void>();
function setMine(next: typeof mine) {
  mine = next;
  writeJSON(KEY, mine);
  version++;
  listeners.forEach((fn) => fn());
}
export const subscribeLayers = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useLayersMine = () => useSyncExternalStore(subscribeLayers, () => mine);
/** Changes whenever what's hidden does (the feature switched off or on too). */
export const layersVersion = () => (labOn('layers') ? version : -1);

export function setLayerShown(ed: Editor, id: string, shown: boolean): void {
  const hidden = mine.hidden.filter((h) => h !== id);
  setMine({ ...mine, hidden: shown ? hidden : [...hidden, id] });
  // Hidden: not picked any more.
  if (!shown) { const gone = hiddenByLayers(ed.board, ed.board.list()); ed.setSelection([...ed.selection].filter((s) => !gone.has(s))); }
  ed.requestRender();
}

export function pickLayer(id: string): void { setMine({ ...mine, active: id }); }

/** The items in hidden layers. */
export function hiddenByLayers(b: Board, items: Item[]): Set<string> {
  if (!labOn('layers') || !mine.hidden.length) return new Set();
  const at = placing(b), hidden = new Set(mine.hidden);
  return new Set(items.filter((it) => hidden.has(at(it))).map((it) => it.id));
}

/** The layer a new item goes in (none for the first), shown if it was hidden. */
export function newItemLayer(b: Board, reveal = true): string | undefined {
  if (!labOn('layers')) return undefined;
  const layers = layersOf(b), id = layers.some((l) => l.id === mine.active) ? mine.active : layers[0].id;
  if (reveal && mine.hidden.includes(id)) setMine({ ...mine, hidden: mine.hidden.filter((h) => h !== id) });
  return id === BASE ? undefined : id;
}

/** The picked items, with what they carry, put in a layer. */
export function moveToLayer(ed: Editor, id: string): void {
  const ids = [...ed.carried(ed.selectedItems()).keys()];
  ed.board.transact(() => { for (const i of ids) ed.board.update(i, { ly: id === BASE ? undefined : id }); });
}

/** Moves a layer to an insertion boundary in the visible list. The first row is the top layer on
 *  the canvas; items keep their order inside their own layer. Open tasks stay raised, but the place
 *  they return to when closed follows their layer. */
export function reorderLayer(ed: Editor, id: string, boundary: number): void {
  const b = ed.board, layers = layersOf(b), from = layers.findIndex((l) => l.id === id);
  if (from < 0 || layers.length < 2) return;
  const edge = Math.max(0, Math.min(layers.length, boundary));
  const to = Math.max(0, Math.min(layers.length - 1, from < edge ? edge - 1 : edge));
  if (to === from) return;

  const next = [...layers], [moving] = next.splice(from, 1);
  next.splice(to, 0, moving);

  // Component copies follow their instance's z themselves; only real board objects form the bands.
  const at = placing(b), items = b.list().filter((it) => !it.host);
  const baseZ = (it: Item) => it.type === 'task' && it.tv ? it.oz ?? it.z : it.z;
  const slots = items.map(baseZ).sort((a, c) => a - c);
  for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
  const byLayer = new Map<string, Item[]>();
  for (const it of items) byLayer.set(at(it), [...(byLayer.get(at(it)) ?? []), it]);
  for (const group of byLayer.values()) group.sort((a, c) => baseZ(a) - baseZ(c) || (a.id < c.id ? -1 : 1));
  const ordered = [...next].reverse().flatMap((l) => byLayer.get(l.id) ?? []);

  const m = map(b);
  b.undoManager.addToScope(m);
  b.transact(() => {
    next.forEach((l, i) => {
      const was = m.get(l.id);
      m.set(l.id, { ...(was ?? { name: l.name }), n: i + 1 });
    });
    ordered.forEach((it, i) => {
      const z = slots[i];
      if (it.type === 'task' && it.tv) {
        if (it.oz !== z) b.update(it.id, { oz: z });
      } else if (it.z !== z) b.update(it.id, { z });
    });
  });
  ed.requestRender();
}

/** Use the same layer fallback for counts and selected items, including older boards. */
export function layerSummary(b: Board, selection?: ReadonlySet<string>) {
  const at = placing(b), counts = new Map<string, number>(), selected = new Set<string>();
  for (const it of b.list()) {
    const id = at(it);
    counts.set(id, (counts.get(id) ?? 0) + 1);
    if (selection?.has(it.id)) selected.add(id);
  }
  return { counts, selected };
}

export const layerCounts = (b: Board) => layerSummary(b).counts;
