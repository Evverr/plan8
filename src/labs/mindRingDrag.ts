import type { Point } from '../canvas/geometry';
import type { Editor } from '../editor/editor';
import type { Way } from '../model/mind';
import { labOn } from './labs';

/** Defer folding until release. A drag carries just this branch, regardless of the previous selection. */
export function startMindRingDrag(ed: Editor, ring: { id: string; way: Way }, start: Point): boolean {
  if (!labOn('mindRingDrag')) return false;
  const { id, way } = ring;
  const orig = ed.dragSet(ed.board.list(), new Set([id]));
  if (!orig.has(id)) return false;
  ed.gesture = { type: 'drag', id, start, orig, moved: false, dbl: false, ringFold: way, fresh: !ed.selection.has(id) };
  return true;
}
