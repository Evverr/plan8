import { checkFiles } from '../labs/access';
import { paintShadow } from '../labs/shapeShadow';
import { darkPicture } from '../labs/imageTheme';
import { dimArtwork } from './dimArtwork';
import { doodlePicture } from './doodles';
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

/** Share the board's redraw notification with small SVGs used by canvas objects. */
export function boardImage(src: string) {
  if (typeof Image === 'undefined') return;
  const img = new Image();
  img.onload = () => listeners.forEach(fn => fn());
  img.src = src;
  return img;
}

// Reuse the decoded formula mask while its colour or the board theme changes.
const tinted = new WeakMap<HTMLImageElement, { color: string; canvas: HTMLCanvasElement }>();
function formulaInk(img: HTMLImageElement, color: string) {
  const old = tinted.get(img);
  if (old?.color === color) return old.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  tinted.set(img, { color, canvas });
  return canvas;
}

function picture(it: Item, formula = false) {
  const src = formula ? it.formula?.mask : (it.doodle && doodlePicture(it)) || it.src || '';
  if (!src || (formula && !src.startsWith('data:image/png;base64,'))) return;
  let c = images.get(it.id);
  if (!c || c.src !== src) {
    const img = new Image();
    img.onload = () => listeners.forEach((fn) => fn());
    img.src = src;
    c = { src, img };
    images.set(it.id, c);
  }
  return c;
}

/** Thumbnails and exported pages cannot redraw on image load. */
export async function preparePictures(items: Item[]) {
  await Promise.allSettled(items.filter(it => it.type === 'image' || it.type === 'formula')
    .map(it => picture(it, it.type === 'formula')?.img.decode()));
}

/** Resolution of the visible portion, excluding the cropped-away pixels. */
export function bitmapSize(it: Item) {
  if (it.type !== 'image' || it.doodle || !/^data:image\/(png|jpeg|webp);/i.test(it.src ?? '')) return;
  const img = picture(it)?.img;
  if (!img?.naturalWidth) return;
  return { w: img.naturalWidth * (it.imageCrop?.w ?? 1), h: img.naturalHeight * (it.imageCrop?.h ?? 1) };
}

/** The original resolution and transparent edges for a formula embedded in a PDF. */
export async function formulaPixels(it: Item, color: string): Promise<ImageData> {
  const image = picture(it, true);
  if (!image) throw new Error('Missing formula mask');
  await image.img.decode();
  const canvas = formulaInk(image.img, color);
  return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
}

/** Draws the picture stretched over the item, its corners rounded by its `rad`; a plain box until it has loaded. */
export function drawPicture(ctx: CanvasRenderingContext2D, it: Item, placeholder: string, dark = false, outline?: string, formulaColor?: string): void {
  const c = picture(it, !!formulaColor);
  if (!c) return;
  if (!c.img.complete || !c.img.naturalWidth) {
    ctx.fillStyle = placeholder;
    ctx.fillRect(it.x, it.y, it.w, it.h);
    return;
  }
  ctx.imageSmoothingQuality = 'high';
  if (formulaColor) {
    ctx.drawImage(formulaInk(c.img, formulaColor), it.x, it.y, it.w, it.h);
    return;
  }
  const crop = preview?.id === it.id ? preview.bounds(it) : null;
  const rad = crop ? 0 : it.rad ?? 0;
  const image = !dark ? c.img : it.doodle ? dimArtwork(c.img) : it.adaptToDark ? darkPicture(c.img) : c.img;
  const part = it.imageCrop;
  const draw = (target: CanvasRenderingContext2D) => {
    if (rad) {
      target.save();
      target.beginPath();
      target.roundRect(it.x, it.y, it.w, it.h, rad);
      target.clip();
    }
    if (part && !crop) {
      const { naturalWidth: w, naturalHeight: h } = c.img;
      target.drawImage(image, part.x * w, part.y * h, part.w * w, part.h * h, it.x, it.y, it.w, it.h);
    } else {
      const b = crop ? fullPictureBox(it) : it;
      target.drawImage(image, b.x, b.y, b.w, b.h);
    }
    if (rad) target.restore();
  };
  if (!it.shadow || crop || it.doodle) draw(ctx);
  else {
    const m = ctx.getTransform(), scale = Math.hypot(m.a, m.b);
    paintShadow(ctx, it, scale, () => {
      if (!rad) return draw(ctx);
      // Mask the bitmap before applying a shadow so the clip doesn't cut the shadow off.
      const tmp = document.createElement('canvas'), k = Math.min(scale, 4096 / Math.max(it.w, it.h));
      tmp.width = Math.max(1, Math.ceil(it.w * k));
      tmp.height = Math.max(1, Math.ceil(it.h * k));
      const mask = tmp.getContext('2d')!;
      mask.scale(tmp.width / it.w, tmp.height / it.h);
      mask.translate(-it.x, -it.y);
      draw(mask);
      ctx.drawImage(tmp, it.x, it.y, it.w, it.h);
    });
  }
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
  const images = [...files].filter(f => f.type.startsWith('image/'));
  if (!checkFiles(images)) return [];
  const read = await Promise.allSettled(images.map(readPicture));
  return read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}
