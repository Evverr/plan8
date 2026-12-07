import type { Item } from '../model/types';

export const LINE_HEIGHT = 1.28;
export const MIND_PAD_Y = 8;

export function mindRadius(it: Item, round = it.mrd): number {
  const line = (Math.ceil((it.fs ?? 16) * LINE_HEIGHT) + MIND_PAD_Y * 2) * (it.parent ? 1 : 4 / 3);
  return Math.min(it.w / 2, it.h / 2, round ? line / 2 : it.parent ? 10 : 14);
}
