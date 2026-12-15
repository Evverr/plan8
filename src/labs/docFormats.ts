import type { Item } from '../model/types';

// Board units are CSS pixels at 96 dpi. Keep the physical size for PDF export.
function paper(label: string, mmW: number, mmH: number) {
  return { label, mmW, mmH, w: Math.round(mmW * 96 / 25.4), h: Math.round(mmH * 96 / 25.4) };
}

export const PAPER_FORMATS = [
  paper('A4', 210, 297), paper('A3', 297, 420), paper('A5', 148, 210),
  paper('A6', 105, 148), paper('Letter', 215.9, 279.4), paper('Legal', 215.9, 355.6),
];

// Keep the long edge close to A4 and the proportions exact in board units.
export const PAGE_RATIOS = [[1, 1], [4, 3], [3, 2], [16, 9], [3, 4], [9, 16]].map(([x, y]) => {
  const unit = 1152 / Math.max(x, y);
  return { label: x + ':' + y, w: x * unit, h: y * unit };
});

export function pdfPageSize({ w, h }: Pick<Item, 'w' | 'h'>) {
  const size = PAPER_FORMATS.find(f => f.w === w && f.h === h);
  return size ? { w: size.mmW * 72 / 25.4, h: size.mmH * 72 / 25.4 } : { w: w * 0.75, h: h * 0.75 };
}
