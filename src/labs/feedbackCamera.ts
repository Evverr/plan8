import { clamp, stopFlight } from '../editor/camera';
import type { Editor } from '../editor/editor';
import { crowds, EDGE, shownRects, type Box } from '../layout';
import type { Item } from '../model/types';
import { labOn } from './labs';

// A rail only blocks its own footprint. The nearest clear position on either
// axis is the current one, a window edge or one of the panel edges.
function nearest(card: Box, view: Box, panels: Box[], gap: number) {
  const { width, height } = card;
  const left = view.left + gap, right = view.left + view.width - gap - width;
  const top = view.top + gap, bottom = view.top + view.height - gap - height;
  if (right < left || bottom < top) return;
  const xs = [clamp(card.left, left, right)], ys = [clamp(card.top, top, bottom)];
  for (const p of panels) {
    xs.push(p.left - gap - width, p.left + p.width + gap);
    ys.push(p.top - gap - height, p.top + p.height + gap);
  }
  let best: Box | undefined, distance = Infinity;
  for (const x of xs) for (const y of ys) {
    if (x < left || x > right || y < top || y > bottom) continue;
    const d = (x - card.left) ** 2 + (y - card.top) ** 2;
    if (d >= distance) continue;
    const box = { left: x, top: y, width, height };
    if (panels.some(p => crowds(box, p, gap))) continue;
    best = box;
    distance = d;
  }
  return best;
}

// The 1 px outline must be visible. Leave the standard panel gap when moving
// the camera, but don't move a card just to increase an existing gap.
export function calloutPlacement(card: Box, view: Box, panels: Box[], minScale: () => number) {
  const tight = nearest(card, view, panels, 1);
  if (tight) {
    if (tight.left === card.left && tight.top === card.top) return;
    return { ...(nearest(card, view, panels, EDGE) ?? tight), scale: 1 };
  }

  const at = (scale: number) => nearest({
    left: card.left + card.width * (1 - scale) / 2, top: card.top + card.height * (1 - scale) / 2,
    width: card.width * scale, height: card.height * scale,
  }, view, panels, EDGE);

  // Only shrink a scalable card that cannot fit anywhere at the current zoom.
  let low = minScale(), high = 1;
  let best = at(low);
  if (best) {
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2, fit = at(mid);
      if (fit) { low = mid; best = fit; }
      else high = mid;
    }
    return { ...best, scale: low };
  }
  // A fixed-size card can be wider than a phone. Keep its text origin visible.
  const width = card.width * low, height = card.height * low;
  return {
    left: Math.max(view.left, Math.min(card.left, view.left + view.width - width)),
    top: Math.max(view.top, Math.min(card.top, view.top + view.height - height)),
    width, height, scale: low,
  };
}

export function revealFeedbackCard(ed: Editor, face: Item) {
  const canvas = ed.canvas;
  if (!canvas?.clientWidth || !canvas.clientHeight) return;
  const bounds = canvas.getBoundingClientRect();
  const left = Math.max(0, bounds.left), top = Math.max(0, bounds.top);
  const view = { left, top, width: Math.min(innerWidth, bounds.right) - left, height: Math.min(innerHeight, bounds.bottom) - top };
  if (view.width <= 0 || view.height <= 0) return;
  const p = ed.toScreen(face), z = ed.cam.z;
  const card = { left: bounds.left + p.x, top: bounds.top + p.y, width: face.w * z, height: face.h * z };
  // The selection toolbar belongs to the previous item and is leaving.
  const panels = shownRects('.tools, .bar:not(.panel), .peers, .labs-pill, .draw-panel, .tools-more, .discussion, .labs-pop', null, true);
  const target = calloutPlacement(card, view, panels, () =>
    ed.zoomLocked || labOn('fixedFeedback') || !labOn('fitNewItem') ? 1 : Math.min(1, ed.minZoom() / z));
  if (!target) return;
  const next = z * target.scale;
  stopFlight();
  ed.cam = { z: next, x: target.left - bounds.left - face.x * next, y: target.top - bounds.top - face.y * next };
  ed.camChanged();
}
