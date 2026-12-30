import type { Editor } from '../editor/editor';
import type { Point } from '../canvas/geometry';
import { offlineApp } from '../offline';
import { labOn } from './labs';

interface PenBridge {
  begin(x: number, y: number, viewport: number, width: number, color: number): number;
  points(id: number): string;
  release(id: number, committed: boolean): void;
}

export interface NativePen {
  id: number;
  bridge: PenBridge;
  x: number; y: number; z: number;
  left: number; top: number;
}

/** Confirm only a real board stroke. Taps on controls and document spacing gestures
 * also reach the WebView, but must never put ink on the overlay. */
export function beginNativePen(ed: Editor, e: PointerEvent): NativePen | undefined {
  if (!offlineApp || e.pointerType !== 'pen' || e.shiftKey || ed.tool !== 'pen' || !labOn('nativePen')) return;
  const bridge = (window as Window & { PlanPen?: PenBridge }).PlanPen;
  if (!bridge || !ed.canvas) return;
  const style = ed.drawStyle('pen');
  if (!style.rawInk || (style.op ?? 1) !== 1 || !style.width) return;
  const color = ed.previewInkColor(style.color);
  if (!/^#[0-9a-f]{6}$/i.test(color)) return;
  const { x, y, z } = ed.cam, { left, top } = ed.canvas.getBoundingClientRect();
  try {
    const id = bridge.begin(e.clientX, e.clientY, window.innerWidth, style.width * z, parseInt(color.slice(1), 16));
    if (id > 0) return { id, bridge, x, y, z, left, top };
  } catch { /* Older shells can always use the regular preview. */ }
}

export function samePenView(p: NativePen, ed: Editor) {
  return p.x === ed.cam.x && p.y === ed.cam.y && p.z === ed.cam.z;
}

export function releaseNativePen(p: NativePen, committed = false) {
  const release = () => {
    try { p.bridge.release(p.id, committed); } catch { /* Native cleanup also runs on timeout. */ }
  };
  // The board paints in the first rAF. Calling the Android bridge in that same
  // frame can fence the *previous* canvas before WebView submits the new one.
  if (committed) requestAnimationFrame(() => requestAnimationFrame(release));
  else release();
}

/** One transfer on lift. Use the same polyline as the overlay, in board units.
 * Keep WebView samples as a fallback on cancellation, resize or a missing trace. */
export function nativePenPoints(p: NativePen, ed: Editor): Point[] | undefined {
  if (!samePenView(p, ed)) return;
  try {
    const data = p.bridge.points(p.id);
    if (!data) return;
    const coords: unknown = JSON.parse(data);
    if (!Array.isArray(coords) || !coords.length || coords.length % 2 || !coords.every(Number.isFinite)) return;
    const pts: Point[] = [];
    for (let i = 0; i < coords.length; i += 2)
      pts.push(ed.toWorld(coords[i] - p.left, coords[i+1] - p.top));
    return pts;
  } catch { return; }
}
