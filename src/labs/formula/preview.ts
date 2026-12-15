import { convertLatexToMarkup } from 'mathlive';
import css from 'mathlive/static.css?inline';
import { safeLatex, type Formula } from './model';

// Vite resolves these URLs to the packaged WOFF2 files. Embed them in the temporary
// SVG so a saved formula can be drawn on Canvas and exported on any client.
let resources: Promise<string> | undefined;
async function inlineFonts() {
  const urls = [...new Set(Array.from(css.matchAll(/url\(["']?([^"')]+)["']?\)/g), m => m[1]))];
  const embedded = await Promise.all(urls.map(async url => {
    if (url.startsWith('data:')) return url;
    const response = await fetch(url, { mode: 'same-origin' });
    if (!response.ok) throw Error('font');
    const bytes = new Uint8Array(await response.arrayBuffer());
    return 'data:font/woff2;base64,' + btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
  }));
  return urls.reduce((s, url, i) => s.replaceAll(url, embedded[i]), css);
}

export async function renderFormula(latex: string): Promise<Formula> {
  if (!safeLatex(latex)) throw Error('latex');
  const template = document.createElement('template');
  template.innerHTML = convertLatexToMarkup(latex);
  for (const el of template.content.querySelectorAll('*')) {
    if (!['span', 'svg', 'path', 'line', 'polygon', 'rect', 'g'].includes(el.localName)) throw Error('markup');
    for (const attr of el.attributes)
      if (/^on|href|src/i.test(attr.name) || /url\s*\(/i.test(attr.value)) throw Error('attribute');
  }
  const node = document.createElement('div');
  node.style.cssText = 'display:inline-block;white-space:nowrap;background:transparent;color:black;font:32px/normal serif;padding:4px 6px;';
  node.append(template.content);
  const style = document.createElement('style');
  style.textContent = await (resources ??= inlineFonts().catch(e => { resources = undefined; throw e; }));
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;visibility:hidden;top:0;left:0;pointer-events:none;';
  host.attachShadow({mode:'open'}).append(style, node);
  document.body.append(host);
  try {
    void node.offsetHeight;
    await document.fonts.ready;
    const box = node.getBoundingClientRect();
    const width = Math.ceil(box.width), height = Math.ceil(box.height);
    const scale = Math.min(4, 4096 / Math.max(width, height), Math.sqrt(4000000 / (width * height)));
    if (!width || !height || scale < 1) throw Error('size');
    const w = Math.round(width * scale), h = Math.round(height * scale);
    node.prepend(style);
    const xml = new XMLSerializer().serializeToString(node);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+width+' '+height+'"><foreignObject width="100%" height="100%">'+xml+'</foreignObject></svg>';
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    if (!ctx.getImageData(0, 0, w, h).data.some(v => v > 0)) throw Error('empty');
    return { latex, mask: canvas.toDataURL(), width, height };
  } finally { host.remove(); }
}
