import { dimArtwork } from './dimArtwork';
import { doodle } from './doodles';
import type { Item } from '../model/types';

/**
 * Pictures put on the board. Each is kept in its item as a data URL (so it syncs with the board
 * like everything else) and drawn from a cache of loaded images, keyed by item.
 */
const images = new Map<string, { src: string; img: HTMLImageElement }>();
const listeners = new Set<() => void>();

/** The picture being cut ("Кроп картинки", src/labs): drawn whole, with no rounding. */
type CropPreview = { id: string; bounds: (it: Item) => Pick<Item, 'x' | 'y' | 'w' | 'h' | 'rad'> };
let preview: CropPreview | null = null;
export const setCropPreview = (next: CropPreview | null) => { preview = next; };

/** Called whenever another picture finishes loading, so the board can redraw. */
export function onPictureLoad(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Draws the picture stretched over the item, its corners rounded by its `rad`; a plain box until it has loaded. */
export function drawPicture(ctx: CanvasRenderingContext2D, it: Item, placeholder: string, dark = false, outline?: string): void {
  // A game sticker, with its white outline.
  const src = (it.doodle && doodle(it.doodle)?.outlined) || it.src || '';
  let c = images.get(it.id);
  if (!c || c.src !== src) {
    const img = new Image();
    img.onload = () => listeners.forEach((fn) => fn());
    img.src = src;
    c = { src, img };
    images.set(it.id, c);
  }
  if (!c.img.complete || !c.img.naturalWidth) {
    ctx.fillStyle = placeholder;
    ctx.fillRect(it.x, it.y, it.w, it.h);
    return;
  }
  ctx.imageSmoothingQuality = 'high';
  const crop = preview?.id === it.id ? preview.bounds(it) : null;
  const rad = crop ? 0 : it.rad ?? 0;
  if (rad) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(it.x, it.y, it.w, it.h, rad);
    ctx.clip();
  }
  const image = dark && it.doodle ? dimArtwork(c.img) : c.img;
  const part = it.imageCrop;
  if (part && !crop) {
    const { naturalWidth: w, naturalHeight: h } = c.img;
    ctx.drawImage(image, part.x * w, part.y * h, part.w * w, part.h * h, it.x, it.y, it.w, it.h);
  } else {
    const b = crop ? fullPictureBox(it) : it;
    ctx.drawImage(image, b.x, b.y, b.w, b.h);
  }
  if (rad) ctx.restore();
  if (outline) {
    // Clip the outer half so even a thick outline stays inside the visible crop.
    const b = crop ?? it;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(b.rad ?? 0, b.w / 2, b.h / 2));
    ctx.clip();
    ctx.globalAlpha = it.so ?? 1;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2 * (it.sw ?? 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Original bounds in the visible item's unrotated coordinates, including any later resize. */
export function fullPictureBox(it: Item) {
  const part = it.imageCrop;
  if (!part) return it;
  const w = it.w / part.w, h = it.h / part.h;
  return { x: it.x - part.x * w, y: it.y - part.y * h, w, h };
}

/** Longest side a picture is stored at; bigger ones are scaled down so the board stays light. */
const MAX_SIDE = 1600;

/** `doc` and `dn`: a Word document it's the first page of ("Документы Word", src/labs/docx.ts). */
export interface Picture { src: string; w: number; h: number; doc?: string; dn?: string }

/** Reads an image file into a picture: scaled down to MAX_SIDE and re-encoded as WebP. */
export async function readPicture(file: File): Promise<Picture> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return { src: canvas.toDataURL('image/webp', 0.85), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Image files among a drop or a file picker's choice, read as pictures; files that fail to load are skipped. */
export async function readPictures(files: Iterable<File>): Promise<Picture[]> {
  const read = await Promise.allSettled([...files].filter((f) => f.type.startsWith('image/')).map(readPicture));
  return read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}
