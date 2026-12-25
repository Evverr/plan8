import type { Board } from '../model/board';
import type { Item } from '../model/types';
import { frameAppearance } from '../model/frame';
import { drawSlide, paperTheme, readTheme, type Scene } from '../canvas/renderer';
import { preparePictures } from '../canvas/pictures';
import { prepareEmoji } from '../emoji/emoji';
import { hiddenByLayers } from './layers';
import { offPage } from './docObjects';
import { activeSlide, slideGroups } from './presentation';

export function slideTheme() {
  return paperTheme(readTheme());
}

/** DOM editors sit over the canvas and must use the same ink as the slide underneath. */
export function slideEditorTheme(board: Board, id: string) {
  for (const deck of board.list()) {
    if (deck.slides?.length && slideGroups(board, deck).get(activeSlide(board, deck))?.has(id)) return slideTheme();
  }
}

export function slideBackground(deck: Item, theme: Scene['theme']) {
  return frameAppearance(deck, theme.dark).fill ?? theme.surface;
}

/** Trigger lazy font loading before capturing a slide that cannot repaint itself. */
export async function prepareSlide(scene: Scene) {
  const warm = document.createElement('canvas');
  drawSlide(warm.getContext('2d')!, scene);
  await Promise.all([document.fonts.ready, preparePictures(scene.items),
    prepareEmoji(scene.items.flatMap(it => it.emoji ? [it.emoji] : []))]);
}

/** Cut transparent margins after painting, including strokes, shadows and rotated text. */
export function cropSlide(c: HTMLCanvasElement) {
  const pixels = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let x = c.width, y = c.height, right = -1, bottom = -1;
  for (let row = 0; row < c.height; row++) {
    for (let col = 0, a = row * c.width * 4 + 3; col < c.width; col++, a += 4) {
      if (!pixels[a]) continue;
      x = Math.min(x, col); y = Math.min(y, row);
      right = Math.max(right, col); bottom = row;
    }
  }
  if (right < x) return;
  const crop = document.createElement('canvas');
  crop.width = right - x + 1; crop.height = bottom - y + 1;
  crop.getContext('2d')!.drawImage(c, -x, -y);
  return { crop, x, y };
}

/** Thumbnails, the slideshow and exports should always see the same objects. */
export function visibleSlides(board: Board, deck: Item) {
  const hidden = hiddenByLayers(board, board.list());
  const result = new Map<string, Set<string>>();
  for (const [slide, ids] of slideGroups(board, deck)) {
    const visible = new Set<string>();
    for (const id of ids) {
      const it = board.get(id);
      if (!it || it.hid || hidden.has(id) || (it.host && (hidden.has(it.host) || board.get(it.host)?.hid)) || (it.tie && hidden.has(it.tie))) continue;
      if (it.inDoc && (hidden.has(it.inDoc) || offPage(it, k => board.get(k)))) continue;
      visible.add(id);
    }
    result.set(slide, visible);
  }
  return result;
}
