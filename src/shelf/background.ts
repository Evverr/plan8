import { useSyncExternalStore } from 'react';
import { readJSON, writeJSON } from '../storage';

export type ShelfBackground = 'lines' | 'grid' | 'ruled' | 'dots' | 'none';

const KEY = 'planx-shelf-background';
export const shelfBackground = () => kind;
let kind = readJSON<ShelfBackground>(KEY) ?? 'none';
const listeners = new Set<() => void>();
const show = () => { document.documentElement.dataset.shelfBackground = kind; };
show();

export const useShelfBackground = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => kind);

export function setShelfBackground(next: ShelfBackground): void {
  kind = next;
  writeJSON(KEY, next);
  show();
  listeners.forEach((fn) => fn());
}
