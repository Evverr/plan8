import { labOn } from './labs';

const brightness = 0.89;

/** Lift dark neutral pixels to their light equivalents. A soft tolerance handles
 * slightly tinted WebP edges without a hard boundary against coloured areas. */
export function adaptImagePixels(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const gray = (max + min) / 2;
    const neutral = Math.max(0, Math.min(1, (18 - (max - min)) / 12));
    const lift = neutral * Math.max(0, 255 - gray - gray * brightness);
    data[i] = r * brightness + lift;
    data[i + 1] = g * brightness + lift;
    data[i + 2] = b * brightness + lift;
  }
}

// Cache the full image, so zoom, cropping and shadows reuse the same pixels.
const adapted = new WeakMap<HTMLImageElement, HTMLCanvasElement | HTMLImageElement>();
export function darkPicture(source: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
  if (!labOn('imageTheme')) return source;
  const cached = adapted.get(source);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = source.naturalWidth;
  canvas.height = source.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return source;
  try {
    ctx.drawImage(source, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    adaptImagePixels(pixels.data);
    ctx.putImageData(pixels, 0, 0);
    adapted.set(source, canvas);
    return canvas;
  } catch {
    // An external image can be drawable but unavailable for pixel reads.
    adapted.set(source, source);
    return source;
  }
}
