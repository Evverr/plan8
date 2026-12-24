import { drawSlide, type Scene } from '../canvas/renderer';
import type { Item } from '../model/types';
import { slideDuration, slideLayers } from './slideAnimation';
import { slideBackground } from './slideScene';

/** The same cubic-bezier(.2,.7,.24,1) as the HTML player. */
function ease(t: number) {
  const curve = (u: number, a: number, b: number) =>
    3 * u * (1 - u) * ((1 - u) * a + u * b) + u ** 3;
  let low = 0, high = 1;
  for (let i = 0; i < 12; i++) {
    const u = (low + high) / 2;
    if (curve(u, .2, .24) < t) low = u;
    else high = u;
  }
  return curve((low + high) / 2, .7, 1);
}

export function paintSlidePaper(ctx: CanvasRenderingContext2D, deck: Item, scene: Scene) {
  ctx.resetTransform();
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = slideBackground(deck, scene.theme);
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/** Paint into the actual display canvas. A fade needs one transient transparency group:
 * the drawing routines set their own alpha for strokes, fills and text. Never scale this
 * buffer or reuse its contents between frames. */
export function slidePlayback(ctx: CanvasRenderingContext2D, deck: Item, first: Scene, ready: (steps: number) => void) {
  const canvas = ctx.canvas, duration = slideDuration(deck), interval = duration * .8;
  const manual = deck.slidePlayback === 'click';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let count = 0;
  const layers = slideLayers(first, deck).map(({ layer, z }) => ({
    layer, z, step: layer && !layer.id ? Math.max(0, count - 1) : count++,
  })).sort((a, b) => a.z - b.z);
  const last = Math.max(0, count - 1);
  let scene = first, step = 0, start = performance.now(), raf = 0;
  let buffer: CanvasRenderingContext2D | undefined;

  function paint() {
    cancelAnimationFrame(raf);
    const elapsed = performance.now() - start;
    const finish = duration + (manual ? 0 : interval * last);
    const settled = reduced.matches || elapsed >= finish;
    paintSlidePaper(ctx, deck, scene);
    if (settled && (!manual || step === last)) {
      // Identical to an ordinary presentation, including text, links and adaptive colours.
      drawSlide(ctx, scene);
    } else {
      for (const part of layers) {
        if (manual && part.step > step) continue;
        const t = settled || (manual && part.step < step) ? 1 :
          (elapsed - (manual ? 0 : part.step * interval)) / duration;
        if (t <= 0) continue;
        const current = { ...scene, slideLayer: part.layer };
        ctx.save();
        if (t >= 1) drawSlide(ctx, current);
        else {
          const opacity = ease(t);
          const { cam, dpr } = scene;
          const offset = Math.round(scene.height * dpr * .028 * (1 - opacity)) / dpr;
          current.cam = { ...cam,
            x: cam.x - (deck.slideEffect === 'right' ? offset : 0),
            y: cam.y + (!deck.slideEffect || deck.slideEffect === 'rise' ? offset : 0) };
          buffer ??= document.createElement('canvas').getContext('2d')!;
          if (buffer.canvas.width !== canvas.width) buffer.canvas.width = canvas.width;
          if (buffer.canvas.height !== canvas.height) buffer.canvas.height = canvas.height;
          buffer.resetTransform();
          buffer.clearRect(0, 0, canvas.width, canvas.height);
          drawSlide(buffer, current);
          ctx.globalAlpha = opacity;
          ctx.drawImage(buffer.canvas, 0, 0);
        }
        ctx.restore();
      }
    }
    if (!settled) raf = requestAnimationFrame(paint);
    else if (buffer) { buffer.canvas.width = buffer.canvas.height = 0; buffer = undefined; }
  }

  ready(last + 1);
  reduced.addEventListener('change', paint);
  return {
    redraw(next: Scene) { scene = next; paint(); },
    seek(next: number) {
      if (!manual || next === step) return;
      start = next < step ? -Infinity : performance.now();
      step = next;
      paint();
    },
    stop() {
      cancelAnimationFrame(raf);
      reduced.removeEventListener('change', paint);
      if (buffer) buffer.canvas.width = buffer.canvas.height = 0;
    },
  };
}
