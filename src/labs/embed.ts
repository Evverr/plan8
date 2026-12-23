import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import type { Point } from '../canvas/geometry';
import type { Scene } from '../canvas/renderer';
import { boardImage } from '../canvas/pictures';
import { FONT_FAMILY } from '../canvas/text';
import { interfaceText as tr } from '../i18n/english';
import embedSvg from '../ui/panel-icons/developer-resources.svg?raw';
import { paintShadow } from './shapeShadow';
import { labOn } from './labs';

export type WebObject = NonNullable<Item['webObject']>;
export type WebRequest = { kind: WebObject['kind'] } & ({ at: Point } | { id: string; interact?: boolean });

export function requestWebObject(editor: Editor, request: WebRequest) {
  if (!labOn(request.kind)) return;
  editor.setTool('select');
  window.dispatchEvent(new CustomEvent('planx:web-object', { detail: { editor, request } }));
}

export function webDraft(kind: WebObject['kind']) {
  const webObject: WebObject = kind === 'embed' ? { kind, url: '' } : { kind, code: '', preview: '' };
  return { w: 720, h: 480, rad: 14, webObject, text: '', nt: true };
}

// Keep the same inner bounds in the preview and after conversion. Enlarge small
// examples as before, but leave a large diagram at its original text size.
export const DIAGRAM_CONTENT = 0.94;
export function diagramSize(w: number, h: number) {
  const k = Math.max(1 / DIAGRAM_CONTENT, Math.min(720 / w, 480 / h));
  return { w: Math.max(100, Math.ceil(w * k)), h: Math.max(80, Math.ceil(h * k)) };
}

// Do not attach pasted markup to the document or copy attributes into a live iframe.
export function embedUrl(input: string): string | null {
  if (typeof input !== 'string' || input.length > 16384) return null;
  let value = input.trim();
  if (/^<iframe\b/i.test(value)) {
    if (typeof document === 'undefined') return null;
    const template = document.createElement('template');
    template.innerHTML = value;
    const frame = template.content.firstElementChild;
    if (frame?.localName !== 'iframe' || template.content.childElementCount !== 1 || frame.hasAttribute('srcdoc')) return null;
    value = frame.getAttribute('src')?.trim() ?? '';
  }
  if (!/^https:\/\//i.test(value) || /[\s<>]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.origin === globalThis.location?.origin) return null;
    if (['youtu.be', 'youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) :
        url.pathname === '/watch' ? url.searchParams.get('v') : null;
      if (id && /^[\w-]{11}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/' + id;
    }
    return url.href;
  } catch { return null; }
}

const diagrams = new WeakMap<WebObject, HTMLImageElement>();
let embedIcon: Path2D | undefined;

// Only cut through the visitor's own board canvas. Exports, thumbnails and
// other visitors still get the ordinary address card, without loading a URL.
const siteWindows = new WeakMap<HTMLCanvasElement, Map<string, string>>();
export function registerSiteWindow(canvas: HTMLCanvasElement, id: string, url: string) {
  const sites = siteWindows.get(canvas) ?? new Map<string, string>();
  siteWindows.set(canvas, sites);
  sites.set(id, url);
  return () => { sites.delete(id); };
}

function previewImage(obj: Extract<WebObject, { kind: 'mermaid' }>) {
  const src = obj.preview;
  if (typeof src !== 'string' || !src.startsWith('data:image/png;base64,')) return;
  const cached = diagrams.get(obj);
  if (cached) return cached;
  const img = boardImage(src);
  if (img) diagrams.set(obj, img);
  return img;
}

export function drawWebObject(ctx: CanvasRenderingContext2D, it: Item, theme: Scene['theme'], scale: number) {
  const { x, y, w, h, webObject: obj } = it;
  if (!obj || w <= 0 || h <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(it.rad ?? 14, w / 2, h / 2)));
  ctx.fillStyle = obj.kind === 'mermaid' ? '#fff' : theme.surface;
  paintShadow(ctx, it, scale, 'fill');
  ctx.clip();
  if (obj.kind === 'embed' && obj.url && siteWindows.get(ctx.canvas)?.get(it.id) === obj.url) {
    // The page sits behind the canvas. Objects higher in the stack, the
    // selection outline and drawing gestures can still paint over the page.
    ctx.clearRect(x, y, w, h);
    ctx.restore();
    return;
  }
  const img = obj.kind === 'mermaid' && previewImage(obj);
  if (img && img.complete && img.naturalWidth) {
    const k = Math.min(w / img.naturalWidth, h / img.naturalHeight) * DIAGRAM_CONTENT;
    const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const k = Math.min(w / 480, h / 260, 1.5);
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(k, k);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2187fa';
    if (obj.kind === 'mermaid') {
      ctx.font = `600 26px ${FONT_FAMILY}`;
      ctx.fillText(tr('Текстовая диаграмма'), 0, -26);
    } else {
      // Center the rail's 24 × 24 SVG above the hostname.
      embedIcon ??= new Path2D(embedSvg.match(/\sd="([^"]+)"/)![1]);
      ctx.save();
      ctx.translate(0, -34);
      ctx.scale(1.5, 1.5);
      ctx.translate(-12, -12);
      ctx.fill(embedIcon);
      ctx.restore();
      let host = tr('Встраивание');
      try { host = new URL(obj.url).hostname; } catch { /* placement preview */ }
      ctx.fillStyle = theme.ink;
      ctx.font = '600 20px Onest, sans-serif';
      ctx.fillText(host, 0, 10, 442);
      ctx.fillStyle = theme.muted;
      ctx.font = '14px Onest, sans-serif';
      if (labOn('embed')) ctx.fillText(tr('Дважды нажмите, чтобы открыть сайт'), 0, 39, 442);
    }
  }
  ctx.restore();
}
