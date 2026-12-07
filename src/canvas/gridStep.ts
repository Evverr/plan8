import type { GridKind } from '../labs/boardGrid';

/** Spacing in board coordinates shared by the background and drawing tools. */
export function gridStep(kind: GridKind, zoom: number): number {
  if (kind === 'none' || zoom <= 0) return 0;
  if (kind === 'dots') {
    let step = 56 / 3;
    while (step * zoom < 16) step *= 3;
    while (step * zoom >= 48) step /= 3;
    return step;
  }
  let step = kind === 'lines' ? 18.5 : kind === 'ruled' ? 42 : 28;
  while (step * zoom < (kind === 'lines' ? 9 : 14)) step *= 4;
  return step;
}
