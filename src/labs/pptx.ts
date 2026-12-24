import type { Editor } from '../editor/editor';
import type { Point } from '../canvas/geometry';
import { type Item, uid } from '../model/types';
import { fileName, saveFile } from '../files';
import { checkFiles, tr } from './access';
import { labOn } from './labs';
import { activeSlide, canEditSlides, presentationFrame, showSlide } from './presentation';

export type SlidePart = Partial<Item> & Pick<Item, 'type' | 'x' | 'y' | 'w' | 'h'>;
export interface ReadDeck { pages: SlidePart[][]; partial: boolean }
export const isPptx = (file: File) => /\.pptx$/i.test(file.name) ||
  file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function message(text: string) {
  window.dispatchEvent(new CustomEvent('planx:toast', { detail: { text, bottom: true } }));
}

/** Build the whole import first. A bad slide must never leave a half-imported deck on the board. */
export function placeSlides(ed: Editor, pages: SlidePart[][], title: string, at: Point, into?: string) {
  const board = ed.board, existing = into && board.get(into);
  if (!pages.length || ed.looking || !labOn('presentation')) return;
  if (into && (!existing || !canEditSlides(ed, existing))) return;
  const keys = pages.map(() => uid()), draft = presentationFrame(keys[0]);
  const deck = existing || ed.newItem('frame', at.x - draft.w / 2, at.y - draft.h / 2, { ...draft, text: title });
  const members = [...(deck.members ?? [])];
  const blank = !existing || (deck.slides!.length === 1 && !members.length);
  const slides = blank ? [] : [...deck.slides!];
  slides.splice(slides.indexOf(activeSlide(board, deck)) + 1, 0, ...keys);
  const scale = Math.min(deck.w / draft.w, deck.h / draft.h);
  let z = board.maxZ();
  const items = pages.flatMap((page, i) => page.map(part => {
    const x = deck.x + (deck.w - draft.w * scale) / 2 + part.x * scale;
    const y = deck.y + (deck.h - draft.h * scale) / 2 + part.y * scale;
    const it = ed.newItem(part.type, x, y, { ...part, x, y, w: part.w * scale, h: part.h * scale, slideId: keys[i], z: ++z });
    for (const prop of ['fs', 'rad', 'textPaddingX', 'textPaddingY', 'sw'] as const)
      if (it[prop] != null) it[prop] *= scale;
    if (it.cols) it.cols = it.cols.map(n => n * scale);
    if (it.rows) it.rows = it.rows.map(n => n * scale);
    if (it.pts) { it.pts = it.pts.map(n => n * scale); it.iw = it.w; }
    members.push(it.id);
    return it;
  }));
  ed.stopEditing();
  board.transact(() => {
    if (existing) board.update(deck.id, { slides, members });
    else board.add({ ...deck, slides, members });
    for (const item of items) board.add(item);
  });
  ed.setTool('select');
  showSlide(ed, deck.id, keys[0]);
}

export async function importPptx(ed: Editor, file: File, at: Point, into?: string) {
  if (ed.looking || !labOn('presentation') || !checkFiles([file])) return;
  try {
    const { readPptx } = await import('./pptxImport');
    const { pages, partial } = await readPptx(file);
    placeSlides(ed, pages, file.name.replace(/\.pptx$/i, '') || tr('Презентация', 'Presentation'), at, into);
    if (partial) message(tr('Некоторые элементы PPTX не поддерживаются. Проверьте слайды', 'Some PPTX elements are unsupported. Check your slides'));
  } catch {
    message(tr('Не удалось открыть PPTX. Проверьте размер и формат файла', 'Could not open the PPTX. Check the file size and format'));
  }
}

export async function exportPptx(ed: Editor, id: string) {
  try {
    const { writePptx } = await import('./pptxExport');
    const deck = ed.board.get(id);
    if (!deck?.slides?.length) return;
    const file = await writePptx(ed, deck);
    saveFile(file, fileName(ed, 'pptx', deck.text));
  } catch {
    message(tr('Не удалось сохранить презентацию в PPTX', 'Could not save the presentation as PPTX'));
  }
}
