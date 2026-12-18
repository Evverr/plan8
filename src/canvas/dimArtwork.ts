import { darkCanvas } from '../model/boardColors';

type Artwork = HTMLImageElement | HTMLCanvasElement;
const cache = new WeakMap<Artwork, { brightness: number; canvas: HTMLCanvasElement }>();

// Tint only the artwork, preserving even partially transparent edges.
// Canvas compositing also works on tablets without CanvasRenderingContext2D.filter.
export function dimArtwork(source: Artwork): HTMLCanvasElement {
  const cached = cache.get(source);
  if (cached?.brightness === darkCanvas.artwork) return cached.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  canvas.height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(0,0,0,' + (1 - darkCanvas.artwork) + ')';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  cache.set(source, { brightness: darkCanvas.artwork, canvas });
  return canvas;
}
