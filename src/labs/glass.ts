import { useSyncExternalStore } from 'react';
import { readJSON, writeJSON } from '../storage';
import { notePanelChange, type ChangeOptions } from '../ui/panels/signals';

/**
 * "Стекло" (in "Настройки", kept per browser), on at first: the panels and popups, instead of plain
 * white (or dark), translucent at the theme’s density with what's behind them blurred 12px (see labs.css).
 */
const KEY = 'planx-glass';
let on = readJSON<boolean>(KEY) !== false;
const listeners = new Set<() => void>();
const show = () => { if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-glass', on); };
show();

export const glassOn = () => on;
export const useGlass = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, glassOn);

export function setGlass(v: boolean, options?: ChangeOptions): void {
  on = v;
  writeJSON(KEY, v);
  show();
  listeners.forEach((fn) => fn());
  notePanelChange(options);
}
