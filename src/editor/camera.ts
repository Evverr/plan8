import type { Rect } from '../canvas/geometry';
import type { Editor } from './editor';
import type { Camera } from '../canvas/renderer';
import { shownRects } from '../layout';

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const MIN_Z = 0.08, MAX_Z = 4;
/** Furthest out a board too big to be seen whole at MIN_Z may be zoomed: as far as it all shows, not past this. */
export const FLOOR_Z = 0.04;

/** How far out the board may be zoomed: MIN_Z, or (when all of `b` doesn't fit in a W × H view at
 *  that) as far as it does, down to FLOOR_Z. */
export const minZoomFor = (b: Rect | null, W: number, H: number): number =>
  !b ? MIN_Z : clamp(Math.min((W * 0.9) / Math.max(1, b.w), (H * 0.9) / Math.max(1, b.h)), FLOOR_Z, MIN_Z);
/** Five percentage points up to 100%, then 5% of the current zoom. */
const WHEEL_STEP = 0.05;

/** Both touch modes keep panning around the pinch midpoint when zoom is locked. */
export function pinchZoom(ed: Editor, requested: number): number {
  return ed.zoomLocked ? ed.cam.z : clamp(requested, ed.minZoom(), MAX_Z);
}

/** The camera zoomed by `factor` about a screen point, which stays where it is. */
export function zoomedAt(cam: Camera, sx: number, sy: number, factor: number, min = MIN_Z): Camera {
  const z = clamp(cam.z * factor, min, MAX_Z);
  const wx = (sx - cam.x) / cam.z, wy = (sy - cam.y) / cam.z;
  return { z, x: sx - wx * z, y: sy - wy * z };
}

/** Safari reports a trackpad pinch as a cumulative scale, independently of the wheel. */
export function bindTrackpadPinch(ed: Editor, canvas: HTMLCanvasElement, trackpad: SafariTrackpad, touching: () => boolean) {
  let pinch: { x: number; y: number; scale: number } | undefined;
  const end = (event?: Event) => {
    if (pinch && event?.type === 'gestureend') trackpad.lastSwipe = event.timeStamp;
    else trackpad.lastSwipe = -Infinity;
    pinch = undefined;
    trackpad.pinching = false;
  };
  const start = (event: Event) => {
    event.preventDefault();
    end();
    if (touching()) return;
    const target = event.target;
    if (target instanceof Element && target !== canvas && target !== document.body &&
        target !== document.documentElement && !target.closest('.form-field, .text-edit, .rich-edit')) return;
    const { clientX, clientY } = event as MouseEvent;
    const rect = canvas.getBoundingClientRect();
    const point = Number.isFinite(clientX) && Number.isFinite(clientY) && (clientX || clientY)
      ? { x: clientX - rect.left, y: clientY - rect.top }
      : ed.pointerAt ?? { x: rect.width / 2, y: rect.height / 2 };
    pinch = { ...point, scale: 1 };
    trackpad.pinching = true;
    stopFlight();
  };
  const change = (event: Event) => {
    event.preventDefault();
    // The tablet's two touch pointers already control both panning and zoom.
    if (touching()) return end();
    const { scale } = event as Event & { scale: number };
    if (!pinch || !Number.isFinite(scale) || scale <= 0 || scale === pinch.scale) return;
    ed.zoomAt(pinch.x, pinch.y, scale / pinch.scale);
    pinch.scale = scale;
  };
  window.addEventListener('gesturestart', start, { passive: false });
  window.addEventListener('gesturechange', change, { passive: false });
  window.addEventListener('gestureend', end);
  window.addEventListener('blur', end);
  return () => {
    end();
    window.removeEventListener('gesturestart', start);
    window.removeEventListener('gesturechange', change);
    window.removeEventListener('gestureend', end);
    window.removeEventListener('blur', end);
  };
}

/** The camera showing all of `b` (board units) in the `free` part of the screen, with 5% of it left
 *  empty at each side, at most at 140%. */
export function fittedTo(b: Rect, free: Rect, min = MIN_Z, pad = 0.05, max = 1.4): Camera {
  const padX = free.w * pad, padY = free.h * pad;
  const z = clamp(Math.min((free.w - padX * 2) / Math.max(1, b.w), (free.h - padY * 2) / Math.max(1, b.h)), min, max);
  return { z, x: free.x + free.w / 2 - (b.x + b.w / 2) * z, y: free.y + free.h / 2 - (b.y + b.h / 2) * z };
}

/** The part of a W × H canvas (at `at` on the page) clear of the panels: beside the tool rail, under
 *  the bars at the top and over those at the bottom (the whole canvas where that leaves too little). */
export function freeArea(W: number, H: number, at: { left: number; top: number }, bars = '.bar'): Rect {
  let left = 0, right = W, top = 0, bottom = H;
  // Board data may arrive while the rails are still travelling in from outside the viewport.
  for (const r of shownRects('.tools', null, true)) {
    if (r.left - at.left < W / 2) left = Math.max(left, r.right - at.left);
    else right = Math.min(right, r.left - at.left);
  }
  for (const r of shownRects(bars, null, true)) {
    if (r.top - at.top < H / 2) top = Math.max(top, r.bottom - at.top);
    else bottom = Math.min(bottom, r.top - at.top);
  }
  const free = { x: left, y: top, w: right - left, h: bottom - top };
  return free.w < W * 0.5 || free.h < H * 0.5 ? { x: 0, y: 0, w: W, h: H } : free;
}

