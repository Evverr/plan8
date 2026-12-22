import { boundsOf, type Rect } from '../canvas/geometry';
import { fittedTo, freeArea, stopFlight } from '../editor/camera';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { labOn } from './labs';

const pending = new WeakMap<Editor, Set<string>>();

/** Fit a local placement once, after its title and other parts have been added, before paint. */
export function fitNewItem(ed: Editor, item: Item): void {
  if (!ed.canvas || ed.zoomLocked || !labOn('fitNewItem') || item.inDoc || item.type === 'ink' || item.smartShape) return;
  const batch = pending.get(ed);
  if (batch) { batch.add(item.id); return; }
  const ids = new Set([item.id]);
  pending.set(ed, ids);
  queueMicrotask(() => {
    pending.delete(ed);
    const c = ed.canvas;
    if (!c || !c.clientWidth || !c.clientHeight || ed.zoomLocked || !labOn('fitNewItem')) return;
    const items = [...ids].map(id => ed.board.get(id)).filter((it): it is Item => !!it);
    const bounds = boundsOf(items);
    if (!bounds) return;
    // The selection toolbar can still be at the previous object's position.
    const free = freeArea(c.clientWidth, c.clientHeight, c.getBoundingClientRect(), '.bar:not(.panel)');
    const oversized = (r: Rect) => r.w * ed.cam.z > free.w || r.h * ed.cam.z > free.h;
    if (!oversized(bounds)) return;
    // A batch of small pictures can span the screen without any one of them needing a zoom.
    const roots = items.filter(it => !it.tie && !it.calendarOwner);
    if (!roots.length || (roots.length > 1 && !roots.some(it => oversized(boundsOf([it])!)))) return;
    stopFlight();
    ed.cam = fittedTo(bounds, free, Math.min(ed.minZoom(), ed.cam.z), 0.05, ed.cam.z);
    ed.camChanged();
  });
}
