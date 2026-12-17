import { darkArtwork } from '../model/boardColors';

type Artwork = HTMLImageElement | HTMLCanvasElement;
const cache = new WeakMap<Artwork, HTMLCanvasElement>();

// Tint only the artwork, preserving even partially transparent edges.
// Canvas compositing also works on tablets without CanvasRenderingContext2D.filter.
export function dimArtwork(source: Artwork): HTMLCanvasElement {
  const cached = cache.get(source);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  canvas.height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(0,0,0,' + (1 - darkArtwork) + ')';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  cache.set(source, canvas);
  return canvas;
}
