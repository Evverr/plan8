import type { Board } from '../model/board';
import type { Item, Link } from '../model/types';
import { center, frameMemberIds, type Point, type Rect } from '../canvas/geometry';
import { interfaceText as tr } from '../i18n/english';
import { readText, writeText } from '../storage';
import { labOn } from './labs';

/** A whole participant group, or several together. Individually edited parts,
 * a surrounding frame, the entire sheet and mixed selections move normally. */
export function sequenceColumns(items: Item[], picked: { size: number; has(id: string): boolean }): boolean {
  if (picked.size < 2 || !labOn('flowchartObjects')) return false;
  const lanes = new Set<string>();
  const headers = new Set<string>();
  for (const it of items) {
    if (!picked.has(it.id)) continue;
    const column = it.gp?.at(-1);
    if (!column || !it.sequence) return false;
    switch (it.sequence.role) {
      case 'lane': lanes.add(column); break;
      case 'header': headers.add(column); break;
      case 'activation': case 'number': break;
      default: return false;
    }
  }
  if (!lanes.size || [...lanes].some(column => !headers.has(column))) return false;
  return items.every(it => {
    const group = it.gp?.at(-1);
    return picked.has(it.id) === (!!group && lanes.has(group));
  });
}

const hintKey = 'planx-sequence-column-hint-v1';
let shown = false;
export function explainColumnMove(pointer?: Point) {
  if (shown || readText(hintKey)) return;
  shown = true;
  writeText(hintKey, '1');
  window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
    anchor: pointer && new DOMRect(pointer.x, pointer.y, 1, 1),
    messageLayout: true, only: true,
    text: tr('Чтобы стрелки оставались горизонтальными, участника можно двигать только влево и вправо.\n\nДля свободного перемещения удерживайте ⌥ Option или Alt.'),
    action: tr('Понятно'), ok: () => {},
  } }));
}

/** The special handle is available only for exactly one complete sequence.
 * The original paper id is a stable key even after the background is deleted.
 * Count all remaining parts, including the paper only if it still exists. */
export function wholeSequence(board: Board, picked: Item[]): boolean {
  if (!labOn('flowchartObjects')) return false;
  const paper = picked.find(it => it.sequence?.role === 'lane')?.sequence?.paper;
  if (!paper) return false;
  const frame = picked.find(it => it.type === 'frame' && !it.comp && !it.inst);
  const parts = frame ? picked.filter(it => it !== frame) : picked;
  if (!parts.every(it => it.sequence?.paper === paper)) return false;
  const items = board.list();
  if (items.filter(it => it.sequence?.paper === paper).length !== parts.length) return false;
  if (!frame) return true;
  // A mixed selection with an unrelated frame is still an ordinary group.
  const members = new Set(frameMemberIds(frame, items));
  return members.size === parts.length && parts.every(it => members.has(it.id));
}

/** Stretch the space between columns and events. Every patch is based on the
 * original geometry, so dragging the corner back is lossless. */
export function stretchSequence(board: Board, items: Item[], bends: Link[], box: Rect, kx: number, ky: number) {
  const x = (v: number) => v + (v - box.x) * (kx - 1);
  const y = (v: number) => v + (v - box.y) * (ky - 1);
  const lanes = new Map(items.filter(it => it.sequence?.role === 'lane' && it.gp?.length).map(it => [it.gp!.at(-1)!, it]));
  for (const it of items) {
    const role = it.type === 'frame' ? 'paper' : it.sequence!.role;
    const c = center(it);
    const at = (p: Point) => ({ x: it.x + (x(p.x) - p.x), y: it.y + (y(p.y) - p.y) });
    let patch: Partial<Item>;
    switch (role) {
      case 'paper': case 'area':
        patch = { x: x(it.x), y: y(it.y), w: it.w * kx, h: it.h * ky };
        break;
      case 'lane': case 'activation':
        patch = { ...at({ x: c.x, y: it.y }), h: it.h * ky };
        break;
      case 'header': {
        // Keep the person, name and box touching the same end of the lifeline.
        const group = it.gp?.at(-1);
        const lane = group && lanes.get(group);
        patch = at(lane ? { x: center(lane).x, y: c.y < center(lane).y ? lane.y : lane.y + lane.h } : c);
        break;
      }
      case 'tab':
        patch = at(it);
        break;
      case 'note': case 'rule':
        patch = { ...at({ x: it.x, y: role === 'rule' ? c.y : it.y }), w: it.w * kx };
        break;
      case 'label':
        if (it.joint) continue; // The link positions its own caption.
        patch = at({ x: c.x, y: it.y });
        break;
      case 'number':
        patch = at(c);
        break;
      default: continue;
    }
    board.update(it.id, patch);
  }
  for (const link of bends) board.updateLink(link.id, { via: link.via!.map(p => ({ x: x(p.x), y: y(p.y) })) });
}