/** WebKit uses wheel events for both devices. Only carry a trackpad gesture
 *  through its continuous vertical samples, never into the next wheel burst. */
export class SafariTrackpad {
  lastSwipe = -Infinity;
  pinching = false;

  zoomByKey(e: WheelEvent, setting: boolean): boolean {
    if (!('webkitDirectionInvertedFromDevice' in e)) return setting;
    const elapsed = e.timeStamp - this.lastSwipe;
    const swipe = e.deltaMode === 0 && !e.shiftKey && (e.deltaX !== 0 || (elapsed >= 0 && elapsed <= 140));
    this.lastSwipe = swipe ? e.timeStamp : -Infinity;
    return setting || swipe;
  }
}

/** What a wheel or trackpad turn does: scroll the board by (dx, dy), or zoom by a factor. With
 *  `zoomByKey` (see labs/wheelZoom.ts) the wheel zooms with Cmd or Ctrl and scrolls without. */
export function wheelMove(e: WheelEvent, cam: Camera, zoomByKey = false): { pan: [number, number] } | { zoom: number } {
  // Browsers expose both devices as wheel events. Chromium reports precise
  // trackpad deltas at 3 legacy units per pixel, including fast vertical swipes.
  const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
  const precise = legacy !== undefined && Math.abs(legacy + 3 * e.deltaY) < 1;
  // WebKit uses that ratio for all vertical scrolling, even accelerated mouse wheels.
  // Only full 40px ticks get the fixed notch step. Other deltas can be fractional.
  const webkitVertical = 'webkitDirectionInvertedFromDevice' in e && e.deltaX === 0 && e.deltaY !== 0;
  const wheelTick = e.deltaX === 0 && e.deltaY !== 0 && e.deltaY % 40 === 0 && legacy === -3 * e.deltaY;
  const trackpad = e.deltaMode === 0 && (precise || e.deltaX !== 0);
  if (trackpad) {
    if (e.ctrlKey) return { zoom: Math.exp(-e.deltaY * 0.004) };
    const cmdZoom = zoomByKey && e.metaKey && !e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX);
    if (!webkitVertical && !wheelTick && !cmdZoom) return { pan: [e.deltaX, e.deltaY] };
  }
  // Mouse wheels can send small or accelerated deltas that aren't multiples of 120.
  // Count a full notch once, keeping smaller smooth movements fractional.
  const notch = e.deltaMode !== 0 || wheelTick
    || (Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50);
  if (e.shiftKey) return { pan: [e.deltaX || e.deltaY, 0] };
  if (e.ctrlKey && (!zoomByKey || !notch)) return { zoom: Math.exp(-e.deltaY * 0.004) };
  if (zoomByKey ? !e.metaKey && !e.ctrlKey : e.metaKey) return { pan: [e.deltaX, e.deltaY] };
  const step = (notch ? 1 : Math.abs(e.deltaY) / 100) * WHEEL_STEP;
  if (e.deltaY < 0) return { zoom: (cam.z + step * Math.max(1, cam.z)) / cam.z };
  // Undo the same step even when it crossed 100% (e.g. 98% → 103% → 98%).
  return { zoom: cam.z > 1 + step ? 1 / (1 + step) : (cam.z - step) / cam.z };
}

/** The camera that shows `r` in the middle of the screen, at most `fill` of it across, zoomed in no
 *  further than `maxZ`. */
export function cameraFor(ed: Editor, r: Rect, fill = 0.6, maxZ = Infinity): Camera {
  const W = ed.canvas?.clientWidth ?? innerWidth, H = ed.canvas?.clientHeight ?? innerHeight;
  const z = ed.zoomLocked ? ed.cam.z : Math.min(maxZ, (W * fill) / Math.max(1, r.w), (H * fill) / Math.max(1, r.h));
  return { z, x: W / 2 - (r.x + r.w / 2) * z, y: H / 2 - (r.y + r.h / 2) * z };
}

let flight = 0;

/** Moves the camera there smoothly over `ms` (zooming evenly, not in jumps). */
export function flyTo(ed: Editor, to: Camera, ms = 380): void {
  if (ed.zoomLocked && to.z !== ed.cam.z) return;
  cancelAnimationFrame(flight);
  const from = { ...ed.cam }, t0 = performance.now();
  // With the zoom changing, the one screen point showing the same board point before and after stays
  // put, and the zoom grows about it: everything runs straight towards or away from it, nothing swerves.
  // With the zoom as it was, the board just slides.
  const dz = to.z - from.z, still = Math.abs(dz) > 1e-6 * from.z;
  const w = still ? { x: (from.x - to.x) / dz, y: (from.y - to.y) / dz } : null;
  const p = w && { x: from.x + w.x * from.z, y: from.y + w.y * from.z };
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - (1 - k) ** 3;
    if (w && p) {
      const z = k < 1 ? from.z * (to.z / from.z) ** e : to.z;
      ed.cam = k < 1 ? { z, x: p.x - w.x * z, y: p.y - w.y * z } : { ...to };
    } else ed.cam = { z: to.z, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
    ed.camChanged();
    if (k < 1) flight = requestAnimationFrame(step);
  };
  step();
}

/** Stops a flight midway (when the person takes the board themselves). */
export const stopFlight = () => cancelAnimationFrame(flight);
