import { useSyncExternalStore } from 'react';
import { readJSON, writeJSON } from '../storage';
import { notePanelChange, type ChangeOptions } from '../ui/panels/signals';

/** Whether the right-hand rail is shown. Kept per browser as an interface setting. */
const KEY = 'planx-right-panel';
let on = readJSON<boolean>(KEY) !== false;
const listeners = new Set<() => void>();

export const rightPanelOn = () => on;
export const useRightPanel = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, rightPanelOn);

export function setRightPanel(v: boolean, options?: ChangeOptions): void {
  on = v;
  writeJSON(KEY, v);
  listeners.forEach((fn) => fn());
  notePanelChange(options);
}
