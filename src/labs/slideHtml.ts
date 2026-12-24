import type { Editor } from '../editor/editor';
import { drawSlide, type Scene } from '../canvas/renderer';
import { bitmapSize } from '../canvas/pictures';
import { peekView } from '../editor/frames';
import { currentLocale, interfaceText as tr } from '../i18n/english';
import { isShape, type Item } from '../model/types';
import { slideDuration, slideParts } from './slideAnimation';
import { cropSlide, prepareSlide, slideBackground, slideTheme, visibleSlides } from './slideScene';
import { svg, vectorLayer } from './slideSvg';
import { SlideFonts } from './slideFonts';
import template from './slidePlayer.html?raw';
import styles from './slideMotion.css?raw';

/** Draw complex artwork at 2x. For a placed bitmap, avoid inventing pixels or
 * copying its original file (which might contain metadata or hidden areas). */
function picture(scene: Scene, scratch: HTMLCanvasElement, item?: Item) {
  let { width, height, cam } = scene;
  let dpr = 2, left = 0, top = 0;
  if (item && !item.shadow && !item.rot && item.w > 0 && item.h > 0) {
    const original = bitmapSize(item);
    const x = cam.x + item.x * cam.z, y = cam.y + item.y * cam.z;
    const w = item.w * cam.z, h = item.h * cam.z;
    if (original && original.w > 0 && original.h > 0 &&
        x >= 0 && y >= 0 && x + w <= width && y + h <= height) {
      // Align the source's first pixel to the temporary canvas before cropping.
      left = x; top = y;
      width = w; height = h;
      cam = { ...cam, x: -item.x * cam.z, y: -item.y * cam.z };
      dpr = Math.min(2, Math.max(original.w / w, original.h / h));
    }
  }
  const w = Math.ceil(width * dpr), h = Math.ceil(height * dpr);
  if (scratch.width !== w) scratch.width = w;
  if (scratch.height !== h) scratch.height = h;
  const ctx = scratch.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, scratch.width, scratch.height);
  ctx.save();
  drawSlide(ctx, { ...scene, cam, width, height, dpr });
  ctx.restore();
  const pixels = cropSlide(scratch);
  if (!pixels) return;
  const { crop, x, y } = pixels;
  const image = svg('image', { x: left + x / dpr, y: top + y / dpr, width: crop.width / dpr, height: crop.height / dpr,
    href: crop.toDataURL('image/png') });
  crop.width = crop.height = 0;
  return image;
}

async function artwork(scene: Scene, fonts: SlideFonts, prefix: string, scratch: HTMLCanvasElement) {
  const layer = scene.slideLayer!, item = scene.items.find(it => it.id === layer.id);
  if (item && (isShape(item) || item.type === 'text' || item.type === 'ink' || item.type === 'table' || item.type === 'sticky')) {
    // A sticker or shaded shape can have a raster background and selectable text on top.
    const separate = item.type === 'sticky' || item.shadow;
    const textOnly = separate && !item.pad && item.text?.trim();
    const source = textOnly ? { ...scene, slideLayer: { ...layer, paragraph: {
      start: 0, end: Infinity, ...layer.paragraph, textOnly: true,
    } } } : scene;
    const content = !separate || textOnly ? vectorLayer(source, prefix) : null;
    if (content && await fonts.include(content)) {
      if (textOnly && !layer.paragraph?.textOnly) {
        const items = scene.items.map(it => it === item ? { ...it, text: '' } : it);
        const base = picture({ ...scene, items }, scratch);
        if (base) content.prepend(base);
      }
      return content.childElementCount ? content : undefined;
    }
  }
  return picture(scene, scratch, item);
}

export async function motionPage(scene: Scene, deck: Item, fonts: SlideFonts, index: number) {
  await prepareSlide(scene);
  const page = document.createElement('section');
  page.className = 'motion-page';
  page.style.backgroundColor = slideBackground(deck, scene.theme);
  const duration = slideDuration(deck);
  page.style.setProperty('--time', duration + 'ms');
  if (deck.slidePlayback) page.dataset.effect = deck.slideEffect === 'fade' || deck.slideEffect === 'right' ? deck.slideEffect : 'rise';
  const drawing = svg('svg', { viewBox: '0 0 ' + scene.width + ' ' + scene.height });
  page.append(drawing);
  const scratch = document.createElement('canvas');
  const split = deck.slidePlayback === 'auto' || deck.slidePlayback === 'click';
  const parts: { z: number; content: SVGElement }[] = [];
  let steps = 0, last = performance.now();
  for (const [i, { layer, z }] of slideParts(scene, split).entries()) {
    const content = await artwork({ ...scene, slideLayer: layer }, fonts, 's' + index + 'p' + i, scratch);
    if (content) {
      if (split) {
        const step = layer?.id ? steps++ : Math.max(0, steps - 1);
        content.dataset.step = String(step);
        if (deck.slidePlayback === 'click' && step > 0) content.setAttribute('hidden', '');
        if (deck.slidePlayback === 'auto') content.style.animationDelay = step * duration * .8 + 'ms';
      }
      parts.push({ z, content });
    }
    if (performance.now() - last > 35) {
      await new Promise(resolve => setTimeout(resolve, 0));
      last = performance.now();
    }
  }
  scratch.width = scratch.height = 0;
  const parent = split ? drawing : svg('g', { 'data-step': 0 });
  for (const { content } of parts.sort((a, b) => a.z - b.z)) parent.append(content);
  if (!split) drawing.append(parent);
  page.dataset.steps = String(Math.max(1, steps));
  return page;
}

export async function writeSlideHtml(ed: Editor, deck: Item) {
  const theme = slideTheme(deck), pages: string[] = [];
  const fonts = new SlideFonts();
  const scenes = Array.from(visibleSlides(ed.board, deck).values(),
    ids => peekView(ed.board, deck.id, theme, 1920, 1080, 1, 0, 0, ids));
  if (!scenes.length) throw Error('Missing presentation');
  for (const scene of scenes) {
    if (!scene) throw Error('Missing slide');
    const page = await motionPage(scene, deck, fonts, pages.length);
    page.hidden = pages.length > 0;
    pages.push(page.outerHTML);
  }
  // As with SVG labels, put user text in a text node, never in script.
  const title = document.createElement('span');
  title.textContent = deck.text || tr('Презентация');
  const values: Record<string, string> = {
    lang: currentLocale(), title: title.innerHTML, slides: pages.join(''), styles: styles + await fonts.css(),
    prev: tr('Предыдущий шаг'), next: tr('Следующий шаг'),
    enter: tr('Развернуть на весь экран'), exit: tr('Выйти из полноэкранного режима'),
    manual: String(deck.slidePlayback === 'click'),
  };
  return new Blob([template.replace(/{{(\w+)}}/g, (_, key) => values[key])], { type: 'text/html;charset=utf-8' });
}
