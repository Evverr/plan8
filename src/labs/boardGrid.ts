import { useSyncExternalStore } from 'react';
import { readJSON, writeJSON } from '../storage';
import { labOn } from './labs';

/**
 * "Фон доски": in the board menu, dots to pick what's drawn on the board's background: a double grid
 * (lines, darker every fourth), a plain grid, ruled lines across, dots, or nothing. Kept per browser.
 */
export type GridKind = 'lines' | 'grid' | 'ruled' | 'dots' | 'none';

const KEY = 'planx-grid';
let kind: GridKind = readJSON<GridKind>(KEY) ?? 'lines';
const listeners = new Set<() => void>();

export const subscribeGrid = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** What the board's background has on it now. */
export const gridKind = (): GridKind => (labOn('boardGrid') ? kind : 'lines');
export const useGridKind = () => useSyncExternalStore(subscribeGrid, () => kind);

/** Dots are quieter than before: 30% lighter on the light board, 50% darker on the dark one. */
export const gridDotsOpacity = (dark: boolean): number => dark ? 0.07 : 0.1;

export function setGridKind(k: GridKind): void {
  kind = k;
  writeJSON(KEY, k);
  listeners.forEach((fn) => fn());
}
