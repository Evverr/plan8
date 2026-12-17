import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { boundsOf, boxOf } from '../canvas/geometry';
import { pathOf } from './groups';
import { isLocked, labOn } from './labs';
import { noteAlign } from './tidy';

/** How the selected line up: by their left sides, middles or right sides, or their tops, middles or bottoms. */
export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Use the outermost fully selected group. Inside a group, only the selected level participates. */
function alignmentUnits(ed: Editor, items: Item[]): Item[][] {
  if (!items.some(it => it.gp?.length)) return items.map(it => [it]);
  const incomplete = new Set(ed.board.list().filter(it => !ed.selection.has(it.id)).flatMap(pathOf));
  const units = new Map<string, Item[]>();
  for (const it of items) {
    const group = pathOf(it).find(id => !incomplete.has(id));
    const key = group ? 'group:' + group : 'item:' + it.id;
    const unit = units.get(key);
    if (unit) unit.push(it);
    else units.set(key, [it]);
  }
  const result = [...units.values()];
  // A marquee can select a grouped frame and all its contents. Move those contents only with the frame.
  const containers = result.filter(unit => unit.length > 1).flat().filter(it => it.type === 'frame' || it.type === 'mind');
  if (!containers.length || !labOn('piles')) return result;
  const contents = ed.carried(containers);
  for (const it of containers) contents.delete(it.id);
  return result.filter(unit => !unit.every(it => contents.has(it.id)));
}

/** Each group moves by one offset, with its contents, in the same undo step as individual items. */
export function alignItems(ed: Editor, to: AlignTo): void {
  const units = alignmentUnits(ed, ed.selectedItems());
  if (units.length < 2) return;
  const grouped = units.some(unit => unit.length > 1);
  const boxes = units.map(unit => unit.length === 1 ? boxOf(unit[0]) : boundsOf(unit)!);
  const x1 = Math.min(...boxes.map((b) => b.x)), x2 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.min(...boxes.map((b) => b.y)), y2 = Math.max(...boxes.map((b) => b.y + b.h));
  ed.board.transact(() => units.forEach((unit, i) => {
    if (unit.some(isLocked)) return;
    const b = boxes[i];
    const dx = to === 'left' ? x1 - b.x : to === 'right' ? x2 - b.x - b.w : to === 'center' ? (x1 + x2) / 2 - b.x - b.w / 2 : 0;
    const dy = to === 'top' ? y1 - b.y : to === 'bottom' ? y2 - b.y - b.h : to === 'middle' ? (y1 + y2) / 2 - b.y - b.h / 2 : 0;
    if (!dx && !dy) return;
    // (With all it holds, «Кучки», src/labs: a frame, kanban or timeline with what's on it.)
    const moved = labOn('piles') ? ed.carried(unit) : new Map(unit.map(it => [it.id, it]));
    for (const [id, o] of moved) {
      if (isLocked(ed.board.get(id))) continue;
      const x = o.x + dx, y = o.y + dy;
      ed.board.update(id, grouped ? { x, y } : { x: Math.round(x), y: Math.round(y) });
    }
  }));
  // Laid out by «Авторасположение»: kept lined up so as its gaps change.
  noteAlign(ed, to);
}
