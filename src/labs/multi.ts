import type { Editor } from '../editor/editor';
import { alignOf, DEFAULTS, HAS_FONT, itemWeight, type Item } from '../model/types';
import { boxOf, instanceBounds, type Point, type Rect } from '../canvas/geometry';
import { cellStyle, colsOf, rowsOf, withScale } from '../model/table';
import { DEFAULT_FONT } from '../canvas/text';
import { descLook } from '../canvas/task';
import { autoInk } from '../model/color';
import { darkThemeOn } from './theme';
import { isLocked, labOn } from './labs';

/**
 * "Несколько сразу": two or more picked share the text panel (with what they have alike), and get one
 * handle that scales them from the top left. Shift lets the axes move independently.
 */

/** Only the toolbar carries mixed values. They never go into board data. */
const FORMAT = ['fs', 'fw', 'ff', 'fi', 'fu', 'fx', 'tc', 'to', 'mk', 'mo', 'ta', 'va', 'ls'] as const;
type Field = typeof FORMAT[number];
export type TextPanelItem = Item & { mixedText?: ReadonlySet<Field> };
type Lookup = (id: string) => Item | undefined;

function effective(it: Item, get?: Lookup) {
  const desc = it.type === 'task' ? descLook(it) : undefined;
  return {
    fs: desc?.fs ?? it.fs ?? DEFAULTS[it.type].fs ?? 16, ff: it.ff ?? DEFAULT_FONT, fw: itemWeight(it),
    fi: !!it.fi, fu: !!it.fu, fx: !!it.fx, ta: desc?.align ?? alignOf(it), va: it.va, ls: it.ls,
    tc: it.tc ?? autoInk(it, get, undefined, darkThemeOn()) ?? 'ink', to: it.to ?? 1, mk: it.mk, mo: it.mo ?? 0.45,
  };
}

// Compare only populated overrides and a single representative of the unformatted cells.
function tableStyles(table: Item, cells?: number[]): Item[] {
  if (cells?.length) return cells.map(i => cellStyle(table, i));
  const styles: Item[] = [];
  table.cellFmt?.forEach((f, i) => { if (f) styles.push(cellStyle(table, i)); });
  if (styles.length < colsOf(table).length * rowsOf(table).length) styles.push(table);
  return styles;
}

function sharedStyle(base: Item, items: Item[], get?: Lookup): TextPanelItem {
  const first = effective(items[0], get);
  const mixedText = new Set<Field>();
  for (let i = 1; i < items.length; i++) {
    const next = effective(items[i], get);
    for (const key of FORMAT) if (first[key] !== next[key]) mixedText.add(key);
  }
  const result: TextPanelItem = { ...base, ...first, mixedText };
  for (const key of mixedText) delete result[key];
  if (mixedText.has('fs')) result.fs = 0;
  return result;
}

export function tableTextStyle(table: Item, cells: number[]): TextPanelItem {
  return sharedStyle(table, tableStyles(table, cells));
}

export const canAlignVertically = (it: Item) =>
  ['sticky', 'rect', 'ellipse', 'polygon', 'table'].includes(it.type) && !it.code;

/** The toolbar and its commands must agree on exactly which text is being edited.
 * Read instance members locally, never follow a copy back to its source. */
export function multiTextItems(items: Item[], get?: Lookup): Item[] {
  const targets = new Map<string, Item>();
  const add = (it: Item) => {
    if (it.hid || isLocked(it) || it.code || it.hd || it.nt || it.form || it.poll || it.webObject || it.opinion || it.pad) return;
    if (it.type === 'task' ? it.desc?.trim() : it.type === 'table'
      ? it.cells?.some(c => c?.trim()) : HAS_FONT.includes(it.type) && it.text?.trim()) targets.set(it.id, it);
  };
  for (const it of items) {
    if (it.hid || isLocked(it) || (it.host && isLocked(get?.(it.host)))) continue;
    if (it.inst && get) {
      for (const id of it.members ?? []) {
        const child = get(id);
        if (child?.host === it.id) add(child);
      }
    } else add(it);
  }
  return [...targets.values()];
}

/** Keep the panel anchored to the entire selection even when only one item has text. */
export function asOne(items: Item[], get?: Lookup): TextPanelItem | null {
  if (items.length < 2) return null;
  const targets = multiTextItems(items, get);
  if (!targets.length) return null;
  const styles = targets.flatMap(i => i.type === 'table' ? tableStyles(i) : [i]);
  // Vertical alignment only belongs to boxes. Ignore free text when reporting that setting.
  const box = styles.find(canAlignVertically);
  const base = { ...(box ?? styles[0]), id: items.map(i => i.id).join(','), ...around(items.map(boxOf)), rot: undefined };
  return sharedStyle(base, box ? styles.map(i => canAlignVertically(i) ? i : { ...i, va: box.va }) : styles, get);
}

