import type { Item } from '../model/types';

export const FORMULA_GAP = 16;
type Box = Pick<Item, 'x' | 'y' | 'w' | 'h'>;
type Room = Pick<Box, 'w' | 'h'>;

/** Nearest open place to the requested top left. Only a page edge or a
 * neighbor's edge can stop a move. Try the pointer's own height first. */
export function openFormulaPlace(wanted: Box, held: Box[], room: Room) {
  const right = Math.max(0, room.w - wanted.w), bottom = Math.max(0, room.h - wanted.h);
  const x = Math.min(right, Math.max(0, wanted.x)), y = Math.min(bottom, Math.max(0, wanted.y));
  const gap = FORMULA_GAP / 2;
  const edges = [...held].sort((a, b) => a.x - b.x);
  const heights = new Set([y, 0, bottom]);
  for (const box of held) {
    heights.add(box.y - wanted.h - gap);
    heights.add(box.y + box.h + gap);
  }
  let best: Box | undefined, distance = Infinity;
  for (const top of heights) {
    if (top < 0 || top > bottom || (top - y) ** 2 >= distance) continue;
    let left = 0;
    const consider = (end: number) => {
      if (left > end) return;
      const at = Math.max(left, Math.min(x, end)), d = (at - x) ** 2 + (top - y) ** 2;
      if (d < distance) {
        distance = d;
        best = { x: at, y: top, w: wanted.w, h: wanted.h };
      }
    };
    for (const box of edges) {
      if (box.y + box.h + gap <= top || top + wanted.h + gap <= box.y) continue;
      consider(box.x - wanted.w - FORMULA_GAP);
      left = Math.max(left, box.x + box.w + FORMULA_GAP);
    }
    consider(right);
  }
  return best;
}

type Area = { key: string; height: number; minWidth: number; placed?: Box[] };
type Slot = { x: number; y: number; first: boolean; row: Area; item: Item };

/** Automatic rows retain their original alignment. Once arranged freely,
 * consecutive anchors share a two-dimensional area that grows with them. */
export function formulaSlots(entries: { at: number; item?: Item }[], room: Room) {
  const slots = new Map<string, Slot>();
  let row: Area | undefined, last = -2;
  for (const { at, item } of entries) {
    if (item?.type !== 'formula' || slots.has(item.id)) continue;
    const manual = item.formulaY != null;
    if (last + 1 !== at || row?.key !== item.formulaRow || !!row?.placed !== manual) row = undefined;
    const target = { x: item.formulaX ?? 0, y: item.formulaY ?? 0, w: item.w, h: item.h };
    const place = row?.placed && openFormulaPlace(target, row.placed, room);
    if (row && (manual ? !place : row.minWidth + FORMULA_GAP + item.w > room.w)) row = undefined;
    const first = !row;
    row ??= { key: item.formulaRow ?? item.id, minWidth: 0, height: 0, placed: manual ? [] : undefined };
    if (row.placed) {
      const box = place ?? openFormulaPlace(target, [], room)!;
      row.placed.push(box);
      row.height = Math.max(row.height, box.y + box.h);
      slots.set(item.id, { x: box.x, y: box.y, first, row, item });
    } else {
      const x = first ? 0 : row.minWidth + FORMULA_GAP;
      row.minWidth = x + item.w;
      row.height = Math.max(row.height, item.h);
      slots.set(item.id, { x, y: 0, first, row, item });
    }
    last = at;
  }
  // Apply automatic centering and horizontal spacing after measuring the row.
  let shift = 0;
  for (const slot of slots.values()) {
    if (slot.row.placed) continue;
    const preferred = slot.item.formulaX ?? 0;
    shift = slot.first ? 0 : Math.min(room.w - slot.row.minWidth, Math.max(shift, preferred - slot.x));
    slot.x += shift;
    slot.y = (slot.row.height - slot.item.h) / 2;
  }
  return slots;
}
