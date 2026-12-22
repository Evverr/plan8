import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import type { Point } from '../canvas/geometry';
import type { Scene } from '../canvas/renderer';
import { boardImage } from '../canvas/pictures';
import { interfaceText as tr } from '../i18n/english';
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
  const img = obj.kind === 'mermaid' && previewImage(obj);
  if (img && img.complete && img.naturalWidth) {
    const k = Math.min(w / img.naturalWidth, h / img.naturalHeight) * .94;
    const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const k = Math.min(w / 480, h / 260, 1.5);
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(k, k);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2187fa';
    ctx.font = '600 26px monospace';
    ctx.fillText(obj.kind === 'mermaid' ? tr('Текстовая диаграмма') : '</>', 0, -26);
    if (obj.kind === 'embed') {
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