const shownBox = (ed: Editor, it: Item): Rect => (it.inst ? instanceBounds(it, ed.board.list()) : boxOf(it));
const around = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

/** What the group handle scales: the picked (but what's in instances, which goes with them), unless
 *  fewer than two, something's locked or a mind map node, or one is being typed in. */
function group(ed: Editor): Item[] | null {
  if (!labOn('multi') || ed.selection.size < 2 || ed.editingId) return null;
  const items = ed.selectedItems().filter((i) => !i.host);
  // Not for mind map nodes: they size themselves by their text and lay out by their map.
  return items.length >= 2 && !items.some(isLocked) && !items.some((i) => i.type === 'mind') ? items : null;
}

/** The box round the picked, as they're seen. */
export function groupBox(ed: Editor): Rect | null {
  const items = group(ed);
  return items ? around(items.map((i) => shownBox(ed, i))) : null;
}

/** The handle at its lower right corner, on the screen. */
export function groupHandle(ed: Editor): Rect | null {
  const b = groupBox(ed);
  if (!b) return null;
  const p = ed.toScreen({ x: b.x + b.w, y: b.y + b.h }), s = 12;
  return { x: p.x + 3 - s / 2, y: p.y + 3 - s / 2, w: s, h: s };
}

/** Whether a screen point is on the handle (a little round it). */
export function onGroupHandle(ed: Editor, sp: Point): boolean {
  const h = groupHandle(ed);
  return !!h && sp.x >= h.x - 4 && sp.x <= h.x + h.w + 4 && sp.y >= h.y - 4 && sp.y <= h.y + h.h + 4;
}

/** A scaling under way: the box and everything it moves as it was at the start. */
let scaling: { box: Rect; start: Point; last?: Point; orig: Item[] } | null = null;
export const groupScaling = () => !!scaling;

export function startGroupScale(ed: Editor, w: Point): void {
  const items = group(ed), box = groupBox(ed);
  if (!items || !box) return;
  // What goes with them: what frames hold, mind map branches.
  const ids = [...ed.carried(items).keys()];
  scaling = { box, start: w, orig: ids.map((id) => ed.board.get(id)).filter((i): i is Item => !!i && !i.host) };
  ed.board.beginGesture();
  ed.setMoving(true);
}

/** Without Shift the larger ratio drives both axes. Never flip the selection. */
export function scaleFor(box: Rect, start: Point, w: Point, free = false): [number, number] {
  const kx = Math.max(0.1, 1 + (w.x - start.x) / box.w);
  const ky = Math.max(0.1, 1 + (w.y - start.y) / box.h);
  const k = Math.max(kx, ky);
  return free ? [kx, ky] : [k, k];
}

/** Instances only move. Text follows the smaller scale to keep its proportions. */
export function scaled(it: Item, o: Point, kx: number, ky = kx): Partial<Item> {
  const r = (v: number) => Math.round(v * 10) / 10;
  const p: Partial<Item> = { x: r(o.x + (it.x - o.x) * kx), y: r(o.y + (it.y - o.y) * ky) };
  if (it.inst) return p;
  const w = Math.max(4, r(it.w * kx)), h = Math.max(4, r(it.h * ky));
  Object.assign(p, it.type === 'table' ? withScale(it, w, h) : { w, h });
  if (HAS_FONT.includes(it.type)) {
    const fs = it.fs ?? DEFAULTS[it.type].fs;
    if (fs) p.fs = r(fs * Math.min(kx, ky));
  }
  return p;
}

export function moveGroupScale(ed: Editor, free: boolean, w = scaling?.last): void {
  if (!scaling || !w) return;
  scaling.last = w;
  const { box, start, orig } = scaling;
  const [kx, ky] = scaleFor(box, start, w, free);
  ed.board.transact(() => orig.forEach((it) => ed.board.update(it.id, scaled(it, box, kx, ky))));
}

export function endGroupScale(ed: Editor): void {
  if (!scaling) return;
  scaling = null;
  ed.board.endGesture();
  ed.setMoving(false);
}

/** The box round the picked and its handle, over the board. */
export function drawGroup(ctx: CanvasRenderingContext2D, ed: Editor): void {
  const b = groupBox(ed), h = groupHandle(ed);
  if (!b || !h) return;
  const a = ed.toScreen({ x: b.x, y: b.y }), c = ed.toScreen({ x: b.x + b.w, y: b.y + b.h });
  ctx.save();
  ctx.strokeStyle = '#4DA3FF';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(Math.round(a.x - 3) + 0.5, Math.round(a.y - 3) + 0.5, Math.round(c.x - a.x + 6), Math.round(c.y - a.y + 6));
  ctx.setLineDash([]);
  ctx.fillStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(h.x, h.y, h.w, h.h, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
